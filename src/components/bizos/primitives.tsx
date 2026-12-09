import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { MissionStatus, Priority } from "@/lib/os";
import type { SignalKind, TrajectoryState } from "@/lib/bizos";

export const STATUS_LABEL: Record<MissionStatus, string> = {
  todo: "À faire",
  doing: "En cours",
  blocked: "Bloquée",
  submitted: "À valider",
  done: "Validée",
};
export const STATUS_COLOR: Record<MissionStatus, string> = {
  todo: "var(--bz-mute)",
  doing: "var(--bz-sky)",
  blocked: "var(--bz-coral)",
  submitted: "var(--bz-iris)",
  done: "var(--bz-signal)",
};
export const PRIORITY_COLOR: Record<string, string> = {
  P0: "var(--bz-coral)",
  P1: "var(--bz-amber)",
  P2: "var(--bz-sky)",
};
export const KIND: Record<SignalKind, { label: string; color: string }> = {
  decision: { label: "Décision", color: "var(--bz-iris)" },
  friction: { label: "Blocage", color: "var(--bz-coral)" },
  risk: { label: "Risque", color: "var(--bz-amber)" },
  triage: { label: "À trier", color: "var(--bz-sky)" },
};
export const TRAJECTORY: Record<TrajectoryState, { label: string; color: string }> = {
  done: { label: "Atteint", color: "var(--bz-signal)" },
  on_track: { label: "Dans les temps", color: "var(--bz-signal)" },
  behind: { label: "Décroche", color: "var(--bz-amber)" },
  overdue: { label: "Hors délai", color: "var(--bz-coral)" },
  unplanned: { label: "Sans plan", color: "var(--bz-faint)" },
  no_deadline: { label: "Sans échéance", color: "var(--bz-mute)" },
};

export function Dot({ color, pulse }: { color: string; pulse?: boolean }) {
  return (
    <span
      aria-hidden
      className={"inline-block size-2 shrink-0 rounded-full" + (pulse ? " bz-pulse" : "")}
      style={{ background: color, boxShadow: `0 0 12px ${color}` }}
    />
  );
}

export function PriorityTag({ p }: { p: Priority | string }) {
  return (
    <span className="bz-num inline-flex items-center gap-1.5 text-[11px] text-[var(--bz-mute)]">
      <Dot color={PRIORITY_COLOR[p] ?? "var(--bz-mute)"} />
      {p}
    </span>
  );
}

export function Initials({
  name,
  size = 28,
  tone = "var(--bz-line-hi)",
}: {
  name: string;
  size?: number;
  tone?: string;
}) {
  const letters = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full border text-[10.5px] font-semibold text-[var(--bz-ink)]"
      style={{ width: size, height: size, borderColor: tone, background: "rgba(255,255,255,.04)" }}
    >
      {letters}
    </span>
  );
}

export function Ring({
  value,
  size = 132,
  stroke = 7,
  color = "var(--bz-signal)",
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2,
    c = 2 * Math.PI * r,
    p = Math.max(0, Math.min(1, value));
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,.07)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          style={{
            transition: "stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)",
            filter: `drop-shadow(0 0 6px ${color})`,
          }}
        />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}

export function Drawer({
  open,
  onOpenChange,
  title,
  eyebrow,
  children,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <D.Content
          className={
            "bz-scope fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-[var(--bz-line-hi)] bg-[#0b0d11]/98 shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right " +
            (wide ? "sm:max-w-3xl" : "sm:max-w-xl")
          }
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--bz-line)] px-6 py-5">
            <div className="min-w-0">
              {eyebrow && <div className="bz-eyebrow mb-2">{eyebrow}</div>}
              <D.Title className="text-xl font-semibold leading-tight tracking-tight">
                {title}
              </D.Title>
              <D.Description className="sr-only">Panneau BizOS</D.Description>
            </div>
            <D.Close
              className="rounded-full p-2 text-[var(--bz-mute)] hover:bg-white/5 hover:text-white"
              aria-label="Fermer"
            >
              <X size={18} />
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content className="bz-scope fixed left-1/2 top-[12vh] z-50 w-[calc(100%-24px)] max-w-lg -translate-x-1/2 rounded-[24px] border border-[var(--bz-line-hi)] bg-[#0d0f14] p-6 shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <div className="mb-5 flex items-center justify-between">
            <D.Title className="text-lg font-semibold tracking-tight">{title}</D.Title>
            <D.Close
              className="rounded-full p-1.5 text-[var(--bz-mute)] hover:bg-white/5"
              aria-label="Fermer"
            >
              <X size={17} />
            </D.Close>
          </div>
          <D.Description className="sr-only">{title}</D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="bz-eyebrow">{text}</span>
      {children}
    </label>
  );
}

export function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="text-sm text-[var(--bz-coral)]">
      {error}
    </p>
  ) : null;
}

export const errorText = (e: unknown) =>
  e instanceof Error
    ? e.message
    : String((e as { message?: string })?.message ?? "Action impossible.");
