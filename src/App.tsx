import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import PlayerLibrary from "./components/PlayerLibrary";
import Results from "./components/Results";
import SquadList from "./components/SquadList";
import { requestRecommendation, usingMock } from "./lib/api";
import type { RecommendMode, RecommendResponse } from "./lib/contract";
import { loadDataset } from "./lib/data";
import { euros, money, parseMoney, pts, shortDate, shortDateTime } from "./lib/format";
import { checkSquad, expectedPoints } from "./lib/rules";
import { applySwaps, emptySlots, SLOT_POSITIONS, slotsFromIds, type Slots } from "./lib/slots";
import type { Dataset, Player } from "./lib/types";

const Court3D = lazy(() => import("./components/Court3D"));

const STORAGE_KEY = "banquillo:v1";

interface Saved {
  mode: RecommendMode;
  slots: Slots;
  cash: number;
  locked: number[];
}

function loadSaved(): Partial<Saved> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

class CourtBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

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
        <p>Cargando jugadores…</p>
      </main>
    );
  }
  return <Workspace data={data} />;
}

function Workspace({ data }: { data: Dataset }) {
  const rules = data.meta.rules;
  const saved = useMemo(loadSaved, []);
  const reducedMotion = usePrefersReducedMotion();

  const [mode, setMode] = useState<RecommendMode>(saved.mode ?? "create");
  const [slots, setSlots] = useState<Slots>(() => {
    const s = saved.slots;
    return Array.isArray(s) && s.length === SLOT_POSITIONS.length
      ? s.map((id, i) => (id != null && data.playersById.get(id)?.position === SLOT_POSITIONS[i] ? id : null))
      : emptySlots();
  });
  const [cash, setCash] = useState<number>(saved.cash ?? 0);
  const [cashText, setCashText] = useState(() => euros(saved.cash ?? 0));
  const [budgetText, setBudgetText] = useState(() => euros(rules.budget));
  const [maxChanges, setMaxChanges] = useState(rules.changesPerJourney);
  const [locked, setLocked] = useState<Set<number>>(() => new Set(saved.locked ?? []));
  const [librarySlot, setLibrarySlot] = useState<number | null>(null);
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, slots, cash, locked: [...locked] } satisfies Saved));
    } catch {
      /* almacenamiento no disponible: no pasa nada */
    }
  }, [mode, slots, cash, locked]);

  const squadPlayers = useMemo(
    () => slots.map((id) => (id != null ? data.playersById.get(id) : undefined)).filter((p): p is Player => !!p),
    [slots, data],
  );
  const check = useMemo(() => checkSquad(squadPlayers, rules), [squadPlayers, rules]);
  const complete = squadPlayers.length === rules.squadSize;
  const budgetValue = parseMoney(budgetText);

  // Lo que se ve en la pista: la recomendación (si hay) o la plantilla actual.
  const court = useMemo(() => {
    if (result) {
      const ids = result.mode === "create" ? slotsFromIds(result.squad, (id) => data.playersById.get(id)?.position) : applySwaps(slots, result.changes);
      const fresh = new Set(result.changes.map((c) => c.in));
      return ids.map((id) => ({ player: id != null ? data.playersById.get(id) ?? null : null, highlight: id != null && fresh.has(id) && result.mode === "improve" }));
    }
    if (mode === "create") return SLOT_POSITIONS.map(() => ({ player: null }));
    return slots.map((id) => ({ player: id != null ? data.playersById.get(id) ?? null : null }));
  }, [result, slots, mode, data]);

  const courtPlayers = court.map((c) => c.player).filter((p): p is Player => !!p);
  const courtCheck = checkSquad(courtPlayers, rules);
  const courtCash = result ? result.cashAfter : mode === "improve" ? cash : budgetValue ?? rules.budget;
  const courtPoints = courtPlayers.reduce((s, p) => s + expectedPoints(p), 0);

  const teamShort = useCallback((id: number) => data.teamsById.get(id)?.shortName ?? "", [data]);

  const switchMode = (m: RecommendMode) => {
    setMode(m);
    setResult(null);
    setError(null);
  };

  const run = async () => {
    setError(null);
    setPending(true);
    try {
      const res = await requestRecommendation(
        {
          mode,
          journey: data.meta.currentJourney?.number ?? null,
          cash: mode === "create" ? budgetValue ?? rules.budget : cash,
          squad: mode === "improve" ? squadPlayers.map((p) => p.id) : [],
          maxChanges,
          locked: [...locked],
          banned: [],
        },
        data,
      );
      setResult(res);
      // En móvil la pista queda por encima del panel: la mostramos.
      if (window.matchMedia("(max-width: 880px)").matches) {
        window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo calcular la recomendación.");
    } finally {
      setPending(false);
    }
  };

  const apply = () => {
    if (!result) return;
    if (result.mode === "create") {
      setSlots(slotsFromIds(result.squad, (id) => data.playersById.get(id)?.position));
      setLocked(new Set());
      setMode("improve");
    } else {
      setSlots(applySwaps(slots, result.changes));
    }
    setCash(result.cashAfter);
    setCashText(euros(result.cashAfter));
    setResult(null);
  };

  const onCourtSlot = mode === "improve" && !result ? (i: number) => setLibrarySlot(i) : undefined;

  const journey = data.meta.currentJourney;
  const firstMatch = journey?.matches[0]?.start;
  const lastMatch = journey?.matches.at(-1)?.start;

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
            <circle cx="16" cy="16" r="14" />
            <path d="M2 16h28M16 2v28M6.1 6.1c5.5 5.5 5.5 14.3 0 19.8M25.9 6.1c-5.5 5.5-5.5 14.3 0 19.8" />
          </svg>
          <span>Banquillo</span>
        </div>
        {journey && (
          <p className="journey">
            <strong>{journey.name}</strong>
            <span>
              {firstMatch && lastMatch ? `Partidos del ${shortDate(firstMatch)} al ${shortDate(lastMatch)}` : null}
            </span>
          </p>
        )}
      </header>

      <main className="layout">
        <section className="stage" aria-label="Tu plantilla sobre la pista">
          <div className="stage-court">
            <CourtBoundary fallback={<CourtFallback court={court} onSlot={onCourtSlot} />}>
              <Suspense fallback={<div className="court-loading" />}>
                <Court3D slots={court} teamShort={teamShort} onSlotClick={onCourtSlot} reducedMotion={reducedMotion} />
              </Suspense>
            </CourtBoundary>
            {pending && <div className="stage-pending">Calculando la mejor combinación…</div>}
          </div>
          <dl className="stats">
            <div>
              <dt>Valor plantilla</dt>
              <dd>{money(courtCheck.cost)}</dd>
            </div>
            <div>
              <dt>{result ? "Caja después" : mode === "create" ? "Presupuesto" : "Caja"}</dt>
              <dd className={courtCash < 0 ? "down" : undefined}>{money(courtCash)}</dd>
            </div>
            <div>
              <dt>Nacionales</dt>
              <dd className={courtPlayers.length === rules.squadSize && courtCheck.national < rules.minNational ? "down" : undefined}>
                {courtCheck.national} <small>mín. {rules.minNational}</small>
              </dd>
            </div>
            <div>
              <dt>Extracomunitarios</dt>
              <dd className={courtCheck.extraCommunity > rules.maxExtraCommunity ? "down" : undefined}>
                {courtCheck.extraCommunity} <small>máx. {rules.maxExtraCommunity}</small>
              </dd>
            </div>
            <div>
              <dt>Puntos esperados</dt>
              <dd>{pts(courtPoints)}</dd>
            </div>
          </dl>
        </section>

        <aside className="panel">
          <div className="segmented" role="tablist" aria-label="Modo">
            <button role="tab" aria-selected={mode === "create"} className={mode === "create" ? "on" : ""} onClick={() => switchMode("create")}>
              Crear equipo
            </button>
            <button role="tab" aria-selected={mode === "improve"} className={mode === "improve" ? "on" : ""} onClick={() => switchMode("improve")}>
              Mejorar mi equipo
            </button>
          </div>

          {result ? (
            <Results data={data} result={result} onApply={apply} onDiscard={() => setResult(null)} />
          ) : mode === "create" ? (
            <section className="form">
              <h1>Empieza tu equipo desde cero</h1>
              <p className="lede">
                Te proponemos 10 jugadores (2 bases, 4 aleros y 4 pívots) que respetan los cupos y sacan el máximo
                de tu presupuesto.
              </p>
              <label className="field">
                <span>Presupuesto</span>
                <input
                  inputMode="numeric"
                  value={budgetText}
                  onChange={(e) => setBudgetText(e.target.value)}
                  onBlur={() => budgetValue != null && setBudgetText(euros(budgetValue))}
                  aria-invalid={budgetValue == null}
                />
              </label>
              {budgetValue == null && <p className="hint error">Escribe una cantidad, por ejemplo 5.000.000.</p>}
              <button className="btn-primary wide" disabled={pending || budgetValue == null} onClick={run}>
                {pending ? "Calculando…" : "Generar plantilla"}
              </button>
            </section>
          ) : (
            <section className="form">
              <h1>Tu plantilla</h1>
              <p className="lede">Añade tus 10 jugadores y tu dinero en caja. Toca una ficha en la pista o en la lista para cambiarla.</p>
              <SquadList
                data={data}
                slots={slots}
                locked={locked}
                onAdd={(i) => setLibrarySlot(i)}
                onRemove={(i) => setSlots((s) => s.map((id, j) => (j === i ? null : id)))}
                onToggleLock={(id) =>
                  setLocked((l) => {
                    const n = new Set(l);
                    if (n.has(id)) n.delete(id);
                    else n.add(id);
                    return n;
                  })
                }
              />
              <div className="row-fields">
                <label className="field">
                  <span>Dinero en caja</span>
                  <input
                    inputMode="numeric"
                    value={cashText}
                    onChange={(e) => {
                      setCashText(e.target.value);
                      const v = parseMoney(e.target.value);
                      if (v != null) setCash(v);
                    }}
                    onBlur={() => setCashText(euros(cash))}
                  />
                </label>
                <div className="field">
                  <span id="changes-label">Cambios</span>
                  <div className="stepper" role="group" aria-labelledby="changes-label">
                    <button aria-label="Menos cambios" disabled={maxChanges <= 1} onClick={() => setMaxChanges((n) => n - 1)}>
                      −
                    </button>
                    <output aria-live="polite">{maxChanges}</output>
                    <button
                      aria-label="Más cambios"
                      disabled={maxChanges >= rules.changesPerJourney}
                      onClick={() => setMaxChanges((n) => n + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              {complete && check.problems.length > 0 && (
                <ul className="hint error">
                  {check.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {!complete && (
                <p className="hint">
                  {rules.squadSize - squadPlayers.length === 1
                    ? "Falta 1 jugador para completar la plantilla."
                    : `Faltan ${rules.squadSize - squadPlayers.length} jugadores para completar la plantilla.`}
                </p>
              )}
              <button className="btn-primary wide" disabled={pending || !complete} onClick={run}>
                {pending ? "Calculando…" : "Recomendar cambios"}
              </button>
            </section>
          )}
          {error && (
            <p className="hint error" role="alert">
              {error}
            </p>
          )}
        </aside>
      </main>

      <footer className="footer">
        <p>
          Precios actualizados el {shortDateTime(data.meta.updatedAt)}.
          {usingMock && " Las recomendaciones son una versión de prueba mientras entrenamos el modelo."}
        </p>
        <p>Proyecto independiente, sin relación con la ACB ni con el SuperManager oficial.</p>
      </footer>

      {librarySlot !== null && (
        <PlayerLibrary
          data={data}
          position={SLOT_POSITIONS[librarySlot]}
          taken={new Set(slots.filter((id): id is number => id != null))}
          onClose={() => setLibrarySlot(null)}
          onPick={(p) => {
            setSlots((s) => s.map((id, j) => (j === librarySlot ? p.id : id)));
            setLibrarySlot(null);
          }}
        />
      )}
    </>
  );
}

/** Sin WebGL: la misma plantilla en una rejilla plana. */
function CourtFallback({ court, onSlot }: { court: { player: Player | null }[]; onSlot?: (i: number) => void }) {
  return (
    <div className="court-fallback">
      {court.map((c, i) => (
        <button key={i} disabled={!onSlot} onClick={() => onSlot?.(i)}>
          {c.player ? c.player.shortName : "Vacío"}
        </button>
      ))}
    </div>
  );
}
