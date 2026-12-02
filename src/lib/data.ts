import type { Dataset, Meta, Player, Team } from "./types";

const base = import.meta.env.BASE_URL;

export function asset(path: string | null | undefined): string | undefined {
  return path ? `${base}${path}` : undefined;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${base}${path}`);
  if (!res.ok) throw new Error(`No se pudo cargar ${path} (HTTP ${res.status})`);
  return res.json() as Promise<T>;
}

export async function loadDataset(): Promise<Dataset> {
  const [players, teams, meta] = await Promise.all([
    getJson<Player[]>("data/players.json"),
    getJson<Team[]>("data/teams.json"),
    getJson<Meta>("data/meta.json"),
  ]);
  return {
    players,
    teams,
    meta,
    playersById: new Map(players.map((p) => [p.id, p])),
    teamsById: new Map(teams.map((t) => [t.id, t])),
  };
}
