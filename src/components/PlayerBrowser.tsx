import { useMemo, useState } from "react";
import { asset } from "../lib/data";
import { money, pts } from "../lib/format";
import { normalize, quotaLabel, recentAverage, statusLabel } from "../lib/labels";
import { POSITION_LABEL, POSITION_LABEL_PLURAL, POSITION_ORDER } from "../lib/rules";
import type { Dataset, Player, Position } from "../lib/types";
import { Spark } from "./charts";

type Sort = "average" | "form" | "priceDesc" | "priceAsc" | "value";

interface Props {
  data: Dataset;
  /** Fija la posición (al rellenar un hueco). */
  lockedPosition?: Position | null;
  taken?: Set<number>;
  onSelect: (p: Player) => void;
  autoFocus?: boolean;
  /** Texto del estado "ya en tu plantilla". */
  takenLabel?: string;
}

export default function PlayerBrowser({ data, lockedPosition = null, taken, onSelect, autoFocus, takenLabel = "En tu plantilla" }: Props) {
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<Position | "all">(lockedPosition ?? "all");
  const [team, setTeam] = useState<number | "all">("all");
  const [sort, setSort] = useState<Sort>("average");
  const [onlyFit, setOnlyFit] = useState(false);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    const res = data.players.filter((p) => {
      if (pos !== "all" && p.position !== pos) return false;
      if (team !== "all" && p.teamId !== team) return false;
      if (onlyFit && p.status !== "fit") return false;
      if (!q) return true;
      return normalize(`${p.name} ${p.nick ?? ""} ${data.teamsById.get(p.teamId)?.name ?? ""}`).includes(q);
    });
    const by: Record<Sort, (a: Player, b: Player) => number> = {
      average: (a, b) => (b.average ?? 0) - (a.average ?? 0),
      form: (a, b) => recentAverage(b) - recentAverage(a),
      value: (a, b) => (b.average ?? 0) / b.price - (a.average ?? 0) / a.price,
      priceDesc: (a, b) => b.price - a.price,
      priceAsc: (a, b) => a.price - b.price,
    };
    return res.sort(by[sort]);
  }, [data, query, pos, team, sort, onlyFit]);

  return (
    <div className="browser">
      <div className="browser-controls">
        <label className="search">
          <svg viewBox="0 0 20 20" aria-hidden>
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M13 13l4 4" />
          </svg>
          <input
            type="search"
            placeholder="Busca por nombre o equipo"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Buscar jugador"
            autoFocus={autoFocus}
          />
        </label>
        {!lockedPosition && (
          <div className="segmented small" role="radiogroup" aria-label="Posición">
            {(["all", ...POSITION_ORDER] as const).map((p) => (
              <button key={p} role="radio" aria-checked={pos === p} className={pos === p ? "on" : ""} onClick={() => setPos(p)}>
                {p === "all" ? "Todos" : POSITION_LABEL_PLURAL[p]}
              </button>
            ))}
          </div>
        )}
        <div className="filters">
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
            <option value="value">Mejor relación puntos y precio</option>
            <option value="priceDesc">Más caros</option>
            <option value="priceAsc">Más baratos</option>
          </select>
          <label className="check">
            <input type="checkbox" checked={onlyFit} onChange={(e) => setOnlyFit(e.target.checked)} />
            Solo disponibles
          </label>
        </div>
        <p className="browser-count">{list.length === 1 ? "1 jugador" : `${list.length} jugadores`}</p>
      </div>

      <ol className="player-list">
        {list.map((p) => {
          const t = data.teamsById.get(p.teamId);
          const isTaken = taken?.has(p.id) ?? false;
          const quota = quotaLabel(p);
          const status = statusLabel(p);
          return (
            <li key={p.id}>
              <button className="player-row" disabled={isTaken} onClick={() => onSelect(p)}>
                <span className="avatar">{p.photo && <img src={asset(p.photo)} alt="" loading="lazy" decoding="async" />}</span>
                <span className="pr-main">
                  <span className="pr-name">{p.name}</span>
                  <span className="pr-sub">
                    {t && <img className="team-logo" src={asset(t.logo)} alt="" loading="lazy" />}
                    {t?.shortName}
                    {!lockedPosition && <span className="pill">{POSITION_LABEL[p.position]}</span>}
                    {quota && <span className="pill">{quota}</span>}
                    {status && <span className={`pill ${p.status}`}>{status}</span>}
                    {isTaken && <span className="pill">{takenLabel}</span>}
                  </span>
                </span>
                <Spark player={p} />
                <span className="pr-num">
                  <span className="pr-avg" title="Valoración media">
                    {pts(p.average)}
                  </span>
                  <span className="pr-price">{money(p.price)}</span>
                </span>
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="empty">Ningún jugador coincide. Prueba con otro nombre o quita filtros.</li>}
      </ol>
    </div>
  );
}
