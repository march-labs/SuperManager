import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { shortDateTime } from "../lib/format";
import type { Route } from "../lib/router";
import type { Dataset } from "../lib/types";
import Logo from "./Logo";

const LINKS: { to: Route; label: string }[] = [
  { to: "cancha", label: "Mi cancha" },
  { to: "estadisticas", label: "Estadísticas" },
];

export default function SiteHeader({ data, route, navigate }: { data: Dataset; route: Route; navigate: (r: Route) => void }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const j = data.meta.currentJourney;
  const first = j?.matches[0]?.start;

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const go = (r: Route) => {
    setOpen(false);
    navigate(r);
  };

  return (
    <header className={`site-header${scrolled ? " scrolled" : ""}`}>
      <a
        href="#/"
        className="logo-link"
        onClick={(e) => {
          e.preventDefault();
          go("cancha");
        }}
      >
        <Logo />
      </a>
      <nav className="nav" aria-label="Principal">
        {LINKS.map((l) => (
          <a
            key={l.to}
            href={l.to === "cancha" ? "#/" : "#/estadisticas"}
            aria-current={route === l.to ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(l.to);
            }}
          >
            {route === l.to && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <span className="nav-label">{l.label}</span>
          </a>
        ))}
      </nav>
      {j && (
        <p className="journey">
          <i aria-hidden />
          <b>{j.name}</b>
          {first && <span>empieza el {shortDateTime(first)}</span>}
        </p>
      )}
      <button className={`menu-btn${open ? " open" : ""}`} aria-label={open ? "Cerrar menú" : "Abrir menú"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span />
        <span />
      </button>
      <AnimatePresence>
        {open && (
          <motion.nav
            className="mobile-menu"
            aria-label="Principal"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {LINKS.map((l) => (
              <a
                key={l.to}
                href={l.to === "cancha" ? "#/" : "#/estadisticas"}
                aria-current={route === l.to ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  go(l.to);
                }}
              >
                {l.label}
              </a>
            ))}
            {j && <p className="mobile-journey">{j.name}</p>}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
