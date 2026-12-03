import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type Route = "cancha" | "estadisticas";

const fromHash = (): Route => (window.location.hash.replace(/^#\/?/, "") === "estadisticas" ? "estadisticas" : "cancha");

/** Enrutado por hash (funciona en GitHub Pages sin configuración de servidor). */
export function useRoute() {
  const [route, setRoute] = useState<Route>(fromHash);

  useEffect(() => {
    const on = () => setRoute(fromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const navigate = useCallback((to: Route) => {
    const apply = () => {
      flushSync(() => setRoute(to));
      window.scrollTo({ top: 0 });
    };
    const hash = to === "cancha" ? "#/" : "#/estadisticas";
    if (window.location.hash !== hash) history.pushState(null, "", hash);
    // View Transitions API: la cabecera se queda y el contenido se funde.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (doc.startViewTransition && !reduced) doc.startViewTransition(apply);
    else apply();
  }, []);

  return { route, navigate };
}
