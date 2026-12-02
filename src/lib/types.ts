// Datos estáticos generados por scripts/update_data.py (public/data/*.json).

export type Position = "B" | "A" | "P";
export type FisicStatus = "fit" | "injured" | "doubtful";

export interface Player {
  id: number;
  acbId: string | null;
  name: string;
  shortName: string;
  nick: string | null;
  teamId: number;
  position: Position;
  number: number | null;
  license: string | null;
  isNational: boolean;
  isExtraCommunity: boolean;
  nationality: string | null;
  age: number | null;
  height: number | null;
  price: number;
  initialPrice: number;
  average: number | null;
  broker: { keep: number | null; up15: number | null; down15: number | null };
  status: FisicStatus;
  injuredDays: number;
  lastPoints: { journey: number; points: number }[];
  nextMatch: { journey: number; opponentTeamId: number | null; isHome: boolean } | null;
  photo: string | null;
}

export interface Team {
  id: number;
  name: string;
  shortName: string | null;
  logo: string;
}

export interface Match {
  id: number;
  start: string | null;
  homeTeamId: number;
  awayTeamId: number;
  result: string | null;
}

export interface Journey {
  id: number;
  number: number;
  name: string;
  start: string | null;
  end: string | null;
  matches: Match[];
}

export interface Rules {
  budget: number;
  squad: Record<Position, number>;
  squadSize: number;
  maxExtraCommunity: number;
  minNational: number;
  changesPerJourney: number;
}

export interface Meta {
  updatedAt: string;
  competition: string;
  currentJourney: Journey | null;
  nextJourney: Journey | null;
  rules: Rules;
}

export interface Dataset {
  players: Player[];
  teams: Team[];
  meta: Meta;
  playersById: Map<number, Player>;
  teamsById: Map<number, Team>;
}
