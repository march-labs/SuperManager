// Contrato entre el frontend y el recomendador (FastAPI).
// Hoy lo implementa el mock local (mockRecommender.ts); mañana POST {API_URL}/recommend.

export type RecommendMode = "create" | "improve";

export interface RecommendRequest {
  mode: RecommendMode;
  /** Jornada para la que se recomienda. */
  journey: number | null;
  /** create: presupuesto total. improve: dinero en caja (sin contar la plantilla). */
  cash: number;
  /** improve: ids de los 10 jugadores actuales. create: vacío. */
  squad: number[];
  /** improve: número máximo de cambios a proponer (1–4). */
  maxChanges: number;
  /** Jugadores que el usuario no quiere vender. */
  locked: number[];
  /** Jugadores que el usuario no quiere fichar. */
  banned: number[];
}

export interface Change {
  out: number | null; // null en modo create
  in: number;
  /** Diferencia de puntos esperados en la jornada. */
  deltaPoints: number;
  /** Coste neto del cambio (positivo = gasta dinero). */
  cost: number;
  reason: string;
}

export interface RecommendResponse {
  mode: RecommendMode;
  changes: Change[];
  squad: number[];
  cashAfter: number;
  projectedPoints: number;
  projectedPointsBefore: number | null;
  /** Identifica qué generó la respuesta (mock o versión del modelo). */
  engine: string;
}

export class RecommendError extends Error {}
