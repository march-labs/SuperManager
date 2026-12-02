#!/usr/bin/env python3
"""Descarga los datos del SuperManager ACB y genera los JSON estáticos de la web.

Uso:
    SM_USERNAME=... SM_PASSWORD=... python scripts/update_data.py
    SM_TOKEN=eyJ... python scripts/update_data.py        # alternativa: token ya obtenido

Salida (relativa a --out, por defecto ./public):
    data/players.json   jugadores del mercado
    data/teams.json     equipos de la Liga Endesa
    data/meta.json      jornada actual/siguiente, partidos y reglas del juego
    img/players/*.jpg   fotos de jugadores
    img/teams/*.png     logos de equipos

Garantías:
    * Si el login, la descarga o la validación fallan, no se escribe nada y el
      proceso termina con código != 0 (la web sigue con los últimos datos buenos).
    * Si los datos no han cambiado, los ficheros no se tocan (no hay commits vacíos).
    * Nunca se escribe información de la cuenta usada para descargar.

Solo usa la librería estándar de Python (3.10+).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

ACB_ID_API = "https://id.acb.com/api"
SM_OAUTH = "https://supermanager.acb.com/oauth/V2"
SM_API = "https://supermanager.acb.com/api"
SM_FILES_PLAYER = "https://supermanager.acb.com/files/player/"
SM_FILES_LOGO = "https://supermanager.acb.com/files/logo/"

CLASSIC_COMPETITION_ID = 1
USER_AGENT = "SuperManagerRecommender-DataBot/1.0"

POSITIONS = {1: "B", 3: "A", 5: "P"}  # base, alero, pívot

# Reglas del SuperManager Clásico 2026-27.
RULES = {
    "budget": 5_000_000,
    "squad": {"B": 2, "A": 4, "P": 4},
    "squadSize": 10,
    "maxExtraCommunity": 2,
    "minNational": 4,
    "changesPerJourney": 4,
}

# Umbrales de cordura: si la API devuelve algo por debajo, preferimos fallar.
MIN_PLAYERS = 150
MIN_PER_POSITION = 30
MIN_TEAMS = 16


class UpdateError(Exception):
    """Error controlado: se informa y se sale sin escribir nada."""


class AuthError(UpdateError):
    pass


class ValidationError(UpdateError):
    pass


# --------------------------------------------------------------------------- HTTP

HttpFn = Callable[..., Any]


def http_request(
    method: str,
    url: str,
    *,
    json_body: Any = None,
    form: dict[str, str] | None = None,
    token: str | None = None,
    raw: bool = False,
    retries: int = 3,
    timeout: int = 30,
) -> Any:
    """Petición HTTP con reintentos para errores transitorios (5xx, red)."""
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    data = None
    if json_body is not None:
        data = json.dumps(json_body).encode()
        headers["Content-Type"] = "application/json"
    elif form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if token:
        headers["Authorization"] = f"Bearer {token}"

    last_exc: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                body = resp.read()
            if raw:
                return body
            return json.loads(body) if body else None
        except urllib.error.HTTPError as exc:
            if exc.code < 500:
                raise
            last_exc = exc
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            last_exc = exc
        time.sleep(2**attempt)
    raise UpdateError(f"{method} {url} falló tras {retries} intentos: {last_exc}")


def _describe(obj: Any) -> str:
    """Describe la forma de una respuesta sin revelar valores (pueden ser secretos)."""
    if isinstance(obj, dict):
        return "objeto con claves " + ", ".join(sorted(obj.keys()))
    return type(obj).__name__


# --------------------------------------------------------------------------- Login


def _token_from(resp: Any) -> str | None:
    if isinstance(resp, dict):
        jwt = resp.get("jwt") or resp.get("access_token")
        if isinstance(jwt, str) and jwt:
            return jwt
    return None


def login(username: str, password: str, http: HttpFn = http_request) -> str:
    """Obtiene un JWT del SuperManager con usuario y contraseña de ACB ID.

    Reproduce el flujo de la web oficial:
      1. POST id.acb.com/api/signIn (form) -> datos ACB con `code`
      2. POST oauth/V2/open/accounttoken/getTokens {uuid: code} -> {type, jwt, refresh}
    Si falla, prueba el flujo antiguo `grant_type=password` de oauth/V2/token/open.
    """
    errors: list[str] = []

    try:
        acb = http("POST", f"{ACB_ID_API}/signIn", form={"username": username, "password": password})
        code = acb.get("code") if isinstance(acb, dict) else None
        if not code:
            raise AuthError(f"signIn no devolvió 'code' ({_describe(acb)})")
        tokens = http(
            "POST",
            f"{SM_OAUTH}/open/accounttoken/getTokens",
            json_body={"uuid": code, "deviceId": ""},
        )
        jwt = _token_from(tokens)
        if not jwt:
            raise AuthError(f"getTokens no devolvió 'jwt' ({_describe(tokens)})")
        return jwt
    except urllib.error.HTTPError as exc:
        errors.append(f"ACB ID: HTTP {exc.code}" + (" (usuario o contraseña incorrectos)" if exc.code == 401 else ""))
    except UpdateError as exc:
        errors.append(f"ACB ID: {exc}")

    try:
        tokens = http(
            "POST",
            f"{SM_OAUTH}/token/open",
            json_body={
                "client_id": "test",
                "client_secret": "1",
                "deviceId": "",
                "grant_type": "password",
                "username": username,
                "password": password,
            },
        )
        jwt = _token_from(tokens)
        if jwt:
            return jwt
        errors.append(f"token/open: sin 'jwt' ({_describe(tokens)})")
    except urllib.error.HTTPError as exc:
        errors.append(f"token/open: HTTP {exc.code}")
    except UpdateError as exc:
        errors.append(f"token/open: {exc}")

    raise AuthError("No se pudo iniciar sesión. " + " | ".join(errors))


def get_token(env: dict[str, str], http: HttpFn = http_request) -> str:
    if env.get("SM_TOKEN"):
        return env["SM_TOKEN"].removeprefix("Bearer ").strip()
    user, pwd = env.get("SM_USERNAME"), env.get("SM_PASSWORD")
    if not user or not pwd:
        raise AuthError("Faltan credenciales: define SM_USERNAME y SM_PASSWORD (o SM_TOKEN).")
    return login(user, pwd, http)


# --------------------------------------------------------------------------- Fetch


@dataclass
class RawData:
    players: list[dict[str, Any]]
    competition: dict[str, Any]


def fetch_raw(token: str, http: HttpFn = http_request) -> RawData:
    try:
        players = http("GET", f"{SM_API}/basic/player", token=token)
        competitions = http("GET", f"{SM_API}/basic/competition", token=token)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise AuthError(f"La API rechazó el token (HTTP {exc.code}): caducado o inválido.") from exc
        raise UpdateError(f"Error de la API: HTTP {exc.code}") from exc

    if not isinstance(players, list):
        raise ValidationError(f"/basic/player no devolvió una lista ({_describe(players)})")
    if not isinstance(competitions, list):
        raise ValidationError(f"/basic/competition no devolvió una lista ({_describe(competitions)})")
    classic = next((c for c in competitions if c.get("idCompetition") == CLASSIC_COMPETITION_ID), None)
    if classic is None:
        raise ValidationError("No se encontró la competición SuperManager Clásico")
    return RawData(players=players, competition=classic)


# --------------------------------------------------------------------------- Transform


def parse_dt(value: str | None) -> str | None:
    """'20261205T170000+0000' -> '2026-12-05T17:00:00Z'"""
    if not value:
        return None
    dt = datetime.strptime(value, "%Y%m%dT%H%M%S%z").astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _journey_matches(journey: dict[str, Any] | None) -> list[dict[str, Any]]:
    return (journey or {}).get("matchList") or []


def build_teams(players_raw: list[dict[str, Any]], competition: dict[str, Any]) -> list[dict[str, Any]]:
    teams: dict[int, dict[str, Any]] = {}
    for p in players_raw:
        tid = p["idTeam"]
        teams.setdefault(tid, {"id": tid, "name": p["nameTeam"], "shortName": None, "logoFile": p["imageTeam"]})
    for journey in (competition.get("journeyActual"), competition.get("journeyNext")):
        for m in _journey_matches(journey):
            for side in ("Local", "Visitor"):
                tid = m[f"id{side}Team"]
                team = teams.setdefault(
                    tid, {"id": tid, "name": m[f"fullName{side}"], "shortName": None, "logoFile": m[f"image{side}"]}
                )
                team["shortName"] = team["shortName"] or m[f"shortName{side}"]
    result = []
    for t in sorted(teams.values(), key=lambda t: t["id"]):
        result.append(
            {
                "id": t["id"],
                "name": t["name"],
                "shortName": t["shortName"],
                "logo": f"img/teams/{t['logoFile']}",
                "logoFile": t["logoFile"],
            }
        )
    return result


def _logo_index(teams: list[dict[str, Any]], players_raw: list[dict[str, Any]], competition: dict[str, Any]) -> dict[str, int]:
    """Mapa nombre-de-fichero-de-logo -> idTeam (incluye logos 'negativos')."""
    idx = {t["logoFile"]: t["id"] for t in teams}
    for p in players_raw:
        idx.setdefault(p["imageTeam"], p["idTeam"])
        if p.get("imageTeamNegative"):
            idx.setdefault(p["imageTeamNegative"], p["idTeam"])
    for journey in (competition.get("journeyActual"), competition.get("journeyNext")):
        for m in _journey_matches(journey):
            for side in ("Local", "Visitor"):
                for key in (f"image{side}", f"image{side}Negative"):
                    if m.get(key):
                        idx.setdefault(m[key], m[f"id{side}Team"])
    return idx


def transform_player(p: dict[str, Any], logo_to_team: dict[str, int]) -> dict[str, Any]:
    if p["position"] not in POSITIONS:
        raise ValidationError(f"Posición desconocida {p['position']!r} para {p.get('fullName')}")

    next_match = None
    last_points: list[dict[str, Any]] = []
    for s in p.get("playerStats") or []:
        if "pointsJourney" in s:
            last_points.append({"journey": s["numberJourney"], "points": s["pointsJourney"]})
        elif "team" in s:
            next_match = {
                "journey": s["numberJourney"],
                "opponentTeamId": logo_to_team.get(s["team"]) or logo_to_team.get(s.get("teamNegative")),
                "isHome": bool(s.get("isLocal")),
            }
    last_points.sort(key=lambda x: x["journey"])

    photo_file = p.get("photo") or p.get("photo2")
    return {
        "id": p["idPlayer"],
        "acbId": p.get("acbIdPlayer"),
        "name": p["fullName"],
        "shortName": p.get("shortName") or p["fullName"],
        "nick": p.get("nick"),
        "teamId": p["idTeam"],
        "position": POSITIONS[p["position"]],
        "number": p.get("number"),
        "license": p.get("license"),
        "isNational": bool(p.get("isNational")),
        "isExtraCommunity": bool(p.get("isExtraCommunity")),
        "nationality": p.get("nationality"),
        "age": p.get("age"),
        "height": int(p["height"]) if str(p.get("height") or "").isdigit() else None,
        "price": int(round(p["price"])),
        "initialPrice": int(round(p.get("initialPrice") or 0)),
        "average": p.get("competitionAverage"),
        "broker": {"keep": p.get("keep"), "up15": p.get("up15"), "down15": p.get("down15")},
        "status": p.get("fisicStatus") or "fit",
        "injuredDays": p.get("injuredDays") or 0,
        "lastPoints": last_points,
        "nextMatch": next_match,
        "photo": f"img/players/{photo_file}" if photo_file else None,
        "photoFile": photo_file,
    }


def _journey_meta(journey: dict[str, Any] | None) -> dict[str, Any] | None:
    if not journey:
        return None
    return {
        "id": journey.get("idJourney"),
        "number": journey.get("number"),
        "name": journey.get("name"),
        "start": parse_dt(journey.get("datetimeStart")),
        "end": parse_dt(journey.get("datetimeFinish")),
        "matches": [
            {
                "id": m.get("idMatch"),
                "start": parse_dt(m.get("datetimeStart")),
                "homeTeamId": m.get("idLocalTeam"),
                "awayTeamId": m.get("idVisitorTeam"),
                "result": m.get("result") or None,
            }
            for m in sorted(_journey_matches(journey), key=lambda m: m.get("datetimeStart") or "")
        ],
    }


def build_dataset(raw: RawData) -> dict[str, Any]:
    teams = build_teams(raw.players, raw.competition)
    logo_to_team = _logo_index(teams, raw.players, raw.competition)
    players = [
        transform_player(p, logo_to_team)
        for p in raw.players
        if p.get("isActive", True) and not p.get("isExitLeague", False)
    ]
    players.sort(key=lambda p: (-p["price"], p["id"]))
    rules = dict(RULES)
    if isinstance(raw.competition.get("changes"), int):
        rules["changesPerJourney"] = raw.competition["changes"]
    meta = {
        "competition": raw.competition.get("name"),
        "currentJourney": _journey_meta(raw.competition.get("journeyActual")),
        "nextJourney": _journey_meta(raw.competition.get("journeyNext")),
        "rules": rules,
    }
    return {"players": players, "teams": teams, "meta": meta}


# --------------------------------------------------------------------------- Validate


def validate(dataset: dict[str, Any], *, min_players: int = MIN_PLAYERS, min_per_position: int = MIN_PER_POSITION, min_teams: int = MIN_TEAMS) -> None:
    players, teams = dataset["players"], dataset["teams"]
    problems: list[str] = []

    if len(players) < min_players:
        problems.append(f"solo {len(players)} jugadores (mínimo {min_players})")
    for pos in POSITIONS.values():
        n = sum(1 for p in players if p["position"] == pos)
        if n < min_per_position:
            problems.append(f"solo {n} jugadores en posición {pos} (mínimo {min_per_position})")
    if len(teams) < min_teams:
        problems.append(f"solo {len(teams)} equipos (mínimo {min_teams})")

    ids = [p["id"] for p in players]
    if len(ids) != len(set(ids)):
        problems.append("hay ids de jugador duplicados")
    team_ids = {t["id"] for t in teams}
    for p in players:
        if p["price"] <= 0:
            problems.append(f"{p['name']}: precio {p['price']}")
        if p["teamId"] not in team_ids:
            problems.append(f"{p['name']}: equipo {p['teamId']} desconocido")
        if not p["name"]:
            problems.append(f"jugador {p['id']} sin nombre")
    if sum(1 for p in players if p["isNational"]) < RULES["minNational"]:
        problems.append("no hay suficientes jugadores nacionales para formar un equipo")

    if problems:
        raise ValidationError("Datos inválidos: " + "; ".join(problems[:10]))


# --------------------------------------------------------------------------- Write


def _dump(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=False) + "\n"


def _public(dataset: dict[str, Any]) -> dict[str, Any]:
    """Quita campos internos (nombres de fichero) antes de publicar."""
    players = [{k: v for k, v in p.items() if k != "photoFile"} for p in dataset["players"]]
    teams = [{k: v for k, v in t.items() if k != "logoFile"} for t in dataset["teams"]]
    return {"players": players, "teams": teams, "meta": dataset["meta"]}


def write_outputs(dataset: dict[str, Any], out: Path, now: datetime | None = None) -> bool:
    """Escribe los JSON solo si el contenido cambió. Devuelve True si hubo cambios."""
    data_dir = out / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    pub = _public(dataset)
    files = {
        "players.json": _dump(pub["players"]),
        "teams.json": _dump(pub["teams"]),
    }
    meta_path = data_dir / "meta.json"
    old_meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    old_meta_body = {k: v for k, v in old_meta.items() if k != "updatedAt"}

    changed = any(
        not (data_dir / name).exists() or (data_dir / name).read_text() != content
        for name, content in files.items()
    ) or old_meta_body != json.loads(_dump(pub["meta"]))

    if not changed:
        return False

    stamp = (now or datetime.now(timezone.utc)).strftime("%Y-%m-%dT%H:%M:%SZ")
    files["meta.json"] = _dump({"updatedAt": stamp, **pub["meta"]})
    # Escritura atómica fichero a fichero.
    for name, content in files.items():
        tmp = data_dir / f".{name}.tmp"
        tmp.write_text(content)
        tmp.replace(data_dir / name)
    return True


def download_images(dataset: dict[str, Any], out: Path, http: HttpFn = http_request) -> tuple[int, list[str]]:
    """Descarga fotos y logos que aún no existen. Devuelve (descargadas, fallidas)."""
    jobs: list[tuple[str, Path]] = []
    for t in dataset["teams"]:
        jobs.append((SM_FILES_LOGO + urllib.parse.quote(t["logoFile"]), out / t["logo"]))
    for p in dataset["players"]:
        if p["photoFile"]:
            jobs.append((SM_FILES_PLAYER + urllib.parse.quote(p["photoFile"]), out / p["photo"]))

    pending = [(url, dest) for url, dest in jobs if not (dest.exists() and dest.stat().st_size > 0)]

    def fetch(job: tuple[str, Path]) -> str | None:
        url, dest = job
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            body = http("GET", url, raw=True)
        except (urllib.error.HTTPError, UpdateError) as exc:
            return f"{dest.name}: {exc}"
        if not body:
            return f"{dest.name}: vacío"
        tmp = dest.with_name("." + dest.name + ".tmp")
        tmp.write_bytes(body)
        tmp.replace(dest)
        return None

    # Pocas conexiones simultáneas para no sobrecargar el servidor de la ACB.
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(fetch, pending))
    failed = [r for r in results if r]
    return len(pending) - len(failed), failed


# --------------------------------------------------------------------------- Main


def run(
    out: Path,
    env: dict[str, str],
    http: HttpFn = http_request,
    *,
    skip_images: bool = False,
    thresholds: dict[str, int] | None = None,
) -> dict[str, Any]:
    token = get_token(env, http)
    raw = fetch_raw(token, http)
    dataset = build_dataset(raw)
    validate(dataset, **(thresholds or {}))
    changed = write_outputs(dataset, out)
    downloaded, failed = (0, []) if skip_images else download_images(dataset, out, http)
    return {
        "players": len(dataset["players"]),
        "teams": len(dataset["teams"]),
        "journey": (dataset["meta"]["currentJourney"] or {}).get("number"),
        "dataChanged": changed,
        "imagesDownloaded": downloaded,
        "imagesFailed": failed,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=Path("public"), help="directorio de salida (por defecto ./public)")
    parser.add_argument("--skip-images", action="store_true", help="no descargar fotos ni logos")
    args = parser.parse_args(argv)

    try:
        summary = run(args.out, dict(os.environ), skip_images=args.skip_images)
    except UpdateError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        print("No se ha modificado ningún fichero.", file=sys.stderr)
        return 1

    print(
        f"OK: {summary['players']} jugadores, {summary['teams']} equipos, jornada {summary['journey']}. "
        f"Datos {'actualizados' if summary['dataChanged'] else 'sin cambios'}. "
        f"Imágenes nuevas: {summary['imagesDownloaded']}."
    )
    if summary["imagesFailed"]:
        print(f"AVISO: {len(summary['imagesFailed'])} imágenes no se pudieron descargar:", file=sys.stderr)
        for line in summary["imagesFailed"][:20]:
            print(f"  - {line}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
