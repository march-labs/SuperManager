import { useEffect, useRef, useState } from "react";
import { pts } from "../lib/format";
import type { Player } from "../lib/types";

/** Ancho real del contenedor, para que el texto del SVG no se escale. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Barras de puntos por jornada (una serie: sin leyenda, tooltip por barra). */
export function PointsBars({ player, height = 140 }: { player: Player; height?: number }) {
  const data = player.lastPoints;
  const [hover, setHover] = useState<number | null>(null);
  const [ref, w] = useWidth<HTMLElement>();
  if (data.length === 0) return <p className="chart-empty">Sin partidos jugados todavía.</p>;

  const padTop = 18;
  const padBottom = 22;
  const max = Math.max(10, ...data.map((d) => d.points), player.average ?? 0) * 1.1;
  const min = Math.min(0, ...data.map((d) => d.points));
  const span = max - min;
  const y = (v: number) => padTop + ((max - v) / span) * (height - padTop - padBottom);
  const slot = w / data.length;
  const barW = Math.min(44, slot * 0.56);
  const avgY = player.average != null ? y(player.average) : null;

  return (
    <figure className="chart" ref={ref}>
      <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={`Puntos de ${player.shortName} por jornada`}>
        <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="chart-baseline" />
        {avgY != null && (
          <g>
            <line x1="0" x2={w} y1={avgY} y2={avgY} className="chart-ref" />
            <text x={w} y={avgY - 5} textAnchor="end" className="chart-ref-label">
              Media {pts(player.average)}
            </text>
          </g>
        )}
        {data.map((d, i) => {
          const cx = slot * i + slot / 2;
          const top = y(Math.max(0, d.points));
          const bottom = y(Math.min(0, d.points));
          const r = Math.min(4, (bottom - top) / 2);
          const isHover = hover === i;
          return (
            <g key={d.journey} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              {/* zona de acierto más ancha que la barra */}
              <rect x={cx - slot / 2} y={0} width={slot} height={height} fill="transparent" />
              <path
                className={`chart-bar${d.points < 0 ? " neg" : ""}${isHover ? " hover" : ""}`}
                d={
                  d.points >= 0
                    ? `M${cx - barW / 2},${bottom} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${cx + barW / 2 - r} Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${bottom} Z`
                    : `M${cx - barW / 2},${top} V${bottom - r} Q${cx - barW / 2},${bottom} ${cx - barW / 2 + r},${bottom} H${cx + barW / 2 - r} Q${cx + barW / 2},${bottom} ${cx + barW / 2},${bottom - r} V${top} Z`
                }
              />
              <text x={cx} y={height - 6} textAnchor="middle" className="chart-axis">
                J{d.journey}
              </text>
              {isHover && (
                <text x={cx} y={top - 6} textAnchor="middle" className="chart-value">
                  {pts(d.points)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="sr-only">
        {data.map((d) => `Jornada ${d.journey}: ${pts(d.points)} puntos`).join(". ")}
      </figcaption>
    </figure>
  );
}

/** Mini barras para tarjetas (sin ejes; el valor exacto en el title). */
export function Spark({ player }: { player: Player }) {
  const data = player.lastPoints;
  if (data.length === 0) return null;
  const w = 54, h = 22;
  const max = Math.max(10, ...data.map((d) => d.points));
  const slot = w / data.length;
  const bw = Math.min(10, slot * 0.6);
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {data.map((d, i) => {
        const bh = Math.max(2, (Math.max(0, d.points) / max) * h);
        return (
          <rect key={d.journey} x={slot * i + (slot - bw) / 2} y={h - bh} width={bw} height={bh} rx={2}>
            <title>{`J${d.journey}: ${pts(d.points)}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/**
 * Bróker: valoración que necesita en el próximo partido para bajar un 15 %, mantener o subir
 * un 15 % de precio, comparada con su media.
 */
export function BrokerScale({ player }: { player: Player }) {
  const { keep, up15, down15 } = player.broker;
  if (keep == null || up15 == null || down15 == null) return null;
  const avg = player.average ?? 0;
  const lo = Math.min(down15, avg) - 3;
  const hi = Math.max(up15, avg) + 3;
  const pct = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const verdict =
    avg >= up15
      ? "Con un partido de su media subiría más de un 15 %."
      : avg >= keep
        ? `Con un partido de su media mantiene o sube algo. Para subir un 15 % necesita ${pts(up15)}.`
        : `Con un partido de su media bajaría de precio. Necesita ${pts(keep)} para mantenerlo.`;

  return (
    <div className="broker">
      <div
        className="broker-track"
        role="img"
        aria-label={`Baja un 15 % con ${pts(down15)}, mantiene con ${pts(keep)}, sube un 15 % con ${pts(up15)}. Su media es ${pts(avg)}.`}
      >
        <span className="broker-zone down" style={{ left: 0, width: pct(keep) }} />
        <span className="broker-zone up" style={{ left: pct(keep), right: 0 }} />
        <span className="broker-tick" style={{ left: pct(down15) }} />
        <span className="broker-tick" style={{ left: pct(keep) }} />
        <span className="broker-tick" style={{ left: pct(up15) }} />
        <span className="broker-marker" style={{ left: pct(avg) }} title={`Media ${pts(avg)}`} />
      </div>
      <dl className="broker-legend">
        <div>
          <dt>Baja un 15 %</dt>
          <dd>{pts(down15)}</dd>
        </div>
        <div>
          <dt>Mantiene</dt>
          <dd>{pts(keep)}</dd>
        </div>
        <div>
          <dt>Sube un 15 %</dt>
          <dd>{pts(up15)}</dd>
        </div>
        <div>
          <dt>
            <span className="broker-dot" aria-hidden /> Su media
          </dt>
          <dd>{pts(avg)}</dd>
        </div>
      </dl>
      <p className="broker-verdict">{verdict}</p>
    </div>
  );
}
