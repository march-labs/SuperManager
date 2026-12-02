import type { Position } from "./types";

/** Orden fijo de los 10 huecos de la plantilla: 2 bases, 4 aleros, 4 pívots. */
export const SLOT_POSITIONS: Position[] = ["B", "B", "A", "A", "A", "A", "P", "P", "P", "P"];

export type Slots = (number | null)[];

export const emptySlots = (): Slots => SLOT_POSITIONS.map(() => null);

/** Coloca una lista de ids en los huecos según su posición. */
export function slotsFromIds(ids: number[], positionOf: (id: number) => Position | undefined): Slots {
  const slots = emptySlots();
  for (const id of ids) {
    const pos = positionOf(id);
    const idx = SLOT_POSITIONS.findIndex((p, i) => p === pos && slots[i] === null);
    if (idx >= 0) slots[idx] = id;
  }
  return slots;
}

/** Aplica cambios (sale -> entra) manteniendo cada jugador en su hueco. */
export function applySwaps(slots: Slots, swaps: { out: number | null; in: number }[]): Slots {
  const next = slots.slice();
  for (const s of swaps) {
    const idx = next.indexOf(s.out);
    if (idx >= 0) next[idx] = s.in;
  }
  return next;
}
