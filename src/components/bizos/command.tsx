import * as D from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Gavel,
  Inbox,
  LayoutGrid,
  Radar,
  Bot,
  Sparkles,
  Target,
  Users,
  Zap,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Org, Snapshot } from "@/lib/bizos";
import { STATUS_COLOR, Dot } from "./primitives";

export type View = "growth" | "studio" | "bridge" | "flow" | "crew" | "procedures" | "loukas" | "agents" | "portfolio";
export type PaletteAction =
  | { type: "capture"; text: string }
  | { type: "mission"; text: string }
  | { type: "goal"; text: string }
  | { type: "decision"; text: string }
  | { type: "view"; view: View }
  | { type: "open"; id: string }
  | { type: "org"; id: string }
  | { type: "triage" }
  | { type: "advisor" };

export function Palette({
  open,
  onOpenChange,
  s,
  orgs,
  owner,
  canAsk,
  onAction,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  s?: Snapshot | undefined;
  orgs: Org[];
  owner: boolean;
  canAsk: boolean;
  onAction: (a: PaletteAction) => void | Promise<void>;
}) {
  const [q, setQ] = useState("");
  const text = q.trim();
  const run = (a: PaletteAction) => {
    onOpenChange(false);
    setQ("");
    void onAction(a);
  };
  const item =
    "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[var(--bz-mute)] data-[selected=true]:bg-white/[.07] data-[selected=true]:text-white";
  const group =
    "px-2 pb-1 pt-3 [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[.16em] [&_[cmdk-group-heading]]:text-[var(--bz-faint)]";
  const Row = ({
    icon,
    children,
    hint,
  }: {
    icon: ReactNode;
    children: ReactNode;
    hint?: string;
  }) => (
    <>
      <span className="text-[var(--bz-mute)]">{icon}</span>
      <span className="flex-1 truncate">{children}</span>
      {hint && <kbd className="bz-num text-[10px] text-[var(--bz-faint)]">{hint}</kbd>}
    </>
  );
  return (
    <D.Root
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setQ("");
      }}
    >
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <D.Content className="bz-scope fixed left-1/2 top-[14vh] z-50 w-[calc(100%-24px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[24px] border border-[var(--bz-line-hi)] bg-[#0d0f14]/98 shadow-[0_30px_120px_-20px_rgba(0,0,0,.8)] outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[.98]">
          <D.Title className="sr-only">Commande AXIUM HQ</D.Title>
          <D.Description className="sr-only">
            Capture une idée, crée une mission ou navigue.
          </D.Description>
          <Command label="Commande AXIUM HQ" loop>
            <div className="flex items-center gap-3 border-b border-[var(--bz-line)] px-5">
              <Zap size={17} className="text-[var(--bz-signal)]" />
              <Command.Input
                value={q}
                onValueChange={setQ}
                autoFocus
                placeholder="Tape une idée, une tâche, une décision… ou cherche"
                className="h-14 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-[var(--bz-faint)]"
              />
            </div>
            <Command.List className="max-h-[min(60vh,440px)] overflow-y-auto pb-2">
              {!text && (
                <Command.Empty className="px-5 py-6 text-sm text-[var(--bz-mute)]">
                  Rien ne correspond.
                </Command.Empty>
              )}
              {text && s && (
                <Command.Group forceMount heading="Transformer en" className={group}>
                  <Command.Item
                    forceMount
                    value={"__capture " + text}
                    onSelect={() => run({ type: "capture", text })}
                    className={item}
                  >
                    <Row icon={<Inbox size={16} />} hint="↵">
                      Capturer « {text} »
                    </Row>
                  </Command.Item>
                  {owner && (
                    <Command.Item
                      forceMount
                      value={"__mission " + text}
                      onSelect={() => run({ type: "mission", text })}
                      className={item}
                    >
                      <Row icon={<Zap size={16} />}>Mission « {text} »</Row>
                    </Command.Item>
                  )}
                  {owner && (
                    <Command.Item
                      forceMount
                      value={"__goal " + text}
                      onSelect={() => run({ type: "goal", text })}
                      className={item}
                    >
                      <Row icon={<Target size={16} />}>Objectif « {text} »</Row>
                    </Command.Item>
                  )}
                  {owner && (
                    <Command.Item
                      forceMount
                      value={"__decision " + text}
                      onSelect={() => run({ type: "decision", text })}
                      className={item}
                    >
                      <Row icon={<Gavel size={16} />}>Décision « {text} »</Row>
                    </Command.Item>
                  )}
                </Command.Group>
              )}
              <Command.Group heading="Aller à" className={group}>
                {orgs.length > 1 && (
                  <Command.Item
                    value="portefeuille activités"
                    onSelect={() => run({ type: "view", view: "portfolio" })}
                    className={item}
                  >
                    <Row icon={<LayoutGrid size={16} />}>Portefeuille</Row>
                  </Command.Item>
                )}
                <Command.Item
                  value="pont accueil aujourd'hui"
                  onSelect={() => run({ type: "view", view: "bridge" })}
                  className={item}
                >
                  <Row icon={<Radar size={16} />} hint="1">
                    Direction générale
                  </Row>
                </Command.Item>
                <Command.Item
                  value="flux missions kanban"
                  onSelect={() => run({ type: "view", view: "flow" })}
                  className={item}
                >
                  <Row icon={<Briefcase size={16} />} hint="2">
                    Missions opérationnelles
                  </Row>
                </Command.Item>
                {owner && (
                  <Command.Item
                    value="équipage équipe"
                    onSelect={() => run({ type: "view", view: "crew" })}
                    className={item}
                  >
                    <Row icon={<Users size={16} />} hint="3">
                      Équipe
                    </Row>
                  </Command.Item>
                )}
                <Command.Item
                  value="procédures sop modèles"
                  onSelect={() => run({ type: "view", view: "procedures" })}
                  className={item}
                >
                  <Row icon={<BookOpen size={16} />} hint="4">
                    Procédures
                  </Row>
                </Command.Item>
                {s?.owner && (
                  <Command.Item
                    value="loukas projet client site app web automatisation développement mise en ligne"
                    onSelect={() => run({ type: "view", view: "loukas" })}
                    className={item}
                  >
                    <Row icon={<Sparkles size={16} />} hint="5">
                      Studio · production
                    </Row>
                  </Command.Item>
                )}
                {s?.owner && (
                  <Command.Item
                    value="agents ia chatgpt dg clé api automatisation journal"
                    onSelect={() => run({ type: "view", view: "agents" })}
                    className={item}
                  >
                    <Row icon={<Bot size={16} />} hint="6">
                      Agents IA · clés et journal
                    </Row>
                  </Command.Item>
                )}
                {s && (
                  <Command.Item
                    value="trier captures inbox"
                    onSelect={() => run({ type: "triage" })}
                    className={item}
                  >
                    <Row icon={<Inbox size={16} />}>
                      Trier les captures ({s.inbox.filter((i) => !i.processed).length})
                    </Row>
                  </Command.Item>
                )}
                {owner && (
                  <Command.Item
                    value="ia conseil avis intelligence"
                    disabled={!canAsk}
                    onSelect={() => run({ type: "advisor" })}
                    className={item + " data-[disabled=true]:opacity-40"}
                  >
                    <Row icon={<Sparkles size={16} />}>
                      {canAsk ? "Demander un avis à Maximus" : "Maximus — indisponible en démo"}
                    </Row>
                  </Command.Item>
                )}
              </Command.Group>
              {s && (
                <Command.Group heading="Missions" className={group}>
                  {s.tasks
                    .filter((t) => t.status !== "done")
                    .slice(0, 60)
                    .map((t) => (
                      <Command.Item
                        key={t.id}
                        value={"mission " + t.title + " " + t.id}
                        onSelect={() => run({ type: "open", id: t.id })}
                        className={item}
                      >
                        <Row icon={<Dot color={STATUS_COLOR[t.status]} />}>{t.title}</Row>
                      </Command.Item>
                    ))}
                </Command.Group>
              )}
              {orgs.length > 1 && (
                <Command.Group heading="Activités" className={group}>
                  {orgs.map((o) => (
                    <Command.Item
                      key={o.id}
                      value={"activité " + o.name + " " + o.id}
                      onSelect={() => run({ type: "org", id: o.id })}
                      className={item}
                    >
                      <Row icon={<ArrowRight size={16} />}>{o.name}</Row>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
