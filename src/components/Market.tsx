import { useMemo } from "react";
import { asset } from "../lib/data";
import { money, pts } from "../lib/format";
import { recentAverage, statusLabel } from "../lib/labels";
import type { Dataset, Player } from "../lib/types";
import { Spark } from "./charts";
import PlayerBrowser from "./PlayerBrowser";

interface Props {
  data: Dataset;
  taken: Set<number>;
  onOpen: (p: Player) => void;
}

function Rail({ title, note, players, data, onOpen }: { title: string; note: string; players: Player[]; data: Dataset; onOpen: (p: Player) => void }) {
  return (
    <section className="rail" aria-label={title}>
      <div className="rail-head">
        <h3>{title}</h3>
        <p>{note}</p>
      </div>
      <ol className="rail-track">
        {players.map((p) => {
          const t = data.teamsById.get(p.teamId);
          const status = statusLabel(p);
          return (
            <li key={p.id}>
              <button className="card" onClick={() => onOpen(p)}>
                <span className="card-photo">
                  {p.photo && <img src={asset(p.photo)} alt="" loading="lazy" decoding="async" />}
                  {t && <img className="card-logo" src={asset(t.logo)} alt="" loading="lazy" />}
                </span>
                <span className="card-body">
                  <span className="card-name">{p.shortName}</span>
                  <span className="card-row">
                    <span className="card-avg">{pts(p.average)}</span>
                    <Spark player={p} />
                  </span>
                  <span className="card-row muted">
                    <span>{money(p.price)}</span>
                    {status && <span className={`pill ${p.status}`}>{status}</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function Market({ data, taken, onOpen }: Props) {
  const rails = useMemo(() => {
    const fit = data.players.filter((p) => p.status === "fit");
    const hot = [...fit].sort((a, b) => recentAverage(b) - recentAverage(a)).slice(0, 12);
    const bargains = fit
      .filter((p) => p.price <= 450_000 && (p.average ?? 0) > 0)
      .sort((a, b) => (b.average ?? 0) / b.price - (a.average ?? 0) / a.price)
      .slice(0, 12);
    const out = data.players
      .filter((p) => p.status !== "fit")
      .sort((a, b) => (b.average ?? 0) - (a.average ?? 0))
      .slice(0, 12);
    return { hot, bargains, out };
  }, [data]);

  return (
    <div className="market">
      <Rail title="En racha" note="Mejor media en las últimas jornadas" players={rails.hot} data={data} onOpen={onOpen} />
      <Rail title="Gangas" note="Más puntos por euro, por debajo de 450 mil €" players={rails.bargains} data={data} onOpen={onOpen} />
      <Rail title="Bajas y dudas" note="Si tienes alguno, piensa en cambiarlo" players={rails.out} data={data} onOpen={onOpen} />
      <section className="market-all" aria-label="Todos los jugadores">
        <div className="rail-head">
          <h3>Todos los jugadores</h3>
        </div>
        <PlayerBrowser data={data} taken={taken} onSelect={onOpen} />
      </section>
    </div>
  );
}
