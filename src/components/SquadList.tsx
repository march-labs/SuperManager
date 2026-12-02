import { asset } from "../lib/data";
import { money } from "../lib/format";
import { POSITION_LABEL, POSITION_LABEL_PLURAL, POSITION_ORDER } from "../lib/rules";
import { SLOT_POSITIONS, type Slots } from "../lib/slots";
import type { Dataset } from "../lib/types";
import { statusLabel } from "./PlayerLibrary";

interface Props {
  data: Dataset;
  slots: Slots;
  locked: Set<number>;
  onAdd: (slotIndex: number) => void;
  onRemove: (slotIndex: number) => void;
  onToggleLock: (playerId: number) => void;
}

export default function SquadList({ data, slots, locked, onAdd, onRemove, onToggleLock }: Props) {
  return (
    <div className="squad-list">
      {POSITION_ORDER.map((pos) => (
        <section key={pos} className="squad-group" aria-label={POSITION_LABEL_PLURAL[pos]}>
          <h3>{POSITION_LABEL_PLURAL[pos]}</h3>
          <ul>
            {slots.map((id, i) => {
              if (SLOT_POSITIONS[i] !== pos) return null;
              const p = id != null ? data.playersById.get(id) : undefined;
              if (!p) {
                return (
                  <li key={i}>
                    <button className="slot-add" onClick={() => onAdd(i)}>
                      <span className="avatar empty" aria-hidden>
                        +
                      </span>
                      Añadir {POSITION_LABEL[pos].toLowerCase()}
                    </button>
                  </li>
                );
              }
              const isLocked = locked.has(p.id);
              const status = statusLabel(p);
              return (
                <li key={i} className="squad-row">
                  <button className="squad-player" onClick={() => onAdd(i)} title="Cambiar jugador">
                    <span className="avatar">{p.photo && <img src={asset(p.photo)} alt="" />}</span>
                    <span className="sp-main">
                      <span className="sp-name">{p.shortName}</span>
                      <span className="sp-sub">
                        {data.teamsById.get(p.teamId)?.shortName}
                        {status && <span className={`pill ${p.status}`}>{status}</span>}
                      </span>
                    </span>
                    <span className="sp-price">{money(p.price)}</span>
                  </button>
                  <button
                    className={`icon-btn${isLocked ? " on" : ""}`}
                    aria-pressed={isLocked}
                    aria-label={isLocked ? `Permitir vender a ${p.shortName}` : `No vender a ${p.shortName}`}
                    title={isLocked ? "No se venderá" : "No vender"}
                    onClick={() => onToggleLock(p.id)}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden>
                      <rect x="4.5" y="9" width="11" height="8" rx="2" />
                      <path d={isLocked ? "M7 9V6.5a3 3 0 0 1 6 0V9" : "M7 9V6.5a3 3 0 0 1 5.6-1.5"} />
                    </svg>
                  </button>
                  <button className="icon-btn" aria-label={`Quitar a ${p.shortName}`} title="Quitar" onClick={() => onRemove(i)}>
                    <svg viewBox="0 0 20 20" aria-hidden>
                      <path d="M6 6l8 8M14 6l-8 8" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
