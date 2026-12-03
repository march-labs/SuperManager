import { AnimatePresence, motion } from "motion/react";
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import Explain from "../components/Explain";
import { AskCard, CreatedCard, RecoCard, StartCard, TeamCard } from "../components/StageCards";
import { AnimatedNumber, spring, useInView, usePageVisible } from "../components/ui";
import { pts } from "../lib/format";
import type { CourtSlot, Workspace } from "../lib/useWorkspace";
import type { Dataset } from "../lib/types";

const ArenaCourt = lazy(() => import("../components/three/ArenaCourt"));

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function FlatCourt({ court, onSlot }: { court: CourtSlot[]; onSlot?: (i: number) => void }) {
  return (
    <div className="court-fallback">
      {court.map((c, i) => (
        <button key={i} disabled={!onSlot} onClick={() => onSlot?.(i)} className={c.highlight ? "new" : ""}>
          {c.player ? c.player.shortName : "Vacío"}
        </button>
      ))}
    </div>
  );
}

type Tab = "team" | "reco";

interface Props {
  data: Dataset;
  ws: Workspace;
  isMobile: boolean;
  reduced: boolean;
  onPickSlot: (i: number) => void;
}

export default function CourtPage({ data, ws, isMobile, reduced, onPickSlot }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const explainRef = useRef<HTMLElement>(null);
  const inView = useInView(stageRef);
  const visible = usePageVisible();
  const [tab, setTab] = useState<Tab>("team");
  const [editing, setEditing] = useState(false);
  const teamShort = (id: number) => data.teamsById.get(id)?.shortName ?? "";

  const r = ws.result;
  const improveResult = r?.mode === "improve" ? r : null;
  useEffect(() => {
    if (improveResult) setTab("reco");
  }, [improveResult]);

  const firstVisit = !ws.hasTeam && !editing && !r;
  const state: "start" | "created" | "reco" | "ask" | "team" = r
    ? r.mode === "create"
      ? "created"
      : "reco"
    : firstVisit
      ? "start"
      : tab === "reco"
        ? "ask"
        : "team";

  const canPick = state === "team";
  const onSlot = canPick ? onPickSlot : undefined;
  const j = data.meta.currentJourney;

  const lead = (() => {
    if (state === "start") return null;
    if (improveResult && improveResult.changes.length > 0)
      return (
        <>
          {pts(improveResult.projectedPointsBefore ?? 0)} puntos previstos ahora.{" "}
          <b>
            <AnimatedNumber value={improveResult.projectedPoints} format={pts} />
          </b>{" "}
          con la recomendación.
        </>
      );
    if (r?.mode === "create")
      return (
        <>
          Equipo creado con IA: <b>{pts(r.projectedPoints)}</b> puntos previstos.
        </>
      );
    return (
      <>
        <b>
          <AnimatedNumber value={ws.courtPoints} format={pts} />
        </b>{" "}
        puntos previstos para la {j?.name.toLowerCase() ?? "jornada"}.
      </>
    );
  })();

  const card = (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={state}
        className="stage-card"
        initial={reduced ? false : { opacity: 0, y: 14, filter: "blur(6px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={reduced ? undefined : { opacity: 0, y: -10, filter: "blur(6px)" }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      >
        {state === "start" && <StartCard ws={ws} reduced={reduced} onAddOwn={() => setEditing(true)} />}
        {state === "team" && <TeamCard data={data} ws={ws} onPickSlot={onPickSlot} onAskReco={() => setTab("reco")} />}
        {state === "ask" && <AskCard ws={ws} />}
        {state === "reco" && (
          <RecoCard
            data={data}
            ws={ws}
            reduced={reduced}
            hideApply={isMobile}
            onWhy={() => explainRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" })}
          />
        )}
        {state === "created" && <CreatedCard ws={ws} />}
        {ws.error && (
          <p className="hint error card-error" role="alert">
            {ws.error}
          </p>
        )}
      </motion.div>
    </AnimatePresence>
  );

  return (
    <div className="court-page">
      <section className={`stage stage-${state}`} aria-label="Tu cancha">
        <div className="stage-court" ref={stageRef}>
          <Boundary fallback={<FlatCourt court={ws.court} onSlot={onSlot} />}>
            <Suspense fallback={null}>
              <ArenaCourt
                slots={ws.court}
                teamShort={teamShort}
                onSlotClick={onSlot}
                reducedMotion={reduced}
                active={inView && visible}
                compact={isMobile}
              />
            </Suspense>
          </Boundary>
          <div className="stage-vignette" aria-hidden />
          <AnimatePresence>
            {ws.pending && (
              <motion.div className="stage-pending" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <span className="spinner" aria-hidden />
                Calculando la mejor combinación
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {state !== "start" && (
          <div className="stage-copy">
            <motion.h1 initial={reduced ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
              Tu equipo
            </motion.h1>
            {lead && <p className="stage-lead">{lead}</p>}
            {ws.hasTeam && !r && (
              <div className="segmented" role="tablist" aria-label="Vista">
                {(
                  [
                    ["team", "Mi equipo"],
                    ["reco", "Recomendación"],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
                    {tab === id && <motion.span layoutId="stage-seg" className="seg-pill" transition={spring} />}
                    <span className="seg-label">{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!isMobile && card}

        <p className="stage-legend">
          {improveResult && improveResult.changes.length > 0 ? (
            <>
              <span>
                <i className="dot new" />
                Entra
              </span>
              <span>
                <i className="dot ghost" />
                Sale
              </span>
            </>
          ) : canPick ? (
            <span>Toca un hueco o un jugador para elegirlo</span>
          ) : null}
          <span className="muted">Arrastra la cancha para girarla</span>
        </p>

        {isMobile && card}
      </section>

      {improveResult && improveResult.changes.length > 0 && (
        <Explain ref={explainRef} data={data} result={improveResult} cashBefore={ws.cash} reduced={reduced} />
      )}

      <AnimatePresence>
        {isMobile && improveResult && improveResult.changes.length > 0 && (
          <motion.div className="sticky-cta" initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 90 }} transition={spring}>
            <button className="btn-primary wide" onClick={ws.apply}>
              Aplicar {improveResult.changes.length === 1 ? "1 cambio" : `${improveResult.changes.length} cambios`}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
