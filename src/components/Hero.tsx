import { motion } from "motion/react";
import { lazy, Suspense, useRef } from "react";
import { shortDate, shortDateTime } from "../lib/format";
import type { Dataset } from "../lib/types";
import { spring, useInView, usePageVisible } from "./ui";

const HeroBall = lazy(() => import("./three/HeroBall"));

interface Props {
  data: Dataset;
  reducedMotion: boolean;
  onCreate: () => void;
  onImprove: () => void;
}

export default function Hero({ data, reducedMotion, onCreate, onImprove }: Props) {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref);
  const visible = usePageVisible();
  const j = data.meta.currentJourney;
  const first = j?.matches[0]?.start;
  const last = j?.matches.at(-1)?.start;
  const enter = (i: number) =>
    reducedMotion
      ? {}
      : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { ...spring, delay: 0.08 * i } };

  return (
    <section className="hero" ref={ref} aria-labelledby="hero-title">
      <picture className="hero-photo" aria-hidden>
        <source media="(max-width: 880px)" srcSet={`${import.meta.env.BASE_URL}photos/hero-1200.webp`} />
        <img src={`${import.meta.env.BASE_URL}photos/hero-2400.webp`} alt="" fetchPriority="high" />
      </picture>
      <div className="hero-shade" aria-hidden />
      <div className="hero-ball" aria-hidden>
        <Suspense fallback={null}>
          <HeroBall active={inView && visible} reducedMotion={reducedMotion} />
        </Suspense>
      </div>
      <div className="hero-content">
        {j && (
          <motion.p className="hero-journey" {...enter(0)}>
            <span className="live-dot" aria-hidden />
            {j.name}
            {first && last ? `, del ${shortDate(first)} al ${shortDate(last)}` : ""}
          </motion.p>
        )}
        <motion.h1 id="hero-title" {...enter(1)}>
          Los cambios que más puntúan, cada jornada.
        </motion.h1>
        <motion.p className="hero-lede" {...enter(2)}>
          Dinos qué jugadores tienes y cuánto dinero te queda. Calculamos los fichajes que más puntos te dan
          respetando presupuesto, posiciones y cupos.
        </motion.p>
        <motion.div className="hero-actions" {...enter(3)}>
          <button className="btn-primary" onClick={onImprove}>
            Mejorar mi equipo
          </button>
          <button className="btn-glass" onClick={onCreate}>
            Crear equipo desde cero
          </button>
        </motion.div>
        <motion.dl className="hero-facts" {...enter(4)}>
          <div>
            <dt>Jugadores en el mercado</dt>
            <dd>{data.players.length}</dd>
          </div>
          <div>
            <dt>Lesionados</dt>
            <dd>{data.players.filter((p) => p.status === "injured").length}</dd>
          </div>
          <div>
            <dt>Precios del</dt>
            <dd>{shortDateTime(data.meta.updatedAt)}</dd>
          </div>
        </motion.dl>
      </div>
    </section>
  );
}
