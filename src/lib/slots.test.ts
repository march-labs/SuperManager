import { expect, it } from "vitest";
import { applySwaps, slotsFromIds } from "./slots";

const pos: Record<number, "B" | "A" | "P"> = { 1: "B", 2: "B", 3: "A", 4: "P" };

it("coloca cada jugador en un hueco de su posición", () => {
  const s = slotsFromIds([4, 1, 3, 2], (id) => pos[id]);
  expect(s).toEqual([1, 2, 3, null, null, null, 4, null, null, null]);
});

it("aplica cambios en el mismo hueco", () => {
  const s = slotsFromIds([1, 2, 3, 4], (id) => pos[id]);
  expect(applySwaps(s, [{ out: 3, in: 9 }])[2]).toBe(9);
});
