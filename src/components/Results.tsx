import { motion } from "motion/react";
import type { RecommendResponse } from "../lib/contract";
import { asset } from "../lib/data";
import { money, pts, signedMoney, signedPts } from "../lib/format";
import type { Dataset } from "../lib/types";
import { spring } from "./ui";

interface Props {
  data: Dataset;
  result: RecommendResponse;
  onApply: () => void;
  onDiscard: () => void;
}

export default function Results({ data, result, onApply, onDiscard }: Props) {
  const get = (id: number | null) => (id != null ? data.playersById.get(id) : undefined);

  if (result.mode === "create") {
    return (
      <section className="results" aria-live="polite">
        <h2>Tu plantilla recomendada</h2>
        <p className="results-summary">
          {pts(result.projectedPoints)} puntos esperados en la jornada. Te sobran {money(result.cashAfter)}.
        </p>
        <ol className="picks">
          {result.squad.map((id, i) => {
            const p = get(id)!;
            return (
              <motion.li key={id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.035 * i }}>
                <span className="avatar sm">{p.photo && <img src={asset(p.photo)} alt="" />}</span>
                <span className="pick-name">{p.shortName}</span>
                <span className="pick-team">{data.teamsById.get(p.teamId)?.shortName}</span>
                <span className="pick-price">{money(p.price)}</span>
              </motion.li>
            );
          })}
        </ol>
        <div className="results-actions">
          <button className="btn-primary" onClick={onApply}>
            Usar esta plantilla
          </button>
          <button className="btn-plain" onClick={onDiscard}>
            Descartar
          </button>
        </div>
      </section>
    );
  }

  if (result.changes.length === 0) {
    return (
      <section className="results" aria-live="polite">
        <h2>Tu plantilla ya está bien</h2>
        <p className="results-summary">
          No encontramos ningún cambio que mejore tus puntos esperados con el dinero que tienes. Prueba a desbloquear
          jugadores o a aumentar la caja.
        </p>
        <div className="results-actions">
          <button className="btn-plain" onClick={onDiscard}>
            Volver
          </button>
        </div>
      </section>
    );
  }

  const gain = result.projectedPoints - (result.projectedPointsBefore ?? 0);
  const n = result.changes.length;
  return (
    <section className="results" aria-live="polite">
      <h2>
        {n === 1 ? "1 cambio recomendado" : `${n} cambios recomendados`}
      </h2>
      <p className="results-summary">
        {signedPts(gain)} puntos esperados en la jornada. Te quedarán {money(result.cashAfter)} en caja.
      </p>
      <ol className="changes">
        {result.changes.map((c, i) => {
          const out = get(c.out);
          const inn = get(c.in)!;
          return (
            <motion.li
              key={`${c.out}-${c.in}`}
              className="change"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: 0.06 * i }}
            >
              <div className="change-players">
                <div className="change-out">
                  <span className="avatar sm">{out?.photo && <img src={asset(out.photo)} alt="" />}</span>
                  <span>
                    <span className="change-verb">Sale</span>
                    <span className="change-name">{out?.shortName}</span>
                  </span>
                </div>
                <svg className="change-arrow" viewBox="0 0 24 12" aria-hidden>
                  <path d="M1 6h20M16 1l5 5-5 5" />
                </svg>
                <div className="change-in">
                  <span className="avatar sm">{inn.photo && <img src={asset(inn.photo)} alt="" />}</span>
                  <span>
                    <span className="change-verb">Entra</span>
                    <span className="change-name">{inn.shortName}</span>
                  </span>
                </div>
              </div>
              <p className="change-reason">{c.reason}.</p>
              <dl className="change-figures">
                <div>
                  <dt>Puntos</dt>
                  <dd className={c.deltaPoints >= 0 ? "up" : "down"}>{signedPts(c.deltaPoints)}</dd>
                </div>
                <div>
                  <dt>Coste</dt>
                  <dd>{signedMoney(c.cost)}</dd>
                </div>
              </dl>
            </motion.li>
          );
        })}
      </ol>
      <div className="results-actions">
        <button className="btn-primary" onClick={onApply}>
          Aplicar {n === 1 ? "cambio" : "cambios"}
        </button>
        <button className="btn-plain" onClick={onDiscard}>
          Descartar
        </button>
      </div>
    </section>
  );
}
