# SuperManager Recommender — Frontend

Web estática que recomienda cambios de plantilla para el SuperManager ACB.

## Datos

`scripts/update_data.py` descarga el mercado del SuperManager y genera:

- `public/data/players.json` — jugadores (precio, posición, cupo, bróker, estado, próximo rival…)
- `public/data/teams.json` — equipos de la Liga Endesa
- `public/data/meta.json` — jornada actual/siguiente, partidos y reglas del juego
- `public/img/players/`, `public/img/teams/` — fotos y logos

Se ejecuta solo con GitHub Actions (`.github/workflows/update-data.yml`) cada día y
los lunes tras la jornada. Necesita los secrets `SM_USERNAME` y `SM_PASSWORD`
(cuenta ACB ID). Si algo falla, no se modifica ningún fichero.

Ejecución local:

```bash
SM_USERNAME=... SM_PASSWORD=... python scripts/update_data.py
# o con un token copiado del navegador:
SM_TOKEN=eyJ... python scripts/update_data.py
```

Tests: `python -m pytest scripts/tests -q`

## Fiabilidad del workflow

Cada ejecución parte del último commit de la rama y, si alguien hace push
mientras se ejecuta, integra esos cambios antes de subir los datos.

## Frontend

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests del recomendador simulado
npm run build      # genera dist/
```

Para usar la FastAPI en lugar del recomendador simulado:

```bash
VITE_API_URL=https://tu-api.example.com npm run build
```
