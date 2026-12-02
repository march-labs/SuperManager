import type { RecommendRequest, RecommendResponse } from "./contract";
import { RecommendError } from "./contract";
import { recommend } from "./mockRecommender";
import type { Dataset } from "./types";

/** Si VITE_API_URL está definida se usa la FastAPI; si no, el recomendador simulado. */
const API_URL = import.meta.env.VITE_API_URL as string | undefined;

export const usingMock = !API_URL;

export async function requestRecommendation(req: RecommendRequest, data: Dataset): Promise<RecommendResponse> {
  if (API_URL) {
    const res = await fetch(`${API_URL.replace(/\/$/, "")}/recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new RecommendError(detail || `El recomendador respondió con un error (HTTP ${res.status}).`);
    }
    return res.json();
  }
  // Simula la latencia de red para que la interfaz se comporte como con la API real.
  await new Promise((r) => setTimeout(r, 650));
  const teamName = (id: number | null) => (id != null ? data.teamsById.get(id)?.name ?? "" : "");
  return recommend(req, data.players, data.meta.rules, teamName);
}
