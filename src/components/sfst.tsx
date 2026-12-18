import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPlus,
  FileText,
  Flashlight,
  Footprints,
  Info,
  ListChecks,
  PersonStanding,
  Play,
  RotateCcw,
  Square,
  Timer,
} from "lucide-react";
import { ConfirmButton } from "@/components/confirm-button";
import { appendToCallNotes, formatStamp } from "@/components/menu-pages";

/* ------------------------------- test content ------------------------------ */

type Eye = "L" | "BOTH" | "R" | null;
type Step = "hgn" | "wat" | "ols" | "summary";

const HGN_CLUES = [
  { id: "smooth", title: "Lack of Smooth Pursuit", hint: "Eyes jerk or jump instead of moving smoothly. 2 seconds out, 2 seconds back." },
  { id: "maxDev", title: "Distinct and Sustained Nystagmus at Maximum Deviation", hint: "Jerking is clear and holds at the side. Hold a minimum of 4 seconds." },
  { id: "onset45", title: "Onset of Nystagmus Prior to 45 Degrees", hint: "Jerking starts before 45 degrees from center. Move at a speed taking 4 seconds." },
] as const;

const WAT_CLUES = [
  { id: "balance", label: "Cannot keep balance while listening to the instructions", hint: "During instructions: steps out of the starting stance or loses balance.", stage: "instruction" },
  { id: "tooSoon", label: "Starts too soon", hint: "Begins before the instructions are finished.", stage: "instruction" },
  { id: "stops", label: "Stops while walking", hint: "Pauses to steady themselves.", stage: "walking" },
  { id: "heelToe", label: "Does not touch heel-to-toe", hint: "Gap of more than half an inch between heel and toe.", stage: "walking" },
  { id: "offLine", label: "Steps off the line", hint: "Steps completely off the real or imaginary line.", stage: "walking" },
  { id: "arms", label: "Use(s) arms to balance", hint: "Arms more than about six inches from the sides.", stage: "walking" },
  { id: "turn", label: "Improper turn", hint: "Turns wrong or does not turn with several small steps.", stage: "walking" },
  { id: "steps", label: "Incorrect number of steps", hint: "Anything other than nine steps in each direction.", stage: "walking" },
] as const;

const OLS_CLUES = [
  { id: "sways", label: "Sways while balancing", hint: "Noticeable side to side or front to back movement of the elevated foot or of the subject's body." },
  { id: "arms", label: "Uses arm(s) to balance", hint: "Moves one or both arm(s) 6 or more inches from the side of the body." },  
  { id: "hops", label: "Hopping", hint: "Resorts to hopping in order to maintain balance." },
  { id: "foot", label: "Puts foot down", hint: "Putting the foot down one or more times during the 30 second count." },
] as const;

const ALT_TESTS = [
  { id: "alphabet", label: "Alphabet", hint: "" },
  { id: "fingerCount", label: "Finger Count", hint: "1, 2, 3, 4; 4, 3, 2, 1; each finger to thumb" },
  { id: "romberg", label: "Romberg", hint: "Close eyes, tilt head back, hands at sides, stop after 30 seconds" },
  { id: "noseTouch", label: "Nose Touch", hint: 'Close eyes; touch tip of nose with tip of index finger as instructed (call "right" or "left")' },
] as const;

const DECISION = { hgn: 4, wat: 2, ols: 2 } as const;
const OLS_TARGET_MS = 30_000;

const SCRIPTS = {
  hgn: [
    "Are you wearing glasses or contacts?",
    "I'm going to check your eyes.",
    "Stand with your feet together, with your hands by your side.",
    "Follow the stimulus with your eyes, but do not move your head. Focus on the stimulus until I tell you to stop.",
  ],
  watInstruction: [
    "Place your left foot on the line (real or imaginary).",
    "Place your right foot on the line ahead of the left foot, with the heel of your right foot against the toe of the left foot.",
    "Place your arms down at your sides.",
    "Maintain this position until I have completed the instructions. Do not start to walk until told to do so.",
    "Do you understand the instructions so far? (Make sure subject indicates understanding.)",
  ],
  watWalking: [
    "When I tell you to start, take nine heel-to-toe steps on the line, turn, and take nine heel-to-toe steps down the line.",
    "When you turn, keep the front (lead) foot on the line, and turn by taking a series of small steps with the other foot, like this.",
    "While you are walking, keep your arms at your sides, watch your feet at all times, and count your steps out loud.",
    "Once you start walking, don’t stop until you have completed the test.",
    "Do you understand the instructions? (Make sure subject understands.)",
  ],
  olsInstruction: [
    "Please stand with your feet together and your arms down at the sides, like this.",
    "Do not start to perform the test until I tell you to do so.",
    "Do you understand the instructions so far?",
  ],
  olsBalance: [
    "When I tell you to start, raise either leg with the foot approximately six inches off the ground, keeping your foot parallel to the ground.",
    "Keep both legs straight and your arms at your side.",
    "While holding that position, count out loud in the following manner: “one thousand one, one thousand two, one thousand three,” and so on until told to stop.",
    "Keep your arms at your sides at all times and keep watching the raised foot.",
    "Do you understand?",
  ],
};

/* ---------------------------------- state ---------------------------------- */

type SfstState = {
  step: Step;
  hgn: { smooth: Eye; maxDev: Eye; onset45: Eye; vertical: Eye; equalTracking: boolean | null; equalPupils: boolean | null };
  wat: { checks: Record<string, boolean>; cannot: boolean };
  ols: { checks: Record<string, boolean>; cannot: boolean };
  alt: Record<string, string>;
  pbt: { result: string; refused: boolean; conclusion: string };
};

const STORE_KEY = "nrs_sfst";

function emptyState(): SfstState {
  return {
    step: "hgn",
    hgn: { smooth: null, maxDev: null, onset45: null, vertical: null, equalTracking: null, equalPupils: null },
    wat: { checks: {}, cannot: false },
    ols: { checks: {}, cannot: false },
    alt: {},
    pbt: { result: "", refused: false, conclusion: "" },
  };
}

function loadState(): SfstState {
  const base = emptyState();
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null") as Partial<SfstState> | null;
    if (!parsed) return base;
    return {
      step: parsed.step ?? base.step,
      hgn: { ...base.hgn, ...parsed.hgn },
      wat: { ...base.wat, ...parsed.wat },
      ols: { ...base.ols, ...parsed.ols },
      alt: { ...parsed.alt },
      pbt: { ...base.pbt, ...parsed.pbt },
    };
  } catch {
    return base;
  }
}

const eyeCount = (eye: Eye) => (eye === "BOTH" ? 2 : eye ? 1 : 0);
const checkedCount = (checks: Record<string, boolean>, ids: readonly string[]) => ids.filter((id) => checks[id]).length;

function scores(state: SfstState) {
  const hgn = eyeCount(state.hgn.smooth) + eyeCount(state.hgn.maxDev) + eyeCount(state.hgn.onset45);
  const wat = checkedCount(state.wat.checks, WAT_CLUES.map((clue) => clue.id));
  const ols = checkedCount(state.ols.checks, OLS_CLUES.map((clue) => clue.id));
  return {
    hgn: { score: hgn, max: 6, met: hgn >= DECISION.hgn, skipped: false },
    wat: { score: wat, max: 8, met: !state.wat.cannot && wat >= DECISION.wat, skipped: state.wat.cannot },
    ols: { score: ols, max: 4, met: !state.ols.cannot && ols >= DECISION.ols, skipped: state.ols.cannot },
  };
}

const EYE_LABEL: Record<Exclude<Eye, null>, string> = { L: "Left", BOTH: "Both", R: "Right" };

function buildNotes(state: SfstState, stamp: string): string {
  const s = scores(state);
  const met = [s.hgn.met ? "HGN" : "", s.wat.met ? "Walk and Turn" : "", s.ols.met ? "One Leg Stand" : ""].filter(Boolean);
  const status = (item: { met: boolean; skipped: boolean }) => (item.skipped ? "Not performed" : item.met ? "Threshold Met" : "Below Threshold");
  const hgnLines = [
    ...HGN_CLUES.map((clue) => `${clue.title}: ${state.hgn[clue.id] ? EYE_LABEL[state.hgn[clue.id] as Exclude<Eye, null>] : "none"}`),
    `Vertical Nystagmus: ${state.hgn.vertical ? EYE_LABEL[state.hgn.vertical] : "none"}`,
    `Equal Tracking: ${state.hgn.equalTracking === null ? "not recorded" : state.hgn.equalTracking ? "Yes" : "No"}`,
    `Equal Pupil Size: ${state.hgn.equalPupils === null ? "not recorded" : state.hgn.equalPupils ? "Yes" : "No"}`,
  ];
  const list = (clues: readonly { id: string; label: string }[], checks: Record<string, boolean>) => {
    const hits = clues.filter((clue) => checks[clue.id]).map((clue) => clue.label);
    return hits.length ? hits.join("; ") : "none";
  };
  const lines = [
    `SFST results ${stamp}`,
    `Overall: ${met.length ? `Threshold Met (${met.join(", ")})` : "Below Threshold"}`,
    "",
    `Horizontal Gaze Nystagmus: ${s.hgn.score}/6 (decision point ${DECISION.hgn}) - ${status(s.hgn)}`,
    ...hgnLines.map((line) => `  ${line}`),
    "",
    s.wat.skipped
      ? "Walk and Turn: Not performed (cannot perform / not requested for subject's safety)"
      : `Walk and Turn: ${s.wat.score}/8 (decision point ${DECISION.wat}) - ${status(s.wat)}\n  Clues: ${list(WAT_CLUES, state.wat.checks)}`,
    "",
    s.ols.skipped
      ? "One Leg Stand: Not performed (cannot perform / not requested for subject's safety)"
      : `One Leg Stand: ${s.ols.score}/4 (decision point ${DECISION.ols}) - ${status(s.ols)}\n  Clues: ${list(OLS_CLUES, state.ols.checks)}`,
  ];
  const alt = ALT_TESTS.filter((test) => state.alt[test.id]?.trim()).map((test) => `  ${test.label}: ${state.alt[test.id].trim()}`);
  if (alt.length) lines.push("", "Alternate tests:", ...alt);
  const pbt = state.pbt.refused ? "Refused PBT" : state.pbt.result.trim() ? `PBT result: ${state.pbt.result.trim()}` : "";
  if (pbt) lines.push("", pbt);
  if (state.pbt.conclusion) lines.push("", `Officer conclusion: ${state.pbt.conclusion}`);
  return lines.join("\n");
}

/* ----------------------------- small UI helpers ---------------------------- */

const card = "rounded-3xl border border-border bg-surface p-5";
const primaryButton =
  "flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-base font-semibold text-accent-fg";
const ghostButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-raised px-5 text-base font-semibold text-fg";

function Caption({ children }: { children: ReactNode }) {
  return <p className="px-1 font-mono text-xs font-medium tracking-widest text-accent">{children}</p>;
}

function BackCircle({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="grid size-12 place-items-center rounded-full border border-border bg-surface text-fg">
      <ArrowLeft size={22} />
    </button>
  );
}

function ClueCount({ title, score, max, extra }: { title: string; score: number; max: number; extra?: ReactNode }) {
  return (
    <section className={`${card} text-center`}>
      <p className="text-base text-muted">{title}</p>
      <p className="mt-1 font-mono text-5xl font-semibold tracking-wider" aria-live="polite">
        {score} / {max}
      </p>
      {extra}
    </section>
  );
}

function Instructions({ title, bullets, script }: { title: string; bullets: string[]; script?: { heading: string; lines: string[] }[] }) {
  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <span className="text-accent">
          <Info size={20} />
        </span>
        {title}
      </h3>
      <ul className="mt-3 space-y-1 text-base text-muted">
        {bullets.map((line) => (
          <li key={line} className="flex gap-2">
            <span aria-hidden="true">•</span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
      {script ? (
        <details className="mt-3 rounded-2xl bg-raised px-4 py-3">
          <summary className="min-h-8 cursor-pointer text-sm font-semibold text-accent">Read to subject</summary>
          <div className="mt-2 space-y-3 text-sm leading-relaxed">
            {script.map((part) => (
              <div key={part.heading}>
                <p className="font-mono text-[11px] tracking-widest text-muted">{part.heading.toUpperCase()}</p>
                <ul className="mt-1 space-y-1">
                  {part.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function CheckRow({ label, hint, checked, onToggle }: { label: string; hint: string; checked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className="flex min-h-14 w-full items-center gap-4 rounded-2xl px-2 py-2 text-left"
    >
      <span className={`grid size-8 shrink-0 place-items-center rounded-lg border-2 ${checked ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg"}`}>
        {checked ? <Check size={18} /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-base">{label}</span>
        <span className="block text-xs leading-snug text-muted">{hint}</span>
      </span>
    </button>
  );
}

function EyePills({ value, onChange, label }: { value: Eye; onChange: (next: Eye) => void; label: string }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-3" role="radiogroup" aria-label={label}>
      {(["L", "BOTH", "R"] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(value === option ? null : option)}
          className={`min-h-14 rounded-full border text-base font-semibold ${value === option ? "border-accent bg-accent text-accent-fg" : "border-border bg-raised text-fg"}`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function YesNo({ label, value, onChange }: { label: string; value: boolean | null; onChange: (next: boolean | null) => void }) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <span className="text-base">{label}</span>
      <div className="flex gap-2" role="radiogroup" aria-label={label}>
        {([true, false] as const).map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(value === option ? null : option)}
            className={`min-h-11 min-w-16 rounded-full border px-4 text-sm font-semibold ${value === option ? "border-accent bg-accent text-accent-fg" : "border-border bg-raised text-fg"}`}
          >
            {option ? "Yes" : "No"}
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- flashlight ------------------------------- */

function FlashlightButton() {
  const [on, setOn] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setOn(false);
  }, []);

  useEffect(() => stop, [stop]);

  async function toggle() {
    if (on) {
      stop();
      return;
    }
    setMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
      const track = stream.getVideoTracks()[0];
      const capabilities = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (!capabilities.torch) {
        stream.getTracks().forEach((item) => item.stop());
        setMessage("This device or browser can't control the flashlight. Use your phone's built-in flashlight.");
        return;
      }
      await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] });
      streamRef.current = stream;
      setOn(true);
    } catch {
      setMessage("The flashlight isn't available here. Use your phone's built-in flashlight.");
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-pressed={on}
        className={`flex min-h-14 w-full items-center justify-center gap-3 rounded-full border text-base font-semibold tracking-wide ${on ? "border-accent bg-accent text-accent-fg" : "border-border bg-surface text-fg"}`}
      >
        <Flashlight size={20} />
        FLASHLIGHT
      </button>
      {message ? <p className="mt-2 px-2 text-sm text-muted">{message}</p> : null}
    </div>
  );
}

/* ----------------------------------- page ---------------------------------- */

export function SfstPage({ onGoToNotes }: { onGoToNotes: () => void }) {
  const [state, setState] = useState<SfstState>(loadState);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable; results stay on screen for this visit */
    }
  }, [state]);

  const update = useCallback((change: (draft: SfstState) => SfstState) => setState((current) => change(current)), []);
  const go = (step: Step) => {
    update((draft) => ({ ...draft, step }));
    document.querySelector("div.z-40 main")?.scrollTo({ top: 0 });
  };
  const s = scores(state);

  function addToNotes() {
    appendToCallNotes(buildNotes(state, formatStamp(new Date())));
    onGoToNotes();
  }

  function startOver() {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* storage unavailable */
    }
    setState(emptyState());
    document.querySelector("div.z-40 main")?.scrollTo({ top: 0 });
  }

  if (state.step === "hgn") {
    const setEye = (key: "smooth" | "maxDev" | "onset45" | "vertical", eye: Eye) => update((d) => ({ ...d, hgn: { ...d.hgn, [key]: eye } }));
    return (
      <div className="space-y-4">
        <Caption>STEP 1 OF 3 · HORIZONTAL GAZE NYSTAGMUS</Caption>
        <FlashlightButton />
        <Instructions
          title="Pre-test checks"
          bullets={[
            "Rule out medications and injuries.",
            "Keep stimulus distance at 12–15 inches from face.",
            "Look for equal pupil size, equal tracking and resting nystagmus.",
          ]}
          script={[{ heading: "HGN script", lines: SCRIPTS.hgn }]}
        />
        <section className={card}>
          <YesNo label="Equal tracking" value={state.hgn.equalTracking} onChange={(v) => update((d) => ({ ...d, hgn: { ...d.hgn, equalTracking: v } }))} />
          <YesNo label="Equal pupil size" value={state.hgn.equalPupils} onChange={(v) => update((d) => ({ ...d, hgn: { ...d.hgn, equalPupils: v } }))} />
        </section>
        {HGN_CLUES.map((clue) => (
          <section key={clue.id} className={card}>
            <h3 className="text-lg font-semibold leading-snug">{clue.title}</h3>
            <p className="mt-1 text-sm text-muted">{clue.hint}</p>
            <p className="mt-2 text-base text-muted">Select eye observation</p>
            <EyePills value={state.hgn[clue.id]} onChange={(eye) => setEye(clue.id, eye)} label={clue.title} />
          </section>
        ))}
        <section className={card}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-lg font-semibold leading-snug">Vertical Nystagmus</h3>
            <span className="rounded-full border border-border px-3 py-1 text-xs text-muted">Optional</span>
          </div>
          <p className="mt-1 text-sm text-muted">Hold approximately 4 seconds. Not counted in the HGN score.</p>
          <p className="mt-2 text-base text-muted">Select eye observation</p>
          <EyePills value={state.hgn.vertical} onChange={(eye) => setEye("vertical", eye)} label="Vertical Nystagmus" />
        </section>
        <ClueCount
          title="HGN Clue Count"
          score={s.hgn.score}
          max={6}
          extra={
            <p className="mt-3 text-sm leading-relaxed text-muted">
              This app is a clue-capture aid.
            </p>
          }
        />
        <button type="button" onClick={() => go("wat")} className={primaryButton}>
          <PersonStanding size={20} /> Continue to Walk and Turn <ArrowRight size={20} />
        </button>
      </div>
    );
  }

  if (state.step === "wat") {
    const toggle = (id: string) => update((d) => ({ ...d, wat: { ...d.wat, checks: { ...d.wat.checks, [id]: !d.wat.checks[id] } } }));
    const instruction = WAT_CLUES.filter((clue) => clue.stage === "instruction");
    const walking = WAT_CLUES.filter((clue) => clue.stage === "walking");
    return (
      <div className="space-y-4">
        <BackCircle onClick={() => go("hgn")} label="Back to Horizontal Gaze Nystagmus" />
        <Caption>STEP 2 OF 3 · WALK AND TURN</Caption>
        <Instructions
          title="Instructions"
          bullets={["Keep arms at sides", "Look at your feet", "Count steps out loud", "Do not stop once you begin"]}
          script={[
            { heading: "Instruction stage", lines: SCRIPTS.watInstruction },
            { heading: "Walking stage", lines: SCRIPTS.watWalking },
          ]}
        />
        <section className={card}>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <span className="text-accent">
              <ListChecks size={20} />
            </span>
            Clues
          </h3>
          <div className="mt-2">
            {instruction.map((clue) => (
              <CheckRow key={clue.id} label={clue.label} hint={clue.hint} checked={Boolean(state.wat.checks[clue.id])} onToggle={() => toggle(clue.id)} />
            ))}
            <div className="my-2 flex items-center gap-3 text-sm text-muted">
              <span className="h-px flex-1 bg-border" />
              <span className="flex items-center gap-2">
                <Footprints size={16} /> Walking Stage
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
            {walking.map((clue) => (
              <CheckRow key={clue.id} label={clue.label} hint={clue.hint} checked={Boolean(state.wat.checks[clue.id])} onToggle={() => toggle(clue.id)} />
            ))}
            <div className="mt-2 border-t border-border pt-2">
              <CheckRow
                label="Cannot perform test"
                hint="Test stopped or not requested for the subject's safety."
                checked={state.wat.cannot}
                onToggle={() => update((d) => ({ ...d, wat: { ...d.wat, cannot: !d.wat.cannot } }))}
              />
            </div>
          </div>
        </section>
        <ClueCount title="Walk and Turn Clue Count" score={s.wat.score} max={8} />
        <button type="button" onClick={() => go("ols")} className={primaryButton}>
          <PersonStanding size={20} /> Continue to One Leg Stand <ArrowRight size={20} />
        </button>
      </div>
    );
  }

  if (state.step === "ols") {
    const toggle = (id: string) => update((d) => ({ ...d, ols: { ...d.ols, checks: { ...d.ols.checks, [id]: !d.ols.checks[id] } } }));
    return (
      <div className="space-y-4">
        <BackCircle onClick={() => go("wat")} label="Back to Walk and Turn" />
        <Caption>STEP 3 OF 3 · ONE LEG STAND</Caption>
        <Instructions
          title="Instruction"
          bullets={['Keep foot parallel to the ground 6".', "Count out loud until told to stop."]}
          script={[
            { heading: "Instruction stage", lines: SCRIPTS.olsInstruction },
            { heading: "Balance and counting stage", lines: SCRIPTS.olsBalance },
          ]}
        />
        <section className={card}>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <span className="text-accent">
              <ListChecks size={20} />
            </span>
            Clues
          </h3>
          <div className="mt-2">
            {OLS_CLUES.map((clue) => (
              <CheckRow key={clue.id} label={clue.label} hint={clue.hint} checked={Boolean(state.ols.checks[clue.id])} onToggle={() => toggle(clue.id)} />
            ))}
            <div className="mt-2 border-t border-border pt-2">
              <CheckRow
                label="Cannot perform test"
                hint="Test stopped or not requested for the subject's safety."
                checked={state.ols.cannot}
                onToggle={() => update((d) => ({ ...d, ols: { ...d.ols, cannot: !d.ols.cannot } }))}
              />
            </div>
          </div>
        </section>
        <OlsTimer />
        <ClueCount title="OLS Clue Count" score={s.ols.score} max={4} />
        <button type="button" onClick={() => go("summary")} className={primaryButton}>
          <FileText size={20} /> Continue to Summary <ArrowRight size={20} />
        </button>
      </div>
    );
  }

  const rows = [
    { name: "Horizontal Gaze Nystagmus", data: s.hgn },
    { name: "Walk and Turn", data: s.wat },
    { name: "One Leg Stand", data: s.ols },
  ];
  const metNames = rows.filter((row) => row.data.met).map((row) => row.name);
  return (
    <div className="space-y-4">
      <BackCircle onClick={() => go("ols")} label="Back to One Leg Stand" />
      <section className={card}>
        <p className="font-mono text-xs tracking-widest text-muted">OVERALL ASSESSMENT</p>
        <p className="mt-2 text-3xl font-semibold text-accent">{metNames.length ? "Threshold Met" : "Below Threshold"}</p>
        {metNames.length ? <p className="mt-1 text-sm text-muted">{metNames.join(", ")}</p> : null}
      </section>
      <section className={card}>
        <h3 className="text-lg font-semibold">Test Results</h3>
        <ul className="mt-3 space-y-3">
          {rows.map(({ name, data }) => (
            <li key={name} className="rounded-2xl bg-raised px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-base font-medium">{name}</p>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${data.met ? "bg-accent text-accent-fg" : "bg-bg text-fg"}`}>
                  {data.skipped ? "Not performed" : data.met ? "Threshold Met" : "Below Threshold"}
                </span>
              </div>
              <p className="mt-1 font-mono text-base text-muted">{data.skipped ? "Clues: —" : `Clues: ${data.score} / ${data.max}`}</p>
            </li>
          ))}
        </ul>
      </section>
      <details className={card}>
        <summary className="min-h-8 cursor-pointer text-lg font-semibold">Alternate tests and PBT (optional)</summary>
        <p className="mt-2 text-sm text-muted">For subjects 50 pounds overweight, over 65, or who claim an injury.</p>
        <div className="mt-3 space-y-3">
          {ALT_TESTS.map((test) => (
            <label key={test.id} className="block">
              <span className="text-base font-medium">{test.label}</span>
              {test.hint ? <span className="block text-xs text-muted">{test.hint}</span> : null}
              <input
                value={state.alt[test.id] ?? ""}
                onChange={(event) => update((d) => ({ ...d, alt: { ...d.alt, [test.id]: event.target.value } }))}
                placeholder="Result"
                className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-3 text-base outline-none focus:border-accent"
              />
            </label>
          ))}
          <label className="block">
            <span className="text-base font-medium">PBT result</span>
            <input
              value={state.pbt.result}
              onChange={(event) => update((d) => ({ ...d, pbt: { ...d.pbt, result: event.target.value } }))}
              placeholder="Result"
              disabled={state.pbt.refused}
              className="mt-1 w-full rounded-xl border border-border bg-bg px-3 py-3 text-base outline-none focus:border-accent disabled:opacity-50"
            />
          </label>
          <CheckRow label="Refused PBT" hint="" checked={state.pbt.refused} onToggle={() => update((d) => ({ ...d, pbt: { ...d.pbt, refused: !d.pbt.refused } }))} />
          <div>
            <p className="text-base font-medium">Officer conclusion</p>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Officer conclusion">
              {["Not intoxicated", "Intoxicated due to alcohol", "Intoxicated due to drugs", "Intoxicated due to both"].map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={state.pbt.conclusion === option}
                  onClick={() => update((d) => ({ ...d, pbt: { ...d.pbt, conclusion: d.pbt.conclusion === option ? "" : option } }))}
                  className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${state.pbt.conclusion === option ? "border-accent bg-accent text-accent-fg" : "border-border bg-raised text-fg"}`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </div>
      </details>
      <button type="button" onClick={addToNotes} className={primaryButton}>
        <ClipboardPlus size={20} /> Add to Call Notes
      </button>
      <p className="text-center text-sm text-muted">Adds these results to your Call Notes.</p>
      <ConfirmButton onConfirm={startOver} className={`${ghostButton} w-full`} confirmLabel="Tap again to clear everything and start over">
        <RotateCcw size={18} /> Start a New SFST
      </ConfirmButton>
      <p className="px-2 text-center text-xs leading-relaxed text-muted">
        This app is a clue-capture aid.
      </p>
    </div>
  );
}

/* ---------------------------------- timer ---------------------------------- */

function OlsTimer() {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 200);
    return () => window.clearInterval(timer);
  }, [running]);

  function toggle() {
    if (running) {
      setElapsed(Date.now() - startedAt.current);
      setRunning(false);
    } else {
      startedAt.current = Date.now() - elapsed;
      setRunning(true);
    }
  }

  const seconds = Math.floor(elapsed / 1000);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const progress = Math.min(100, (elapsed / OLS_TARGET_MS) * 100);

  return (
    <section className={card}>
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <span className="text-accent">
          <Timer size={20} />
        </span>
        Timer
      </h3>
      <p className="mt-2 text-center font-mono text-6xl font-semibold tracking-wider" aria-live="off">
        {clock}
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.min(30, seconds)} aria-label="30 second timer">
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.max(progress, 2)}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-[3fr_2fr] gap-3">
        <button type="button" onClick={toggle} className={`${primaryButton} min-h-12`}>
          {running ? <Square size={16} /> : <Play size={16} />} {running ? "Stop Timer" : "Start Timer"}
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setElapsed(0);
          }}
          className={`${ghostButton} min-h-12`}
        >
          <RotateCcw size={16} /> Reset
        </button>
      </div>
    </section>
  );
}
