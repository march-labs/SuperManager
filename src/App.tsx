import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { LogoMark } from "./components/Logo";
import PlayerBrowser from "./components/PlayerBrowser";
import PlayerDetail from "./components/PlayerDetail";
import SiteHeader from "./components/SiteHeader";
import { Sheet, spring, useIsMobile, useReducedMotion } from "./components/ui";
import { usingMock } from "./lib/api";
import { loadDataset } from "./lib/data";
import { shortDateTime } from "./lib/format";
import { POSITION_LABEL, POSITION_LABEL_PLURAL } from "./lib/rules";
import { useRoute } from "./lib/router";
import { SLOT_POSITIONS } from "./lib/slots";
import type { Dataset, Player } from "./lib/types";
import { useWorkspace } from "./lib/useWorkspace";
import CourtPage from "./pages/CourtPage";
import StatsPage from "./pages/StatsPage";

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
        <span className="loading-mark">
          <LogoMark size={44} />
        </span>
      </main>
    );
  }
  return <Site data={data} />;
}

function Site({ data }: { data: Dataset }) {
  const ws = useWorkspace(data);
  const isMobile = useIsMobile();
  const reduced = useReducedMotion();
  const { route, navigate } = useRoute();
  const [pickSlot, setPickSlot] = useState<number | null>(null);
  const [detail, setDetail] = useState<Player | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const closePick = useCallback(() => setPickSlot(null), []);
  const closeDetail = useCallback(() => setDetail(null), []);
  const taken = new Set(ws.slots.filter((id): id is number => id != null));

  const detailAction = (() => {
    if (!detail) return undefined;
    if (taken.has(detail.id)) return { label: "Ya está en tu equipo", onClick: () => {}, disabled: true };
    const free = SLOT_POSITIONS.some((pos, i) => pos === detail.position && ws.slots[i] === null);
    return {
      label: "Añadir a mi equipo",
      disabled: !free,
      hint: free ? undefined : `Ya tienes todos los ${POSITION_LABEL_PLURAL[detail.position].toLowerCase()}. Quita uno en Mi cancha para añadirlo.`,
      onClick: () => {
        if (ws.result) ws.discard();
        if (ws.addPlayer(detail)) {
          setToast(`${detail.shortName} añadido a tu equipo`);
          setDetail(null);
        }
      },
    };
  })();

  return (
    <div className="site">
      <SiteHeader data={data} route={route} navigate={navigate} />
      <main className="main">
        {route === "cancha" ? (
          <CourtPage data={data} ws={ws} isMobile={isMobile} reduced={reduced} onPickSlot={setPickSlot} />
        ) : (
          <StatsPage data={data} isMobile={isMobile} reduced={reduced} onOpen={setDetail} />
        )}
      </main>
      <footer className="footer">
        <p>
          Precios actualizados el {shortDateTime(data.meta.updatedAt)}.
          {usingMock && " Las recomendaciones son una versión de prueba mientras entrenamos el modelo."}
        </p>
        <p>Proyecto independiente, sin relación con la ACB.</p>
      </footer>

      <Sheet open={pickSlot !== null} onClose={closePick} label="Elegir jugador" tall>
        {pickSlot !== null && (
          <>
            <div className="sheet-title-row">
              <h2>Elige un {POSITION_LABEL[SLOT_POSITIONS[pickSlot]].toLowerCase()}</h2>
              <button className="btn-text" onClick={closePick}>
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

      <Sheet open={detail !== null} onClose={closeDetail} label={detail?.name ?? "Jugador"} tall>
        {detail && <PlayerDetail data={data} player={detail} action={detailAction} onClose={closeDetail} />}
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
