// Recomendador local que imita al futuro modelo de la FastAPI.
// No es aleatorio: optimiza puntos esperados respetando presupuesto, posiciones y cupos.

import type { Change, RecommendRequest, RecommendResponse } from "./contract";
import { RecommendError } from "./contract";
import { checkSquad, expectedPoints, POSITION_ORDER } from "./rules";
import type { Player, Rules } from "./types";

const one = (v: number) => v.toFixed(1).replace(".", ",");

const MAX_ITERATIONS = 400;

interface State {
  squad: Player[];
  budget: number;
}

function sum(players: Player[], f: (p: Player) => number) {
  return players.reduce((s, p) => s + f(p), 0);
}

/** Plantilla válida lo más barata posible (punto de partida para crear equipo). */
function cheapestValidSquad(pool: Player[], rules: Rules): Player[] {
  const squad: Player[] = [];
  const byPrice = [...pool].sort((a, b) => a.price - b.price);
  // 1) Nacionales primero hasta cubrir el mínimo, repartidos por posición.
  const need = { ...rules.squad };
  let national = 0;
  for (const p of byPrice) {
    if (national >= rules.minNational) break;
    if (p.isNational && need[p.position] > 0) {
      squad.push(p);
      need[p.position] -= 1;
      national += 1;
    }
  }
  // 2) Resto de huecos con los más baratos, sin pasar el cupo de extracomunitarios.
  let extra = 0;
  for (const p of byPrice) {
    if (squad.includes(p) || need[p.position] === 0) continue;
    if (p.isExtraCommunity && extra >= rules.maxExtraCommunity) continue;
    squad.push(p);
    need[p.position] -= 1;
    if (p.isExtraCommunity) extra += 1;
  }
  return squad;
}

interface Swap {
  index: number;
  candidate: Player;
  gain: number;
  priority: number;
  violationsAfter: number;
}

/** Mejor intercambio de un jugador por otro de su misma posición. */
function bestSwap(
  state: State,
  pool: Player[],
  rules: Rules,
  canLeave: (p: Player) => boolean,
): Swap | null {
  const current = checkSquad(state.squad, rules, state.budget);
  const inSquad = new Set(state.squad.map((p) => p.id));
  const baseCost = current.cost;
  let best: Swap | null = null;

  state.squad.forEach((out, index) => {
    if (!canLeave(out)) return;
    const outPts = expectedPoints(out);
    // Prioridad extra para sacar a quien no va a jugar (no cambia los puntos reportados).
    const urgency = out.status === "injured" ? 8 : out.status === "doubtful" ? 3 : 0;
    for (const cand of pool) {
      if (cand.position !== out.position || inSquad.has(cand.id)) continue;
      if (baseCost - out.price + cand.price > state.budget) continue;
      const next = state.squad.slice();
      next[index] = cand;
      const violationsAfter = checkSquad(next, rules, state.budget).violations;
      if (violationsAfter > current.violations) continue;
      const gain = expectedPoints(cand) - outPts;
      const fixes = violationsAfter < current.violations;
      if (!fixes && gain <= 0.05) continue;
      const priority = gain + urgency;
      const better =
        !best ||
        violationsAfter < best.violationsAfter ||
        (violationsAfter === best.violationsAfter && priority > best.priority);
      if (better) best = { index, candidate: cand, gain, priority, violationsAfter };
    }
  });
  return best;
}

function reasonFor(out: Player | null, inn: Player, teamName: (id: number | null) => string): string {
  const parts: string[] = [];
  const inPts = expectedPoints(inn);
  if (out) {
    if (out.status === "injured") parts.push(`${out.shortName} está lesionado`);
    else if (out.status === "doubtful") parts.push(`${out.shortName} es duda`);
    parts.push(`Promedia ${one(inPts)} puntos previstos frente a ${one(expectedPoints(out))}`);
  } else {
    parts.push(`Promedia ${one(inn.average ?? 0)} de valoración`);
  }
  if (inn.nextMatch?.opponentTeamId) {
    parts.push(`${inn.nextMatch.isHome ? "juega en casa contra" : "visita a"} ${teamName(inn.nextMatch.opponentTeamId)}`);
  }
  return parts.join(", ");
}

export function recommend(
  req: RecommendRequest,
  players: Player[],
  rules: Rules,
  teamName: (id: number | null) => string = () => "",
): RecommendResponse {
  const byId = new Map(players.map((p) => [p.id, p]));
  const banned = new Set(req.banned);
  const locked = new Set(req.locked);
  const pool = players.filter((p) => !banned.has(p.id) && p.status !== "injured");

  if (req.mode === "create") {
    const budget = req.cash;
    const state: State = { squad: cheapestValidSquad(pool, rules), budget };
    if (checkSquad(state.squad, rules, budget).violations > 0) {
      throw new RecommendError("Con ese presupuesto no se puede formar una plantilla válida.");
    }
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const swap = bestSwap(state, pool, rules, () => true);
      if (!swap) break;
      state.squad[swap.index] = swap.candidate;
    }
    const squad = sortSquad(state.squad);
    const cost = sum(squad, (p) => p.price);
    return {
      mode: "create",
      changes: squad.map((p) => ({
        out: null,
        in: p.id,
        deltaPoints: expectedPoints(p),
        cost: p.price,
        reason: reasonFor(null, p, teamName),
      })),
      squad: squad.map((p) => p.id),
      cashAfter: budget - cost,
      projectedPoints: sum(squad, expectedPoints),
      projectedPointsBefore: null,
      engine: "mock-greedy-v1",
    };
  }

  // improve
  const current = req.squad.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  if (current.length !== rules.squadSize) {
    throw new RecommendError(`Necesitamos tus ${rules.squadSize} jugadores para recomendar cambios.`);
  }
  const budget = req.cash + sum(current, (p) => p.price);
  const original = new Set(current.map((p) => p.id));
  const state: State = { squad: current.slice(), budget };
  const changes: Change[] = [];
  const maxChanges = Math.max(0, Math.min(req.maxChanges, rules.changesPerJourney));
  const improvePool = players.filter((p) => !banned.has(p.id) && p.status !== "injured");

  while (changes.length < maxChanges) {
    // Solo pueden salir jugadores originales (cada cambio = una baja real).
    const swap = bestSwap(state, improvePool, rules, (p) => original.has(p.id) && !locked.has(p.id));
    if (!swap) break;
    const out = state.squad[swap.index];
    state.squad[swap.index] = swap.candidate;
    original.delete(out.id);
    changes.push({
      out: out.id,
      in: swap.candidate.id,
      deltaPoints: swap.gain,
      cost: swap.candidate.price - out.price,
      reason: reasonFor(out, swap.candidate, teamName),
    });
  }

  const cost = sum(state.squad, (p) => p.price);
  return {
    mode: "improve",
    changes,
    squad: state.squad.map((p) => p.id),
    cashAfter: budget - cost,
    projectedPoints: sum(state.squad, expectedPoints),
    projectedPointsBefore: sum(current, expectedPoints),
    engine: "mock-greedy-v1",
  };
}

function sortSquad(squad: Player[]): Player[] {
  return [...squad].sort(
    (a, b) => POSITION_ORDER.indexOf(a.position) - POSITION_ORDER.indexOf(b.position) || b.price - a.price,
  );
}
