import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RecommendError, type RecommendRequest } from "./contract";
import { recommend } from "./mockRecommender";
import { checkSquad, expectedPoints } from "./rules";
import type { Meta, Player } from "./types";

const players: Player[] = JSON.parse(readFileSync("public/data/players.json", "utf8"));
const meta: Meta = JSON.parse(readFileSync("public/data/meta.json", "utf8"));
const rules = meta.rules;
const byId = new Map(players.map((p) => [p.id, p]));
const ids = (xs: number[]) => xs.map((id) => byId.get(id)!);

const base: RecommendRequest = {
  mode: "create",
  journey: 10,
  cash: rules.budget,
  squad: [],
  maxChanges: 4,
  locked: [],
  banned: [],
};

describe("crear equipo", () => {
  const res = recommend(base, players, rules);
  const squad = ids(res.squad);

  it("devuelve una plantilla válida dentro del presupuesto", () => {
    const check = checkSquad(squad, rules, rules.budget);
    expect(check.problems).toEqual([]);
    expect(squad).toHaveLength(10);
    expect(check.positions).toEqual({ B: 2, A: 4, P: 4 });
    expect(res.cashAfter).toBeGreaterThanOrEqual(0);
    expect(res.cashAfter).toBe(rules.budget - check.cost);
  });

  it("no ficha lesionados", () => {
    expect(squad.every((p) => p.status !== "injured")).toBe(true);
  });

  it("mejora claramente a la plantilla más barata", () => {
    const tight = recommend({ ...base, cash: 2_000_000 }, players, rules);
    expect(res.projectedPoints).toBeGreaterThan(tight.projectedPoints);
  });

  it("respeta jugadores vetados", () => {
    const banned = res.squad.slice(0, 3);
    const again = recommend({ ...base, banned }, players, rules);
    expect(again.squad.some((id) => banned.includes(id))).toBe(false);
  });

  it("falla con un presupuesto imposible", () => {
    expect(() => recommend({ ...base, cash: 100_000 }, players, rules)).toThrow(RecommendError);
  });
});

describe("mejorar equipo", () => {
  // Plantilla de partida: la válida más barata (tiene mucho margen de mejora).
  const start = recommend({ ...base, cash: 1_800_000 }, players, rules);
  const req: RecommendRequest = {
    ...base,
    mode: "improve",
    squad: start.squad,
    cash: 1_500_000,
    maxChanges: 4,
  };
  const res = recommend(req, players, rules);

  it("propone como mucho maxChanges cambios y mejora los puntos", () => {
    expect(res.changes.length).toBeGreaterThan(0);
    expect(res.changes.length).toBeLessThanOrEqual(4);
    expect(res.projectedPoints).toBeGreaterThan(res.projectedPointsBefore!);
  });

  it("el resultado sigue siendo válido y el dinero cuadra", () => {
    const after = ids(res.squad);
    const total = req.cash + ids(req.squad).reduce((s, p) => s + p.price, 0);
    const check = checkSquad(after, rules, total);
    expect(check.problems).toEqual([]);
    expect(res.cashAfter).toBe(total - check.cost);
    expect(res.cashAfter).toBeGreaterThanOrEqual(0);
  });

  it("cada cambio saca a un jugador distinto de la plantilla original", () => {
    const outs = res.changes.map((c) => c.out);
    expect(new Set(outs).size).toBe(outs.length);
    outs.forEach((o) => expect(req.squad).toContain(o));
    res.changes.forEach((c) => expect(byId.get(c.in)!.position).toBe(byId.get(c.out!)!.position));
  });

  it("no vende jugadores bloqueados", () => {
    const locked = req.squad.slice();
    const none = recommend({ ...req, locked }, players, rules);
    expect(none.changes).toEqual([]);
  });

  it("respeta maxChanges = 1", () => {
    expect(recommend({ ...req, maxChanges: 1 }, players, rules).changes).toHaveLength(1);
  });

  it("cambia antes a un lesionado", () => {
    // Sustituye a un jugador de la plantilla por un lesionado de su misma posición y cupo.
    let squad: number[] = [];
    let injured: Player | undefined;
    for (const cand of players.filter((p) => p.status === "injured")) {
      const idx = req.squad.findIndex((id) => {
        const p = byId.get(id)!;
        return (
          p.position === cand.position &&
          p.isNational === cand.isNational &&
          p.isExtraCommunity === cand.isExtraCommunity
        );
      });
      if (idx >= 0) {
        squad = req.squad.slice();
        squad[idx] = cand.id;
        injured = cand;
        break;
      }
    }
    expect(injured).toBeDefined();
    expect(checkSquad(ids(squad), rules).problems).toEqual([]);
    injured = injured!;
    const r = recommend({ ...req, squad, maxChanges: 1, cash: 3_000_000 }, players, rules);
    expect(r.changes[0].out).toBe(injured.id);
    expect(expectedPoints(injured)).toBe(0);
  });

  it("exige la plantilla completa", () => {
    expect(() => recommend({ ...req, squad: req.squad.slice(0, 9) }, players, rules)).toThrow(RecommendError);
  });
});
