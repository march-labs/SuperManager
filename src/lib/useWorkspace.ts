import { useCallback, useEffect, useMemo, useState } from "react";
import { requestRecommendation } from "./api";
import type { RecommendMode, RecommendResponse } from "./contract";
import { euros, parseMoney } from "./format";
import { checkSquad, expectedPoints } from "./rules";
import { applySwaps, emptySlots, SLOT_POSITIONS, slotsFromIds, type Slots } from "./slots";
import type { Dataset, Player } from "./types";

const STORAGE_KEY = "supermanagerai:v1";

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

export interface CourtSlot {
  player: Player | null;
  /** Fichaje recomendado (se resalta en naranja). */
  highlight?: boolean;
  /** Jugador que sale por este fichaje. */
  ghost?: Player | null;
  /** Puntos previstos que gana el cambio. */
  delta?: number;
  /** Orden del cambio (para escalonar la animación). */
  order?: number;
}

/** Estado de la plantilla del usuario y acciones del recomendador. */
export function useWorkspace(data: Dataset) {
  const rules = data.meta.rules;
  const saved = useMemo(loadSaved, []);

  const [mode, setModeState] = useState<RecommendMode>(saved.mode ?? "create");
  const [slots, setSlots] = useState<Slots>(() => {
    const s = saved.slots;
    return Array.isArray(s) && s.length === SLOT_POSITIONS.length
      ? s.map((id, i) => (id != null && data.playersById.get(id)?.position === SLOT_POSITIONS[i] ? id : null))
      : emptySlots();
  });
  const [cash, setCashValue] = useState<number>(saved.cash ?? 0);
  const [cashText, setCashText] = useState(() => euros(saved.cash ?? 0));
  const [budgetText, setBudgetText] = useState(() => euros(rules.budget));
  const [maxChanges, setMaxChanges] = useState(rules.changesPerJourney);
  const [locked, setLocked] = useState<Set<number>>(() => new Set(saved.locked ?? []));
  const [result, setResult] = useState<RecommendResponse | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, slots, cash, locked: [...locked] } satisfies Saved));
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
  }, [mode, slots, cash, locked]);

  const squadPlayers = useMemo(
    () => slots.map((id) => (id != null ? data.playersById.get(id) : undefined)).filter((p): p is Player => !!p),
    [slots, data],
  );
  const check = useMemo(() => checkSquad(squadPlayers, rules), [squadPlayers, rules]);
  const complete = squadPlayers.length === rules.squadSize;
  const budgetValue = parseMoney(budgetText);

  const court: CourtSlot[] = useMemo(() => {
    if (result) {
      const ids =
        result.mode === "create"
          ? slotsFromIds(result.squad, (id) => data.playersById.get(id)?.position)
          : applySwaps(slots, result.changes);
      const byIn = new Map(result.changes.map((c, i) => [c.in, { c, i }]));
      return ids.map((id) => {
        const hit = id != null && result.mode === "improve" ? byIn.get(id) : undefined;
        return {
          player: id != null ? data.playersById.get(id) ?? null : null,
          highlight: !!hit,
          ghost: hit && hit.c.out != null ? data.playersById.get(hit.c.out) ?? null : null,
          delta: hit?.c.deltaPoints,
          order: hit?.i,
        };
      });
    }
    if (mode === "create") return SLOT_POSITIONS.map(() => ({ player: null }));
    return slots.map((id) => ({ player: id != null ? data.playersById.get(id) ?? null : null }));
  }, [result, slots, mode, data]);

  const courtPlayers = court.map((c) => c.player).filter((p): p is Player => !!p);
  const courtCheck = checkSquad(courtPlayers, rules);
  const courtCash = result ? result.cashAfter : mode === "improve" ? cash : budgetValue ?? rules.budget;
  const courtPoints = courtPlayers.reduce((s, p) => s + expectedPoints(p), 0);

  const setMode = useCallback((m: RecommendMode) => {
    setModeState(m);
    setResult(null);
    setError(null);
  }, []);

  const setCashInput = useCallback((text: string) => {
    setCashText(text);
    const v = parseMoney(text);
    if (v != null) setCashValue(v);
  }, []);

  const setSlot = useCallback((index: number, id: number | null) => {
    setSlots((s) => s.map((x, j) => (j === index ? id : x)));
  }, []);

  /** Añade un jugador en el primer hueco libre de su posición. Devuelve false si no cabe. */
  const addPlayer = useCallback(
    (p: Player): boolean => {
      if (slots.includes(p.id)) return false;
      const idx = SLOT_POSITIONS.findIndex((pos, i) => pos === p.position && slots[i] === null);
      if (idx < 0) return false;
      setSlot(idx, p.id);
      return true;
    },
    [slots, setSlot],
  );

  const toggleLock = useCallback((id: number) => {
    setLocked((l) => {
      const n = new Set(l);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const run = useCallback(async (override?: RecommendMode): Promise<boolean> => {
    const m = override ?? mode;
    setModeState(m);
    setError(null);
    setPending(true);
    try {
      const res = await requestRecommendation(
        {
          mode: m,
          journey: data.meta.currentJourney?.number ?? null,
          cash: m === "create" ? budgetValue ?? rules.budget : cash,
          squad: m === "improve" ? squadPlayers.map((p) => p.id) : [],
          maxChanges,
          locked: [...locked],
          banned: [],
        },
        data,
      );
      setResult(res);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo calcular la recomendación.");
      return false;
    } finally {
      setPending(false);
    }
  }, [mode, data, budgetValue, rules.budget, cash, squadPlayers, maxChanges, locked]);

  const apply = useCallback(() => {
    if (!result) return;
    if (result.mode === "create") {
      setSlots(slotsFromIds(result.squad, (id) => data.playersById.get(id)?.position));
      setLocked(new Set());
      setModeState("improve");
    } else {
      setSlots(applySwaps(slots, result.changes));
    }
    setCashValue(result.cashAfter);
    setCashText(euros(result.cashAfter));
    setResult(null);
  }, [result, slots, data]);

  const hasTeam = squadPlayers.length > 0;
  const clearTeam = useCallback(() => {
    setSlots(emptySlots());
    setLocked(new Set());
    setResult(null);
  }, []);

  return {
    rules,
    hasTeam,
    clearTeam,
    mode,
    setMode,
    slots,
    setSlot,
    addPlayer,
    squadPlayers,
    check,
    complete,
    cash,
    cashText,
    setCashInput,
    commitCash: () => setCashText(euros(cash)),
    budgetText,
    setBudgetText,
    budgetValue,
    commitBudget: () => budgetValue != null && setBudgetText(euros(budgetValue)),
    maxChanges,
    setMaxChanges,
    locked,
    toggleLock,
    result,
    discard: () => {
      setResult(null);
      setModeState("improve");
    },
    pending,
    error,
    run,
    apply,
    court,
    courtPlayers,
    courtCheck,
    courtCash,
    courtPoints,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
