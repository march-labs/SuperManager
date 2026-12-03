import { motion } from "motion/react";
import { forwardRef } from "react";
import type { RecommendResponse } from "../lib/contract";
import { asset } from "../lib/data";
import { money, pts, signedMoney, signedPts } from "../lib/format";
import { checkSquad } from "../lib/rules";
import type { Dataset } from "../lib/types";
import { spring } from "./ui";

interface Props {
  data: Dataset;
  result: RecommendResponse;
  cashBefore: number;
  reduced: boolean;
}

const reveal = (i: number, reduced: boolean) =>
  reduced
    ? {}
    : {
        initial: { opacity: 0, y: 24 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: "-60px" },
        transition: { ...spring, delay: 0.06 * i },
      };

/** "Cómo mejora tu equipo": antes y después, y el porqué de cada cambio. */
const Explain = forwardRef<HTMLElement, Props>(function Explain({ data, result, cashBefore, reduced }, ref) {
  const before = result.projectedPointsBefore ?? 0;
  const after = result.projectedPoints;
  const scale = Math.max(after, before) * 1.08 || 1;
  const squadAfter = result.squad.map((id) => data.playersById.get(id)!).filter(Boolean);
  const check = checkSquad(squadAfter, data.meta.rules);
  const maxAvg = Math.max(
    10,
    ...result.changes.flatMap((c) => [data.playersById.get(c.in)?.average ?? 0, c.out != null ? data.playersById.get(c.out)?.average ?? 0 : 0]),
  );

  return (
    <section className="explain" ref={ref} aria-labelledby="explain-title">
      <div className="explain-head">
        <h2 id="explain-title">Cómo mejora tu equipo</h2>
        <p>
          El recomendador compara la previsión de puntos de cada jugador con la de los que hay en el mercado y solo propone
          cambios que caben en tu caja y respetan posiciones y cupos.
        </p>
      </div>

      <div className="compare" role="img" aria-label={`Ahora ${pts(before)} puntos previstos, con los cambios ${pts(after)}.`}>
        <div className="cmp-row">
          <span>Ahora</span>
          <div className="track">
            <motion.i
              initial={reduced ? false : { scaleX: 0 }}
              whileInView={{ scaleX: before / scale }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <b>{pts(before)}</b>
        </div>
        <div className="cmp-row after">
          <span>Con los cambios</span>
          <div className="track">
            <motion.i
              initial={reduced ? false : { scaleX: 0 }}
              whileInView={{ scaleX: after / scale }}
              viewport={{ once: true }}
              transition={{ duration: 1.1, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <b>{pts(after)}</b>
        </div>
        <p className="cmp-note">
          Caja: {money(cashBefore)} ahora, {money(result.cashAfter)} después. Cupos: {check.national} nacionales y {check.extraCommunity}{" "}
          {check.extraCommunity === 1 ? "extracomunitario" : "extracomunitarios"}.
        </p>
      </div>

      <div className="whys">
        {result.changes.map((c, i) => {
          const out = c.out != null ? data.playersById.get(c.out) : undefined;
          const inn = data.playersById.get(c.in)!;
          return (
            <motion.article className="why" key={`${c.out}-${c.in}`} {...reveal(i, reduced)}>
              <div className="pair" aria-hidden>
                {out?.photo && <img src={asset(out.photo)} alt="" />}
                {inn.photo && <img src={asset(inn.photo)} alt="" />}
              </div>
              <div className="why-body">
                <h3>
                  {inn.shortName} <span>entra por</span> {out?.shortName}
                </h3>
                <div className="bars" aria-label={`Media: ${out?.shortName} ${pts(out?.average)}, ${inn.shortName} ${pts(inn.average)}`}>
                  <div>
                    <span style={{ width: `${((out?.average ?? 0) / maxAvg) * 100}%` }} />
                    <label>{pts(out?.average)}</label>
                  </div>
                  <div className="in">
                    <span style={{ width: `${((inn.average ?? 0) / maxAvg) * 100}%` }} />
                    <label>{pts(inn.average)}</label>
                  </div>
                </div>
                <p>{c.reason}.</p>
              </div>
              <dl>
                <div>
                  <dt>Puntos</dt>
                  <dd className="up">{signedPts(c.deltaPoints)}</dd>
                </div>
                <div>
                  <dt>Coste</dt>
                  <dd>{signedMoney(c.cost)}</dd>
                </div>
              </dl>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
});

export default Explain;
