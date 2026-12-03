import { motion } from "motion/react";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { Spark } from "../components/charts";
import { spring, useInView, usePageVisible } from "../components/ui";
import { asset } from "../lib/data";
import { money, pts, signedMoney } from "../lib/format";
import { normalize, recentAverage, statusLabel } from "../lib/labels";
import { POSITION_LABEL, POSITION_LABEL_PLURAL, POSITION_ORDER } from "../lib/rules";
import type { Dataset, Player, Position } from "../lib/types";

const Ball3D = lazy(() => import("../components/three/Ball3D"));

type Sort = "average" | "form" | "value" | "priceDesc" | "priceAsc" | "trend";

interface Props {
  data: Dataset;
  isMobile: boolean;
  reduced: boolean;
  onOpen: (p: Player) => void;
}

function Highlight({ title, note, players, data, onOpen, i, reduced }: { title: string; note: string; players: Player[]; data: Dataset; onOpen: (p: Player) => void; i: number; reduced: boolean }) {
  return (
    <motion.section
      className="highlight"
      initial={reduced ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: 0.08 * i }}
    >
      <h2>{title}</h2>
      <p>{note}</p>
      <ol>
        {players.map((p) => {
          const t = data.teamsById.get(p.teamId);
          const st = statusLabel(p);
          return (
            <li key={p.id}>
              <button onClick={() => onOpen(p)}>
                <span className="hl-avatar">
                  {p.photo && <img src={asset(p.photo)} alt="" loading="lazy" />}
                  {t && <img className="hl-logo" src={asset(t.logo)} alt="" loading="lazy" />}
                </span>
                <span className="hl-text">
                  <b>{p.shortName}</b>
                  <small>{st ?? `${pts(p.average)} de media, ${money(p.price)}`}</small>
                </span>
                <Spark player={p} />
              </button>
            </li>
          );
        })}
      </ol>
    </motion.section>
  );
}

export default function StatsPage({ data, isMobile, reduced, onOpen }: Props) {
  const ballRef = useRef<HTMLDivElement>(null);
  const inView = useInView(ballRef);
  const visible = usePageVisible();
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<Position | "all">("all");
  const [team, setTeam] = useState<number | "all">("all");
  const [sort, setSort] = useState<Sort>("average");
  const [limit, setLimit] = useState(40);

  const highlights = useMemo(() => {
    const fit = data.players.filter((p) => p.status === "fit");
    return {
      hot: [...fit].sort((a, b) => recentAverage(b) - recentAverage(a)).slice(0, 4),
      cheap: fit
        .filter((p) => p.price <= 450_000 && (p.average ?? 0) > 0)
        .sort((a, b) => (b.average ?? 0) / b.price - (a.average ?? 0) / a.price)
        .slice(0, 4),
      out: data.players
        .filter((p) => p.status !== "fit")
        .sort((a, b) => (b.average ?? 0) - (a.average ?? 0))
        .slice(0, 4),
    };
  }, [data]);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    const by: Record<Sort, (a: Player, b: Player) => number> = {
      average: (a, b) => (b.average ?? 0) - (a.average ?? 0),
      form: (a, b) => recentAverage(b) - recentAverage(a),
      value: (a, b) => (b.average ?? 0) / b.price - (a.average ?? 0) / a.price,
      priceDesc: (a, b) => b.price - a.price,
      priceAsc: (a, b) => a.price - b.price,
      trend: (a, b) => b.price - b.initialPrice - (a.price - a.initialPrice),
    };
    return data.players
      .filter((p) => (pos === "all" || p.position === pos) && (team === "all" || p.teamId === team))
      .filter((p) => !q || normalize(`${p.name} ${p.nick ?? ""} ${data.teamsById.get(p.teamId)?.name ?? ""}`).includes(q))
      .sort(by[sort]);
  }, [data, query, pos, team, sort]);

  const shown = list.slice(0, limit);

  return (
    <div className="stats-page">
      <header className="stats-head">
        <div>
          <motion.h1 initial={reduced ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
            Estadísticas
          </motion.h1>
          <p>
            Los {data.players.length} jugadores de la Liga Endesa en la {data.meta.currentJourney?.name.toLowerCase() ?? "jornada"}. Toca uno
            para ver su ficha.
          </p>
        </div>
        <div className="stats-ball" ref={ballRef} aria-hidden>
          <Suspense fallback={null}>
            <Ball3D active={inView && visible} reducedMotion={reduced} />
          </Suspense>
        </div>
      </header>

      <div className="highlights">
        <Highlight i={0} reduced={reduced} title="En racha" note="Mejor media en las últimas jornadas" players={highlights.hot} data={data} onOpen={onOpen} />
        <Highlight i={1} reduced={reduced} title="Gangas" note="Más puntos por euro, por debajo de 450 mil €" players={highlights.cheap} data={data} onOpen={onOpen} />
        <Highlight i={2} reduced={reduced} title="Bajas y dudas" note="Si tienes alguno, piensa en cambiarlo" players={highlights.out} data={data} onOpen={onOpen} />
      </div>

      <section className="table-section" aria-label="Todos los jugadores">
        <div className="toolbar">
          <label className="search">
            <svg viewBox="0 0 20 20" aria-hidden>
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="M13 13l4 4" />
            </svg>
            <input type="search" placeholder="Buscar jugador o equipo" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar jugador" />
          </label>
          <div className="chips" role="radiogroup" aria-label="Posición">
            {(["all", ...POSITION_ORDER] as const).map((p) => (
              <button key={p} role="radio" aria-checked={pos === p} className={pos === p ? "on" : ""} onClick={() => setPos(p)}>
                {p === "all" ? "Todos" : POSITION_LABEL_PLURAL[p]}
              </button>
            ))}
          </div>
          <select value={team} onChange={(e) => setTeam(e.target.value === "all" ? "all" : Number(e.target.value))} aria-label="Equipo">
            <option value="all">Todos los equipos</option>
            {[...data.teams]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Ordenar">
            <option value="average">Mejor media</option>
            <option value="form">Mejor forma</option>
            <option value="value">Más puntos por euro</option>
            <option value="trend">Más revalorizados</option>
            <option value="priceDesc">Más caros</option>
            <option value="priceAsc">Más baratos</option>
          </select>
        </div>

        {isMobile ? (
          <ol className="m-list">
            {shown.map((p) => {
              const t = data.teamsById.get(p.teamId);
              const st = statusLabel(p);
              return (
                <li key={p.id}>
                  <button onClick={() => onOpen(p)}>
                    <span className="av">{p.photo && <img src={asset(p.photo)} alt="" loading="lazy" />}</span>
                    <span className="m-text">
                      <b>{p.shortName}</b>
                      <small>
                        {t && <img className="tl" src={asset(t.logo)} alt="" loading="lazy" />}
                        {t?.shortName}, {money(p.price)}
                        {st && <span className={`pill ${p.status}`}>{st}</span>}
                      </small>
                    </span>
                    <Spark player={p} />
                    <strong>{pts(p.average)}</strong>
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Jugador</th>
                <th>Equipo</th>
                <th>Posición</th>
                <th className="num">Precio</th>
                <th className="num">Media</th>
                <th>Últimas jornadas</th>
                <th className="num">Precio en la temporada</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const t = data.teamsById.get(p.teamId);
                const trend = p.price - p.initialPrice;
                const st = statusLabel(p);
                return (
                  <tr key={p.id} onClick={() => onOpen(p)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(p)}>
                    <td>
                      <span className="player-cell">
                        <span className="av">{p.photo && <img src={asset(p.photo)} alt="" loading="lazy" />}</span>
                        <b>{p.name}</b>
                        {st && <span className={`pill ${p.status}`}>{st}</span>}
                      </span>
                    </td>
                    <td>
                      <span className="team-cell">
                        {t && <img className="tl" src={asset(t.logo)} alt="" loading="lazy" />}
                        {t?.shortName}
                      </span>
                    </td>
                    <td>{POSITION_LABEL[p.position]}</td>
                    <td className="num">{money(p.price)}</td>
                    <td className="num">
                      <b>{pts(p.average)}</b>
                    </td>
                    <td>
                      <Spark player={p} />
                    </td>
                    <td className={`num ${trend >= 0 ? "up" : "down"}`}>{signedMoney(trend)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {list.length === 0 && <p className="empty">Ningún jugador coincide. Prueba con otro nombre o quita filtros.</p>}
        {list.length > limit && (
          <button className="btn-text more" onClick={() => setLimit((l) => l + 60)}>
            Ver más jugadores ({list.length - limit})
          </button>
        )}
      </section>
    </div>
  );
}
