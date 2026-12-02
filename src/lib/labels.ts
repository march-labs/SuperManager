import type { Player } from "./types";

export function quotaLabel(p: Player): string | null {
  if (p.isNational) return "Nacional";
  if (p.isExtraCommunity) return "Extracomunitario";
  return null;
}

export function statusLabel(p: Player): string | null {
  if (p.status === "injured") return p.injuredDays > 0 ? `Lesionado, ${p.injuredDays} días` : "Lesionado";
  if (p.status === "doubtful") return "Duda";
  return null;
}

export function recentAverage(p: Player): number {
  return p.lastPoints.length ? p.lastPoints.reduce((s, x) => s + x.points, 0) / p.lastPoints.length : 0;
}

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
