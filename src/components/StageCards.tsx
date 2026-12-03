import { motion } from "motion/react";
import { lazy, Suspense, useRef } from "react";
import { asset } from "../lib/data";
import { money, pts, signedPts } from "../lib/format";
import type { Dataset } from "../lib/types";
import type { Workspace } from "../lib/useWorkspace";
import SquadList from "./SquadList";
import { AnimatedNumber, spring, useInView, usePageVisible } from "./ui";

const Ball3D = lazy(() => import("./three/Ball3D"));

const stagger = (i: number, reduced: boolean) =>
  reduced ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: 0.05 * i } };

/** Primera visita: crear con IA o añadir los jugadores que ya tienes. */
export function StartCard({ ws, onAddOwn, reduced }: { ws: Workspace; onAddOwn: () => void; reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const visible = usePageVisible();
  return (
    <div className="card-body">
      <div className="card-ball" ref={ref} aria-hidden>
        <Suspense fallback={null}>
          <Ball3D active={inView && visible} reducedMotion={reduced} />
        </Suspense>
      </div>
      <h2 className="card-title">Empieza tu equipo</h2>
      <p className="card-text">
        10 jugadores: 2 bases, 4 aleros y 4 pívots. Máximo {ws.rules.maxExtraCommunity} extracomunitarios y mínimo {ws.rules.minNational} nacionales.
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
      <button className="btn-primary wide" disabled={ws.pending || ws.budgetValue == null} onClick={() => ws.run("create")}>
        {ws.pending ? "Creando tu equipo…" : "Crear mi equipo con IA"}
      </button>
      <button className="btn-text wide" onClick={onAddOwn}>
        Ya tengo equipo, añadir mis jugadores
      </button>
    </div>
  );
}

/** Mi equipo: editar los 10 jugadores y la caja. */
export function TeamCard({ data, ws, onPickSlot, onAskReco }: { data: Dataset; ws: Workspace; onPickSlot: (i: number) => void; onAskReco: () => void }) {
  const missing = ws.rules.squadSize - ws.squadPlayers.length;
  return (
    <div className="card-body">
      <h2 className="card-title small">Tus jugadores</h2>
      <p className="card-text">Toca un jugador en la cancha o en la lista para cambiarlo. Con el candado no se venderá.</p>
      <div className="card-scroll">
        <SquadList
          data={data}
          slots={ws.slots}
          locked={ws.locked}
          onAdd={onPickSlot}
          onRemove={(i) => ws.setSlot(i, null)}
          onToggleLock={ws.toggleLock}
        />
      </div>
      <label className="field">
        <span>Dinero en caja</span>
        <input inputMode="numeric" value={ws.cashText} onChange={(e) => ws.setCashInput(e.target.value)} onBlur={ws.commitCash} />
      </label>
      {missing > 0 ? (
        <p className="hint">{missing === 1 ? "Falta 1 jugador." : `Faltan ${missing} jugadores.`}</p>
      ) : (
        ws.check.problems.length > 0 && (
          <ul className="hint error">
            {ws.check.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )
      )}
      <button className="btn-primary wide" disabled={!ws.complete} onClick={onAskReco}>
        Ver recomendación
      </button>
      <button className="btn-text wide" onClick={ws.clearTeam}>
        Empezar de cero
      </button>
    </div>
  );
}

/** Antes de pedir la recomendación: caja y número de cambios. */
export function AskCard({ ws }: { ws: Workspace }) {
  return (
    <div className="card-body">
      <h2 className="card-title small">Recomendación para la jornada</h2>
      <p className="card-text">Buscamos los cambios que más puntos previstos suman con tu caja, sin romper posiciones ni cupos.</p>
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
            <button aria-label="Más cambios" disabled={ws.maxChanges >= ws.rules.changesPerJourney} onClick={() => ws.setMaxChanges((n) => n + 1)}>
              +
            </button>
          </div>
        </div>
      </div>
      {!ws.complete && <p className="hint">Completa tus 10 jugadores en Mi equipo para pedir la recomendación.</p>}
      <button className="btn-primary wide" disabled={ws.pending || !ws.complete} onClick={() => ws.run("improve")}>
        {ws.pending ? "Calculando…" : "Pedir recomendación"}
      </button>
    </div>
  );
}

/** Recomendación recibida: total, lista de cambios y un solo botón. */
export function RecoCard({ data, ws, onWhy, reduced, hideApply = false }: { data: Dataset; ws: Workspace; onWhy: () => void; reduced: boolean; hideApply?: boolean }) {
  const r = ws.result!;
  const get = (id: number | null) => (id != null ? data.playersById.get(id) : undefined);
  if (r.changes.length === 0) {
    return (
      <div className="card-body">
        <h2 className="card-title small">Tu equipo ya está bien</h2>
        <p className="card-text">No hay ningún cambio que sume puntos previstos con tu caja. Prueba a quitar candados o a tener más dinero.</p>
        <button className="btn-text wide" onClick={ws.discard}>
          Volver
        </button>
      </div>
    );
  }
  const gain = r.projectedPoints - (r.projectedPointsBefore ?? 0);
  const n = r.changes.length;
  return (
    <div className="card-body">
      <p className="card-kicker">Recomendación para la {data.meta.currentJourney?.name.toLowerCase() ?? "jornada"}</p>
      <div className="gain">
        <strong>
          +<AnimatedNumber value={gain} format={pts} />
        </strong>
        <span>puntos previstos con {n === 1 ? "1 cambio" : `${n} cambios`}</span>
      </div>
      <ol className="swaps">
        {r.changes.map((c, i) => {
          const out = get(c.out);
          const inn = get(c.in)!;
          return (
            <motion.li key={`${c.out}-${c.in}`} {...stagger(i, reduced)}>
              <span className="swap-out">{out?.photo && <img src={asset(out.photo)} alt="" />}</span>
              <span className="swap-arrow" aria-hidden />
              <span className="swap-in">{inn.photo && <img src={asset(inn.photo)} alt="" />}</span>
              <span className="swap-names">
                <b>{inn.shortName}</b>
                <small>por {out?.shortName}</small>
              </span>
              <em>{signedPts(c.deltaPoints)}</em>
            </motion.li>
          );
        })}
      </ol>
      <p className="card-foot">Te quedarán {money(r.cashAfter)} en caja.</p>
      {!hideApply && (
        <button className="btn-primary wide" onClick={ws.apply}>
          Aplicar {n === 1 ? "1 cambio" : `${n} cambios`}
        </button>
      )}
      <div className="card-actions">
        <button className="btn-text" onClick={onWhy}>
          Ver por qué
        </button>
        <button className="btn-text" onClick={ws.discard}>
          Descartar
        </button>
      </div>
    </div>
  );
}

/** Equipo creado con IA. */
export function CreatedCard({ ws }: { ws: Workspace }) {
  const r = ws.result!;
  return (
    <div className="card-body">
      <p className="card-kicker">Tu equipo con IA</p>
      <div className="gain">
        <strong>
          <AnimatedNumber value={r.projectedPoints} format={pts} />
        </strong>
        <span>puntos previstos en la jornada</span>
      </div>
      <dl className="mini-stats">
        <div>
          <dt>Valor</dt>
          <dd>{money(ws.courtCheck.cost)}</dd>
        </div>
        <div>
          <dt>Te sobran</dt>
          <dd>{money(r.cashAfter)}</dd>
        </div>
        <div>
          <dt>Nacionales</dt>
          <dd>{ws.courtCheck.national}</dd>
        </div>
      </dl>
      <button className="btn-primary wide" onClick={ws.apply}>
        Usar este equipo
      </button>
      <button className="btn-text wide" onClick={ws.discard}>
        Descartar
      </button>
    </div>
  );
}
