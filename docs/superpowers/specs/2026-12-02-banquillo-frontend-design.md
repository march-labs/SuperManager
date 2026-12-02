# Banquillo: frontend del recomendador del SuperManager ACB

## Intención
Web pública y estática para cualquier jugador del SuperManager. Dos modos:
- **Crear equipo**: con un presupuesto (5 M€ por defecto) propone 10 jugadores válidos.
- **Mejorar mi equipo**: el usuario monta su plantilla con una biblioteca de jugadores,
  indica caja y nº de cambios (1–4) y recibe los mejores cambios (sale → entra).

Sin usuarios ni login. El recomendador real será una FastAPI; hoy un mock local
implementa el mismo contrato (`src/lib/contract.ts`).

## Reglas (2026-27)
2 bases, 4 aleros, 4 pívots; máx. 2 extracomunitarios; mín. 4 nacionales;
presupuesto 5 M€; 4 cambios por jornada. Vienen de `public/data/meta.json`.

## Datos
`scripts/update_data.py` + GitHub Action diaria → `public/data/*.json` e imágenes.

## Enfoques considerados
- **A. La FastAPI sirve la biblioteca**: una sola fuente de verdad, pero la web depende del backend.
- **B. JSON estático en el repo (elegido)**: la web funciona sola; el riesgo de desfase con el
  modelo se acota porque ambos leerán el mismo extractor.

## Diseño visual
- Estética Apple: fondo #F5F5F7, superficies blancas, tinta #1D1D1F, Hanken Grotesk.
- Un solo acento: naranja balón #EE6A1F (acción principal y fichajes nuevos).
- Elemento memorable: pista 3D (three.js / react-three-fiber) con parqué procedural; las
  fichas de los jugadores se colocan por posición y los fichajes recomendados se resaltan.
- Sin WebGL: rejilla plana de respaldo. `prefers-reduced-motion` desactiva parallax y animaciones.

## Contrato con la FastAPI
`POST {VITE_API_URL}/recommend` con `RecommendRequest` → `RecommendResponse`.
Si `VITE_API_URL` no está definida se usa `src/lib/mockRecommender.ts`.

## Pendiente
- Despliegue (GitHub Pages u otro).
- Vetar jugadores desde la biblioteca (el contrato ya admite `banned`).
