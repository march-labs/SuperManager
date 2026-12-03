# SuperManagerAI: frontend del recomendador del SuperManager ACB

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

## Rediseño v2 (2026-12-02)
- Nombre: **SuperManagerAI**. Tema oscuro tipo Apple (fondo negro, superficies #121214/#1c1c1f,
  cristal esmerilado), acento naranja balón #ff7a1a.
- Fotos de Unsplash (licencia Unsplash) en `public/photos/` en WebP: portada, pabellón vacío
  (fondo de la pista), balón, partido y pabellón lleno (Mercado).
- 3D: balón procedural (cuero granulado + costuras, iluminación con Lightformers) en la portada;
  pista nocturna con parqué reflectante (MeshReflectorMaterial), foco cenital y halos aditivos.
  `PerformanceMonitor` baja calidad y resolución si caen los fps; los canvas se pausan fuera de pantalla
  o con la pestaña oculta.
- Móvil como app: barra de pestañas inferior (Inicio, Mi equipo, Mercado), hojas que se arrastran,
  zonas seguras, manifest + service worker (instalable, funciona sin conexión con los últimos datos).
- Visualización: barras de puntos por jornada con tooltip, mini barras en tarjetas y lista,
  escala del bróker (valoración para bajar 15 %, mantener o subir 15 % frente a su media).
- Animaciones solo con transform/opacity (motion): pastillas de pestaña/segmentado compartidas,
  hojas con muelle, entrada escalonada de recomendaciones, cifras que cuentan.

## Rediseño v3 (2026-12-03), aprobado con mockups
- Logo A: balón cuyas costuras se cruzan en una chispa de cuatro puntas (`src/components/Logo.tsx`,
  `public/icons/`).
- Dos páginas con enrutado por hash: **Mi cancha** (`#/`) y **Estadísticas** (`#/estadisticas`),
  con View Transitions API al cambiar de página.
- Mi cancha: la cancha 3D es la portada. Tarjeta flotante según el estado: primera visita (crear con IA
  o añadir mis jugadores), Mi equipo, pedir recomendación, recomendación recibida, equipo creado con IA.
  "Recomendación" sustituye a "mejora".
- En la cancha, cada fichaje recomendado cae en su sitio con halo naranja y "+puntos"; el jugador que
  sale aparece en gris y se aparta. Los cambios entran uno tras otro.
- "Cómo mejora tu equipo": barras antes/después y una tarjeta por cambio (medias comparadas, motivo,
  puntos y coste).
- Estadísticas: tres listas destacadas, filtros y tabla (lista en móvil); la ficha de jugador se abre
  en una hoja.
- Móvil como web normal: cabecera con menú desplegable, sin barra de pestañas; botón fijo "Aplicar"
  solo con recomendación.
- 3D: balón que gira hacia donde lo empujas con el cursor o el dedo, con inercia y rebote; cancha que
  se gira arrastrando (con inercia y tope) y cuya cámara se inclina con el scroll.
