import { useEffect, useState } from "react";

/** What the portable program (PatrolAssist.exe) tells the app about itself. */
export type PortableStatus = {
  app: "patrolassist";
  version: string;
  updated: boolean;
  lastUpdate: string;
  updateConfigured: boolean;
};

export type PortableUpdateResult = {
  changed: number;
  unchanged: number;
  generated: string;
};

let detection: Promise<PortableStatus | null> | null = null;

/** Resolves to the portable program's status, or null when the app runs as the website or the phone app. */
export function detectPortable(): Promise<PortableStatus | null> {
  detection ??= (async () => {
    if (location.hostname !== "127.0.0.1" && location.hostname !== "localhost") return null;
    try {
      const response = await fetch("/__portable/status", { signal: AbortSignal.timeout(1500) });
      if (!response.ok) return null;
      const status = (await response.json()) as Partial<PortableStatus>;
      return status.app === "patrolassist" ? (status as PortableStatus) : null;
    } catch {
      return null;
    }
  })();
  return detection;
}

/** Tells the portable program the window is still open, so it can close itself when the window goes away. */
function startHeartbeat() {
  const ping = () => void fetch("/__portable/ping").catch(() => {});
  ping();
  return window.setInterval(ping, 15000);
}

export function usePortable(): PortableStatus | null {
  const [status, setStatus] = useState<PortableStatus | null>(null);
  useEffect(() => {
    let cancel = false;
    let timer: number | undefined;
    void detectPortable().then((found) => {
      if (cancel || !found) return;
      setStatus(found);
      timer = startHeartbeat();
    });
    return () => {
      cancel = true;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, []);
  return status;
}

export async function runPortableUpdate(): Promise<PortableUpdateResult> {
  const response = await fetch("/__portable/update", { method: "POST" });
  const body = (await response.json().catch(() => ({}))) as Partial<PortableUpdateResult> & { error?: string };
  if (!response.ok) throw new Error(body.error || "The update did not finish.");
  return { changed: body.changed ?? 0, unchanged: body.unchanged ?? 0, generated: body.generated ?? "" };
}
