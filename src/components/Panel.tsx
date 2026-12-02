import { AnimatePresence, motion } from "motion/react";
import type { RecommendMode } from "../lib/contract";
import type { Dataset } from "../lib/types";
import type { Workspace } from "../lib/useWorkspace";
import Results from "./Results";
import SquadList from "./SquadList";
import { spring } from "./ui";

interface Props {
  data: Dataset;
  ws: Workspace;
  onPickSlot: (i: number) => void;
  onRun: () => void;
}

const MODES: { id: RecommendMode; label: string }[] = [
  { id: "create", label: "Crear equipo" },
  { id: "improve", label: "Mejorar mi equipo" },
];

export default function Panel({ data, ws, onPickSlot, onRun }: Props) {
  const { rules, mode, result, pending, check, complete, squadPlayers } = ws;
  const view = result ? "result" : mode;

  return (
    <div className="panel">
      <div className="segmented" role="tablist" aria-label="Modo">
        {MODES.map((m) => (
          <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => ws.setMode(m.id)}>
            {mode === m.id && <motion.span layoutId="seg-pill" className="seg-pill" transition={spring} />}
            <span className="seg-label">{m.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
        >
          {result ? (
            <Results data={data} result={result} onApply={ws.apply} onDiscard={ws.discard} />
          ) : mode === "create" ? (
            <section className="form">
              <h2>Empieza desde cero</h2>
              <p className="lede">
                Te proponemos 10 jugadores (2 bases, 4 aleros y 4 pívots) que respetan los cupos y sacan el máximo de tu presupuesto.
              </p>
              <label className="field">
                <span>Presupuesto</span>
                <input
                  inputMode="numeric"
                  value={ws.budgetText}
                  onChange={(e) => ws.setBudgetText(e.target.value)}
                  onBlur={ws.commitBudget}
                  aria-invalid={ws.budgetValue == null}
                />
              </label>
              {ws.budgetValue == null && <p className="hint error">Escribe una cantidad, por ejemplo 5.000.000.</p>}
              <button className="btn-primary wide" disabled={pending || ws.budgetValue == null} onClick={onRun}>
                {pending ? "Calculando…" : "Generar plantilla"}
              </button>
            </section>
          ) : (
            <section className="form">
              <h2>Tu plantilla</h2>
              <p className="lede">Añade tus 10 jugadores y el dinero que tienes en caja. Toca un jugador para cambiarlo.</p>
              <SquadList
                data={data}
                slots={ws.slots}
                locked={ws.locked}
                onAdd={onPickSlot}
                onRemove={(i) => ws.setSlot(i, null)}
                onToggleLock={ws.toggleLock}
              />
              <div className="row-fields">
                <label className="field">
                  <span>Dinero en caja</span>
                  <input inputMode="numeric" value={ws.cashText} onChange={(e) => ws.setCashInput(e.target.value)} onBlur={ws.commitCash} />
                </label>
                <div className="field">
                  <span id="changes-label">Cambios</span>
                  <div className="stepper" role="group" aria-labelledby="changes-label">
                    <button aria-label="Menos cambios" disabled={ws.maxChanges <= 1} onClick={() => ws.setMaxChanges((n) => n - 1)}>
                      −
                    </button>
                    <output aria-live="polite">{ws.maxChanges}</output>
                    <button
                      aria-label="Más cambios"
                      disabled={ws.maxChanges >= rules.changesPerJourney}
                      onClick={() => ws.setMaxChanges((n) => n + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              {complete && check.problems.length > 0 && (
                <ul className="hint error">
                  {check.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {!complete && (
                <p className="hint">
                  {rules.squadSize - squadPlayers.length === 1
                    ? "Falta 1 jugador para completar la plantilla."
                    : `Faltan ${rules.squadSize - squadPlayers.length} jugadores para completar la plantilla.`}
                </p>
              )}
              <button className="btn-primary wide" disabled={pending || !complete} onClick={onRun}>
                {pending ? "Calculando…" : "Recomendar cambios"}
              </button>
            </section>
          )}
        </motion.div>
      </AnimatePresence>
      {ws.error && (
        <p className="hint error" role="alert">
          {ws.error}
        </p>
      )}
    </div>
  );
}
