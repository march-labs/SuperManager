import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import Hero from "./components/Hero";
import Market from "./components/Market";
import Panel from "./components/Panel";
import PlayerBrowser from "./components/PlayerBrowser";
import PlayerDetail from "./components/PlayerDetail";
import TeamStage from "./components/TeamStage";
import { Sheet, spring, useIsMobile, useReducedMotion } from "./components/ui";
import { usingMock } from "./lib/api";
import { loadDataset } from "./lib/data";
import { shortDateTime } from "./lib/format";
import { POSITION_LABEL, POSITION_LABEL_PLURAL } from "./lib/rules";
import { SLOT_POSITIONS } from "./lib/slots";
import type { Dataset, Player } from "./lib/types";
import { useWorkspace } from "./lib/useWorkspace";

type View = "home" | "team" | "market";

export default function App() {
  const [data, setData] = useState<Dataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    loadDataset().then(setData, (e: Error) => setLoadError(e.message));
  }, []);

  if (loadError) {
    return (
      <main className="fatal">
        <h1>No se han podido cargar los jugadores</h1>
        <p>{loadError}. Recarga la página en unos minutos.</p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="fatal" aria-busy="true">
        <Logo />
        <span className="spinner" aria-hidden />
      </main>
    );
  }
  return <Shell data={data} />;
}

function Logo() {
  return (
    <span className="logo">
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="14.5" />
        <path d="M1.5 16h29M16 1.5v29M6 5.8c5.6 5.7 5.6 14.7 0 20.4M26 5.8c-5.6 5.7-5.6 14.7 0 20.4" />
      </svg>
      <span className="logo-word">
        SuperManager<b>AI</b>
      </span>
    </span>
  );
}

const TABS: { id: View; label: string; icon: string }[] = [
  { id: "home", label: "Inicio", icon: "M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" },
  { id: "team", label: "Mi equipo", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3v18M6.2 5.6c3.6 3.6 3.6 9.2 0 12.8M17.8 5.6c-3.6 3.6-3.6 9.2 0 12.8" },
  { id: "market", label: "Mercado", icon: "M4 6h16M4 12h16M4 18h10" },
];

function Shell({ data }: { data: Dataset }) {
  const ws = useWorkspace(data);
  const isMobile = useIsMobile();
  const reducedMotion = useReducedMotion();
  const [view, setView] = useState<View>("home");
  const [pickSlot, setPickSlot] = useState<number | null>(null);
  const [detail, setDetail] = useState<Player | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const teamRef = useRef<HTMLElement>(null);
  const marketRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  const go = useCallback(
    (v: View) => {
      if (isMobile) {
        setView(v);
        window.scrollTo({ top: 0 });
        return;
      }
      const el = v === "team" ? teamRef.current : v === "market" ? marketRef.current : null;
      if (el) el.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [isMobile, reducedMotion],
  );

  const startCreate = () => {
    ws.setMode("create");
    go("team");
  };
  const startImprove = () => {
    ws.setMode("improve");
    go("team");
  };

  const run = async () => {
    const ok = await ws.run();
    if (ok && isMobile) window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  };

  const onCourtSlot = ws.mode === "improve" && !ws.result ? (i: number) => setPickSlot(i) : undefined;
  const taken = new Set(ws.slots.filter((id): id is number => id != null));

  // Acción de la ficha de jugador: añadir a la plantilla.
  const detailAction = (() => {
    if (!detail) return undefined;
    if (taken.has(detail.id)) return { label: "Ya está en tu plantilla", onClick: () => {}, disabled: true };
    const free = SLOT_POSITIONS.some((pos, i) => pos === detail.position && ws.slots[i] === null);
    return {
      label: "Añadir a mi plantilla",
      disabled: !free,
      hint: free ? undefined : `Ya tienes todos los ${POSITION_LABEL_PLURAL[detail.position].toLowerCase()}. Quita uno en Mi equipo para añadirlo.`,
      onClick: () => {
        ws.setMode("improve");
        if (ws.addPlayer(detail)) {
          setToast(`${detail.shortName} añadido a tu plantilla`);
          setDetail(null);
        }
      },
    };
  })();

  const footer = (
    <footer className="footer">
      <p>
        Precios actualizados el {shortDateTime(data.meta.updatedAt)}.
        {usingMock && " Las recomendaciones son una versión de prueba mientras entrenamos el modelo."}
      </p>
      <p>Proyecto independiente, sin relación con la ACB. Fotos de Unsplash.</p>
    </footer>
  );

  const hero = <Hero data={data} reducedMotion={reducedMotion} onCreate={startCreate} onImprove={startImprove} />;
  const team = (
    <section className="team" ref={teamRef} aria-label="Mi equipo">
      <TeamStage data={data} ws={ws} reducedMotion={reducedMotion} compact={isMobile} onSlot={onCourtSlot} />
      <Panel data={data} ws={ws} onPickSlot={setPickSlot} onRun={run} />
    </section>
  );
  const market = (
    <section className="market-section" ref={marketRef} aria-labelledby="market-title">
      <div className="market-banner">
        <img src={`${import.meta.env.BASE_URL}photos/crowd-${isMobile ? 800 : 1600}.webp`} alt="" loading="lazy" decoding="async" />
        <div>
          <h2 id="market-title">Mercado</h2>
          <p>Los {data.players.length} jugadores de la Liga Endesa, con precio, media y forma.</p>
        </div>
      </div>
      <Market data={data} taken={taken} onOpen={setDetail} />
    </section>
  );

  return (
    <div className={`app${isMobile ? " is-mobile" : ""}`}>
      <header className="topbar">
        <button className="logo-btn" onClick={() => go("home")} aria-label="Inicio">
          <Logo />
        </button>
        {!isMobile && (
          <nav className="topnav" aria-label="Secciones">
            <button onClick={() => go("team")}>Mi equipo</button>
            <button onClick={() => go("market")}>Mercado</button>
            <button className="btn-primary small" onClick={startImprove}>
              Recomendar cambios
            </button>
          </nav>
        )}
        {isMobile && data.meta.currentJourney && <span className="topbar-journey">{data.meta.currentJourney.name}</span>}
      </header>

      {isMobile ? (
        <main className="views">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={view}
              className="view"
              initial={reducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
            >
              {view === "home" && (
                <>
                  {hero}
                  <div className="home-cards">
                    <button className="mode-card" onClick={startImprove}>
                      <img src={`${import.meta.env.BASE_URL}photos/game-640.webp`} alt="" loading="lazy" />
                      <span>
                        <b>Mejorar mi equipo</b>
                        Hasta {ws.rules.changesPerJourney} cambios recomendados
                      </span>
                    </button>
                    <button className="mode-card" onClick={startCreate}>
                      <img src={`${import.meta.env.BASE_URL}photos/ball-640.webp`} alt="" loading="lazy" />
                      <span>
                        <b>Crear equipo</b>
                        10 jugadores con tu presupuesto
                      </span>
                    </button>
                  </div>
                  <Market data={data} taken={taken} onOpen={setDetail} />
                </>
              )}
              {view === "team" && team}
              {view === "market" && market}
              {footer}
            </motion.div>
          </AnimatePresence>
        </main>
      ) : (
        <main>
          {hero}
          <div className="page">
            <div className="section-head">
              <h2>Mi equipo</h2>
              <p>Monta tu plantilla sobre la pista y pide los cambios. Las fichas naranjas son los fichajes recomendados.</p>
            </div>
            {team}
            {market}
          </div>
          {footer}
        </main>
      )}

      {isMobile && (
        <nav className="tabbar" aria-label="Secciones">
          {TABS.map((t) => (
            <button key={t.id} className={view === t.id ? "on" : ""} aria-current={view === t.id ? "page" : undefined} onClick={() => go(t.id)}>
              {view === t.id && <motion.span layoutId="tab-pill" className="tab-pill" transition={spring} />}
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d={t.icon} />
              </svg>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}

      <Sheet open={pickSlot !== null} onClose={() => setPickSlot(null)} label="Elegir jugador" tall>
        {pickSlot !== null && (
          <>
            <div className="sheet-title-row">
              <h2>Elige un {POSITION_LABEL[SLOT_POSITIONS[pickSlot]].toLowerCase()}</h2>
              <button className="btn-plain" onClick={() => setPickSlot(null)}>
                Cerrar
              </button>
            </div>
            <PlayerBrowser
              data={data}
              lockedPosition={SLOT_POSITIONS[pickSlot]}
              taken={taken}
              autoFocus={!isMobile}
              onSelect={(p) => {
                ws.setSlot(pickSlot, p.id);
                setPickSlot(null);
              }}
            />
          </>
        )}
      </Sheet>

      <Sheet open={detail !== null} onClose={() => setDetail(null)} label={detail?.name ?? "Jugador"} tall>
        {detail && <PlayerDetail data={data} player={detail} action={detailAction} onClose={() => setDetail(null)} />}
      </Sheet>

      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10 }}
            transition={spring}
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
