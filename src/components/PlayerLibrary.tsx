import { useEffect, useMemo, useRef, useState } from "react";
import { asset } from "../lib/data";
import { money, pts } from "../lib/format";
import { POSITION_LABEL, POSITION_LABEL_PLURAL, POSITION_ORDER } from "../lib/rules";
import type { Dataset, Player, Position } from "../lib/types";

type Sort = "average" | "priceDesc" | "priceAsc" | "form";

interface Props {
  data: Dataset;
  /** Posición del hueco que se está rellenando (fija el filtro). */
  position: Position | null;
  /** Ids ya en la plantilla (se muestran desactivados). */
  taken: Set<number>;
  onPick: (player: Player) => void;
  onClose: () => void;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

function recent(p: Player) {
  return p.lastPoints.length ? p.lastPoints.reduce((s, x) => s + x.points, 0) / p.lastPoints.length : 0;
}

export function quotaLabel(p: Player): string | null {
  if (p.isNational) return "Nacional";
  if (p.isExtraCommunity) return "Extracomunitario";
  return null;
}

export function statusLabel(p: Player): string | null {
  if (p.status === "injured") return p.injuredDays > 0 ? `Lesionado, ${p.injuredDays} días` : "Lesionado";
  if (p.status === "doubtful") return "Duda";
  return null;
}

export default function PlayerLibrary({ data, position, taken, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<Position | "all">(position ?? "all");
  const [team, setTeam] = useState<number | "all">("all");
  const [sort, setSort] = useState<Sort>("average");
  const [onlyFit, setOnlyFit] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    const res = data.players.filter((p) => {
      if (pos !== "all" && p.position !== pos) return false;
      if (team !== "all" && p.teamId !== team) return false;
      if (onlyFit && p.status !== "fit") return false;
      if (!q) return true;
      const teamName = data.teamsById.get(p.teamId)?.name ?? "";
      return normalize(`${p.name} ${p.nick ?? ""} ${teamName}`).includes(q);
    });
    const by: Record<Sort, (a: Player, b: Player) => number> = {
      average: (a, b) => (b.average ?? 0) - (a.average ?? 0),
      form: (a, b) => recent(b) - recent(a),
      priceDesc: (a, b) => b.price - a.price,
      priceAsc: (a, b) => a.price - b.price,
    };
    return res.sort(by[sort]);
  }, [data, query, pos, team, sort, onlyFit]);

  const title = position ? `Elige un ${POSITION_LABEL[position].toLowerCase()}` : "Jugadores";

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <div className="sheet-grabber" aria-hidden />
          <div className="sheet-title-row">
            <h2>{title}</h2>
            <button className="btn-plain" onClick={onClose}>
              Cerrar
            </button>
          </div>
          <label className="search">
            <svg viewBox="0 0 20 20" aria-hidden>
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="M13 13l4 4" />
            </svg>
            <input
              ref={input}
              type="search"
              placeholder="Busca por nombre o equipo"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar jugador"
            />
          </label>
          <div className="filters">
            {!position && (
              <div className="segmented small" role="radiogroup" aria-label="Posición">
                {(["all", ...POSITION_ORDER] as const).map((p) => (
                  <button key={p} role="radio" aria-checked={pos === p} className={pos === p ? "on" : ""} onClick={() => setPos(p)}>
                    {p === "all" ? "Todos" : POSITION_LABEL_PLURAL[p]}
                  </button>
                ))}
              </div>
            )}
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
              <option value="priceDesc">Más caros</option>
              <option value="priceAsc">Más baratos</option>
            </select>
            <label className="check">
              <input type="checkbox" checked={onlyFit} onChange={(e) => setOnlyFit(e.target.checked)} />
              Solo disponibles
            </label>
          </div>
        </header>

        <ol className="player-list">
          {list.map((p) => {
            const t = data.teamsById.get(p.teamId);
            const isTaken = taken.has(p.id);
            const quota = quotaLabel(p);
            const status = statusLabel(p);
            return (
              <li key={p.id}>
                <button className="player-row" disabled={isTaken} onClick={() => onPick(p)}>
                  <span className="avatar">
                    {p.photo && <img src={asset(p.photo)} alt="" loading="lazy" />}
                  </span>
                  <span className="pr-main">
                    <span className="pr-name">{p.name}</span>
                    <span className="pr-sub">
                      {t && <img className="team-logo" src={asset(t.logo)} alt="" loading="lazy" />}
                      {t?.name}
                      {!position && <span className="pill">{POSITION_LABEL[p.position]}</span>}
                      {quota && <span className="pill">{quota}</span>}
                      {status && <span className={`pill ${p.status}`}>{status}</span>}
                      {isTaken && <span className="pill">En tu plantilla</span>}
                    </span>
                  </span>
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
          {list.length === 0 && <li className="empty">Ningún jugador coincide con la búsqueda. Prueba con otro nombre o quita filtros.</li>}
        </ol>
      </section>
    </div>
  );
}
