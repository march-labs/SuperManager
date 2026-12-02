import type { Player, Position, Rules } from "./types";

export const POSITION_ORDER: Position[] = ["B", "A", "P"];
export const POSITION_LABEL: Record<Position, string> = { B: "Base", A: "Alero", P: "Pívot" };
export const POSITION_LABEL_PLURAL: Record<Position, string> = { B: "Bases", A: "Aleros", P: "Pívots" };

export interface SquadCheck {
  positions: Record<Position, number>;
  extraCommunity: number;
  national: number;
  cost: number;
  problems: string[];
  /** Nº de unidades de incumplimiento (0 = válido). Útil para optimizar. */
  violations: number;
}

export function checkSquad(players: Player[], rules: Rules, budget?: number): SquadCheck {
  const positions: Record<Position, number> = { B: 0, A: 0, P: 0 };
  let extraCommunity = 0;
  let national = 0;
  let cost = 0;
  const ids = new Set<number>();
  for (const p of players) {
    positions[p.position] += 1;
    if (p.isExtraCommunity) extraCommunity += 1;
    if (p.isNational) national += 1;
    cost += p.price;
    ids.add(p.id);
  }

  const problems: string[] = [];
  let violations = 0;
  for (const pos of POSITION_ORDER) {
    const diff = positions[pos] - rules.squad[pos];
    if (diff !== 0) {
      violations += Math.abs(diff);
      problems.push(
        diff < 0
          ? `Faltan ${-diff} ${(-diff === 1 ? POSITION_LABEL[pos] : POSITION_LABEL_PLURAL[pos]).toLowerCase()}`
          : `Sobran ${diff} ${(diff === 1 ? POSITION_LABEL[pos] : POSITION_LABEL_PLURAL[pos]).toLowerCase()}`,
      );
    }
  }
  if (extraCommunity > rules.maxExtraCommunity) {
    violations += extraCommunity - rules.maxExtraCommunity;
    problems.push(`Máximo ${rules.maxExtraCommunity} extracomunitarios (tienes ${extraCommunity})`);
  }
  if (national < rules.minNational) {
    violations += rules.minNational - national;
    problems.push(`Mínimo ${rules.minNational} nacionales (tienes ${national})`);
  }
  if (ids.size !== players.length) {
    violations += players.length - ids.size;
    problems.push("Hay jugadores repetidos");
  }
  if (budget !== undefined && cost > budget) {
    violations += 1;
    problems.push("La plantilla supera el presupuesto");
  }
  return { positions, extraCommunity, national, cost, problems, violations };
}

/** Puntos esperados para la próxima jornada (heurística del mock). */
export function expectedPoints(p: Player): number {
  if (p.status === "injured") return 0;
  const avg = p.average ?? 0;
  const recent = p.lastPoints.length
    ? p.lastPoints.reduce((s, x) => s + x.points, 0) / p.lastPoints.length
    : avg;
  let pts = 0.55 * avg + 0.45 * recent;
  if (p.nextMatch?.isHome) pts *= 1.04;
  if (p.status === "doubtful") pts *= 0.55;
  return Math.max(0, pts);
}
