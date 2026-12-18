import { useEffect, useState, type ReactNode } from "react";

/**
 * A button that asks for a second tap before it acts. It works the same on every device, unlike
 * browser pop-up dialogs, which some phones and installed apps suppress.
 */
export function ConfirmButton({
  onConfirm,
  className,
  children,
  confirmLabel = "Tap again to confirm",
  label,
  skipConfirm = false,
}: {
  onConfirm: () => void;
  className: string;
  children: ReactNode;
  confirmLabel?: string;
  label?: string;
  skipConfirm?: boolean;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <button
      type="button"
      aria-label={armed ? confirmLabel : label}
      onClick={() => {
        if (armed || skipConfirm) {
          setArmed(false);
          onConfirm();
        } else {
          setArmed(true);
        }
      }}
      className={`${className} ${armed ? "ring-2 ring-cat-a" : ""}`}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}
