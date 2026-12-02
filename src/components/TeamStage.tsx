import { AnimatePresence, motion } from "motion/react";
import { Component, lazy, Suspense, useRef, type ReactNode } from "react";
import { money, pts } from "../lib/format";
import type { CourtSlot, Workspace } from "../lib/useWorkspace";
import type { Dataset } from "../lib/types";
import { AnimatedNumber, useInView, usePageVisible } from "./ui";

const ArenaCourt = lazy(() => import("./three/ArenaCourt"));

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Fallback({ court, onSlot }: { court: CourtSlot[]; onSlot?: (i: number) => void }) {
  return (
    <div className="court-fallback">
      {court.map((c, i) => (
        <button key={i} disabled={!onSlot} onClick={() => onSlot?.(i)}>
          {c.player ? c.player.shortName : "Vacío"}
        </button>
      ))}
    </div>
  );
}

interface Props {
  data: Dataset;
  ws: Workspace;
  reducedMotion: boolean;
  compact: boolean;
  onSlot?: (i: number) => void;
}

export default function TeamStage({ data, ws, reducedMotion, compact, onSlot }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const visible = usePageVisible();
  const teamShort = (id: number) => data.teamsById.get(id)?.shortName ?? "";
  const { rules, courtCheck, courtPlayers, courtCash, courtPoints, result, mode, pending } = ws;
  const full = courtPlayers.length === rules.squadSize;

  return (
    <div className="stage">
      <div className="stage-court" ref={ref}>
        <div
          className="stage-backdrop"
          aria-hidden
          style={{ backgroundImage: `url(${import.meta.env.BASE_URL}photos/arena-empty-1000.webp)` }}
        />
        <Boundary fallback={<Fallback court={ws.court} onSlot={onSlot} />}>
          <Suspense fallback={<div className="court-loading" />}>
            <ArenaCourt
              slots={ws.court}
              teamShort={teamShort}
              onSlotClick={onSlot}
              reducedMotion={reducedMotion}
              active={inView && visible}
              compact={compact}
            />
          </Suspense>
        </Boundary>
        <AnimatePresence>
          {pending && (
            <motion.div
              className="stage-pending"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
            >
              <span className="spinner" aria-hidden />
              Calculando la mejor combinación
            </motion.div>
          )}
        </AnimatePresence>
        {mode === "create" && !result && !pending && (
          <p className="stage-hint">Genera una plantilla y aparecerá aquí, sobre la pista.</p>
        )}
      </div>
      <dl className="stats">
        <div>
          <dt>Valor plantilla</dt>
          <dd>
            <AnimatedNumber value={courtCheck.cost} format={money} />
          </dd>
        </div>
        <div>
          <dt>{result ? "Caja después" : mode === "create" ? "Presupuesto" : "Caja"}</dt>
          <dd className={courtCash < 0 ? "down" : undefined}>
            <AnimatedNumber value={courtCash} format={money} />
          </dd>
        </div>
        <div>
          <dt>Nacionales</dt>
          <dd className={full && courtCheck.national < rules.minNational ? "down" : undefined}>
            {courtCheck.national}
            <small> / mín. {rules.minNational}</small>
          </dd>
        </div>
        <div>
          <dt>Extracomunitarios</dt>
          <dd className={courtCheck.extraCommunity > rules.maxExtraCommunity ? "down" : undefined}>
            {courtCheck.extraCommunity}
            <small> / máx. {rules.maxExtraCommunity}</small>
          </dd>
        </div>
        <div>
          <dt>Puntos previstos</dt>
          <dd className="accent">
            <AnimatedNumber value={courtPoints} format={pts} />
          </dd>
        </div>
      </dl>
    </div>
  );
}
