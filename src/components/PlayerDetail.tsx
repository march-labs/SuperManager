import { asset } from "../lib/data";
import { money, pts, shortDateTime, signedMoney } from "../lib/format";
import { quotaLabel, statusLabel } from "../lib/labels";
import { expectedPoints, POSITION_LABEL } from "../lib/rules";
import type { Dataset, Player } from "../lib/types";
import { BrokerScale, PointsBars } from "./charts";

interface Props {
  data: Dataset;
  player: Player;
  /** Acción principal (añadir a la plantilla). */
  action?: { label: string; onClick: () => void; disabled?: boolean; hint?: string };
  onClose: () => void;
}

export default function PlayerDetail({ data, player: p, action, onClose }: Props) {
  const team = data.teamsById.get(p.teamId);
  const opp = p.nextMatch?.opponentTeamId != null ? data.teamsById.get(p.nextMatch.opponentTeamId) : undefined;
  const match = data.meta.currentJourney?.matches.find(
    (m) => m.homeTeamId === p.teamId || m.awayTeamId === p.teamId,
  );
  const status = statusLabel(p);
  const quota = quotaLabel(p);
  const trend = p.price - p.initialPrice;

  return (
    <div className="detail">
      <header className="detail-hero">
        <div className="detail-photo">{p.photo && <img src={asset(p.photo)} alt="" />}</div>
        <div className="detail-id">
          <p className="detail-team">
            {team && <img src={asset(team.logo)} alt="" />}
            {team?.name}
          </p>
          <h2>{p.name}</h2>
          <p className="detail-tags">
            <span className="pill">{POSITION_LABEL[p.position]}</span>
            {quota && <span className="pill">{quota}</span>}
            {status && <span className={`pill ${p.status}`}>{status}</span>}
            {p.age && <span className="pill">{p.age} años</span>}
            {p.height && <span className="pill">{(p.height / 100).toFixed(2).replace(".", ",")} m</span>}
          </p>
        </div>
        <button className="close-btn" onClick={onClose} aria-label="Cerrar">
          <svg viewBox="0 0 20 20" aria-hidden>
            <path d="M6 6l8 8M14 6l-8 8" />
          </svg>
        </button>
      </header>

      <dl className="detail-stats">
        <div>
          <dt>Precio</dt>
          <dd>{money(p.price)}</dd>
          <small className={trend >= 0 ? "up" : "down"}>{signedMoney(trend)} esta temporada</small>
        </div>
        <div>
          <dt>Media</dt>
          <dd>{pts(p.average)}</dd>
          <small>valoración por partido</small>
        </div>
        <div>
          <dt>Previsión</dt>
          <dd>{pts(expectedPoints(p))}</dd>
          <small>puntos esta jornada</small>
        </div>
      </dl>

      <section className="detail-block">
        <h3>Últimas jornadas</h3>
        <PointsBars player={p} />
      </section>

      <section className="detail-block">
        <h3>Bróker</h3>
        <BrokerScale player={p} />
      </section>

      {opp && (
        <section className="detail-block">
          <h3>Próximo partido</h3>
          <div className="matchup">
            <span className="matchup-team">
              {team && <img src={asset(p.nextMatch!.isHome ? team.logo : opp.logo)} alt="" />}
              {p.nextMatch!.isHome ? team?.shortName : opp.shortName}
            </span>
            <span className="matchup-vs">
              {match?.start ? shortDateTime(match.start) : "vs"}
            </span>
            <span className="matchup-team">
              {team && <img src={asset(p.nextMatch!.isHome ? opp.logo : team.logo)} alt="" />}
              {p.nextMatch!.isHome ? opp.shortName : team?.shortName}
            </span>
          </div>
        </section>
      )}

      {action && (
        <div className="detail-action">
          <button className="btn-primary wide" disabled={action.disabled} onClick={action.onClick}>
            {action.label}
          </button>
          {action.hint && <p className="hint">{action.hint}</p>}
        </div>
      )}
    </div>
  );
}
