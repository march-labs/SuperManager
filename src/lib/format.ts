const millions = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thousands = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
// "always": en es-ES los números de 4 cifras no se agrupan por defecto.
const integer = new Intl.NumberFormat("es-ES", {
  maximumFractionDigits: 0,
  useGrouping: "always" as unknown as boolean,
});
const points = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 1482857 -> "1,48 M€", 834286 -> "834 mil €" */
export function money(value: number): string {
  const sign = value < 0 ? "−" : "";
  const v = Math.abs(value);
  if (v >= 1_000_000) return `${sign}${millions.format(v / 1_000_000)} M€`;
  if (v >= 1_000) return `${sign}${thousands.format(v / 1_000)} mil €`;
  return `${sign}${thousands.format(v)} €`;
}

export function signedMoney(value: number): string {
  return value > 0 ? `+${money(value)}` : money(value);
}

export function euros(value: number): string {
  return `${integer.format(value)} €`;
}

export function pts(value: number | null | undefined): string {
  return value == null ? "–" : points.format(value);
}

export function signedPts(value: number): string {
  return `${value >= 0 ? "+" : "−"}${points.format(Math.abs(value))}`;
}

/** Interpreta "1.250.000", "1,25 M", "800 mil", "800k" -> euros. */
export function parseMoney(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/€/g, "").replace(/\s+/g, " ");
  if (!s) return null;
  const m = s.match(/^([\d.,]+)\s*(m|millones?|mill|k|mil)?$/);
  if (!m) return null;
  let num = m[1];
  const unit = m[2];
  if (unit) {
    num = num.replace(/\./g, "").replace(",", ".");
  } else {
    num = num.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".");
  }
  const n = Number(num);
  if (!Number.isFinite(n)) return null;
  const mult = unit?.startsWith("m") && unit !== "mil" ? 1_000_000 : unit === "k" || unit === "mil" ? 1_000 : 1;
  return Math.round(n * mult);
}

const dateFmt = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" });

export function shortDate(iso: string | null | undefined): string {
  return iso ? dateFmt.format(new Date(iso)) : "";
}
export function shortDateTime(iso: string | null | undefined): string {
  return iso ? `${dateFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}` : "";
}
