import copy
import io
import json
import sys
import urllib.error
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import update_data as ud  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
RAW_PLAYERS = json.loads((FIXTURES / "player.json").read_text())
RAW_COMPETITIONS = json.loads((FIXTURES / "competition.json").read_text())
CLASSIC = next(c for c in RAW_COMPETITIONS if c["idCompetition"] == 1)

# La fixture es una muestra (~54 jugadores): umbrales relajados para validar.
SMALL = dict(min_players=40, min_per_position=10, min_teams=16)


def http_error(url, code):
    return urllib.error.HTTPError(url, code, "err", {}, io.BytesIO(b""))


class FakeHttp:
    """Simula la API: rutas -> respuesta (o excepción). Registra las llamadas."""

    def __init__(self, routes):
        self.routes = routes
        self.calls = []

    def __call__(self, method, url, **kw):
        self.calls.append((method, url, kw))
        for prefix, resp in self.routes.items():
            if url.startswith(prefix):
                if isinstance(resp, Exception):
                    raise resp
                return resp(url, kw) if callable(resp) else copy.deepcopy(resp)
        raise AssertionError(f"Ruta no simulada: {method} {url}")


def api_routes(**extra):
    routes = {
        f"{ud.ACB_ID_API}/signIn": {"code": "abc-uuid", "email": "x"},
        f"{ud.SM_OAUTH}/open/accounttoken/getTokens": {"type": "Bearer", "jwt": "JWT123", "refresh": "R"},
        f"{ud.SM_API}/basic/player": RAW_PLAYERS,
        f"{ud.SM_API}/basic/competition": RAW_COMPETITIONS,
        ud.SM_FILES_LOGO: lambda url, kw: b"PNGDATA",
        ud.SM_FILES_PLAYER: lambda url, kw: b"JPGDATA",
    }
    routes.update(extra)
    return routes


@pytest.fixture
def dataset():
    return ud.build_dataset(ud.RawData(players=copy.deepcopy(RAW_PLAYERS), competition=copy.deepcopy(CLASSIC)))


# ------------------------------------------------------------------ login


def test_login_uses_acb_id_flow():
    http = FakeHttp(api_routes())
    assert ud.login("user@x.com", "pw", http) == "JWT123"
    (m1, u1, kw1), (m2, u2, kw2) = http.calls
    assert (m1, u1) == ("POST", f"{ud.ACB_ID_API}/signIn")
    assert kw1["form"] == {"username": "user@x.com", "password": "pw"}
    assert kw2["json_body"] == {"uuid": "abc-uuid", "deviceId": ""}


def test_login_falls_back_to_password_grant():
    http = FakeHttp(
        api_routes(
            **{
                f"{ud.ACB_ID_API}/signIn": http_error("u", 500),
                f"{ud.SM_OAUTH}/token/open": {"type": "Bearer", "jwt": "LEGACY"},
            }
        )
    )
    # http_error 500 se propaga como HTTPError en el fake (sin reintentos).
    assert ud.login("u", "p", http) == "LEGACY"
    grant = http.calls[-1][2]["json_body"]
    assert grant["grant_type"] == "password" and grant["username"] == "u"


def test_login_failure_reports_cause_without_leaking_password():
    http = FakeHttp(
        api_routes(
            **{
                f"{ud.ACB_ID_API}/signIn": http_error("u", 401),
                f"{ud.SM_OAUTH}/token/open": http_error("u", 400),
            }
        )
    )
    with pytest.raises(ud.AuthError) as exc:
        ud.login("u", "s3cr3t-pass", http)
    assert "incorrectos" in str(exc.value)
    assert "s3cr3t-pass" not in str(exc.value)


def test_login_missing_code_is_auth_error():
    http = FakeHttp(
        api_routes(
            **{
                f"{ud.ACB_ID_API}/signIn": {"unexpected": True},
                f"{ud.SM_OAUTH}/token/open": {"nojwt": 1},
            }
        )
    )
    with pytest.raises(ud.AuthError, match="code"):
        ud.login("u", "p", http)


def test_get_token_prefers_sm_token_and_strips_bearer():
    assert ud.get_token({"SM_TOKEN": "Bearer eyJabc"}, FakeHttp({})) == "eyJabc"


def test_get_token_requires_credentials():
    with pytest.raises(ud.AuthError, match="SM_USERNAME"):
        ud.get_token({}, FakeHttp({}))


# ------------------------------------------------------------------ fetch


def test_fetch_expired_token_is_auth_error():
    http = FakeHttp({f"{ud.SM_API}/basic/player": http_error("u", 401)})
    with pytest.raises(ud.AuthError, match="caducado"):
        ud.fetch_raw("old", http)


def test_fetch_picks_classic_competition():
    raw = ud.fetch_raw("t", FakeHttp(api_routes()))
    assert raw.competition["idCompetition"] == 1
    assert raw.competition["name"] == "SuperManager Clásico"


def test_fetch_rejects_non_list():
    http = FakeHttp(api_routes(**{f"{ud.SM_API}/basic/player": {"error": "x"}}))
    with pytest.raises(ud.ValidationError):
        ud.fetch_raw("t", http)


# ------------------------------------------------------------------ transform


def test_positions_and_licenses(dataset):
    players = dataset["players"]
    assert {p["position"] for p in players} == {"B", "A", "P"}
    guy = next(p for p in players if p["name"] == "Kyle Guy")
    assert guy["position"] == "A"
    assert guy["isExtraCommunity"] is True and guy["isNational"] is False
    assert guy["teamId"] == 3
    assert isinstance(guy["price"], int) and guy["price"] > 0
    assert guy["broker"] == {"keep": 20.6, "up15": 51.4, "down15": -10.3}
    assert guy["photo"].startswith("img/players/") and "photoFile" in guy


def test_next_match_and_last_points(dataset):
    guy = next(p for p in dataset["players"] if p["name"] == "Kyle Guy")
    assert guy["nextMatch"] == {"journey": 10, "opponentTeamId": 16, "isHome": False}
    assert [x["journey"] for x in guy["lastPoints"]] == [7, 8, 9]


def test_every_next_opponent_is_resolved(dataset):
    for p in dataset["players"]:
        if p["nextMatch"]:
            assert p["nextMatch"]["opponentTeamId"] is not None, p["name"]


def test_teams(dataset):
    teams = dataset["teams"]
    assert len(teams) == 18
    assert all(t["shortName"] and t["logo"].startswith("img/teams/") for t in teams)
    assert {p["teamId"] for p in dataset["players"]} <= {t["id"] for t in teams}


def test_meta_has_rules_and_journey(dataset):
    meta = dataset["meta"]
    assert meta["rules"]["changesPerJourney"] == 4
    assert meta["rules"]["squad"] == {"B": 2, "A": 4, "P": 4}
    assert meta["currentJourney"]["number"] == 10
    assert meta["currentJourney"]["matches"][0]["start"].endswith("Z")
    assert meta["nextJourney"]["number"] == 11


def test_unknown_position_fails():
    bad = copy.deepcopy(RAW_PLAYERS)
    bad[0]["position"] = 9
    with pytest.raises(ud.ValidationError, match="Posición"):
        ud.build_dataset(ud.RawData(players=bad, competition=CLASSIC))


def test_inactive_players_are_excluded():
    raw = copy.deepcopy(RAW_PLAYERS)
    raw[0]["isExitLeague"] = True
    ds = ud.build_dataset(ud.RawData(players=raw, competition=CLASSIC))
    assert raw[0]["idPlayer"] not in {p["id"] for p in ds["players"]}


def test_parse_dt():
    assert ud.parse_dt("20261205T170000+0000") == "2026-12-05T17:00:00Z"
    assert ud.parse_dt(None) is None


# ------------------------------------------------------------------ validate


def test_validate_ok_on_sample(dataset):
    ud.validate(dataset, **SMALL)


def test_validate_rejects_too_few_players(dataset):
    with pytest.raises(ud.ValidationError, match="jugadores"):
        ud.validate(dataset)  # umbrales reales (150) con una muestra de 54


def test_validate_rejects_bad_price(dataset):
    dataset["players"][0]["price"] = 0
    with pytest.raises(ud.ValidationError, match="precio"):
        ud.validate(dataset, **SMALL)


def test_validate_rejects_duplicates(dataset):
    dataset["players"].append(dict(dataset["players"][0]))
    with pytest.raises(ud.ValidationError, match="duplicados"):
        ud.validate(dataset, **SMALL)


# ------------------------------------------------------------------ write


def test_write_outputs_and_no_change_detection(tmp_path, dataset):
    t1 = datetime(2026, 12, 1, tzinfo=timezone.utc)
    assert ud.write_outputs(dataset, tmp_path, now=t1) is True
    players = json.loads((tmp_path / "data/players.json").read_text())
    meta = json.loads((tmp_path / "data/meta.json").read_text())
    assert meta["updatedAt"] == "2026-12-01T00:00:00Z"
    assert "photoFile" not in players[0]
    assert "logoFile" not in json.loads((tmp_path / "data/teams.json").read_text())[0]

    # Mismos datos -> no se toca nada (ni updatedAt).
    t2 = datetime(2026, 12, 2, tzinfo=timezone.utc)
    assert ud.write_outputs(dataset, tmp_path, now=t2) is False
    assert json.loads((tmp_path / "data/meta.json").read_text())["updatedAt"] == "2026-12-01T00:00:00Z"

    # Cambia un precio -> se reescribe.
    dataset["players"][0]["price"] += 1
    assert ud.write_outputs(dataset, tmp_path, now=t2) is True
    assert json.loads((tmp_path / "data/meta.json").read_text())["updatedAt"] == "2026-12-02T00:00:00Z"


def test_no_account_data_in_outputs(tmp_path, dataset):
    ud.write_outputs(dataset, tmp_path)
    blob = "".join(p.read_text() for p in (tmp_path / "data").glob("*.json"))
    for forbidden in ("idUserTeam", "username", "userAvatar", "amount", "idUser"):
        assert forbidden not in blob


def test_download_images_skips_existing(tmp_path, dataset):
    http = FakeHttp(api_routes())
    n, failed = ud.download_images(dataset, tmp_path, http)
    expected = len(dataset["teams"]) + sum(1 for p in dataset["players"] if p["photoFile"])
    assert n == expected and failed == []
    assert (tmp_path / dataset["players"][0]["photo"]).read_bytes() == b"JPGDATA"
    n2, _ = ud.download_images(dataset, tmp_path, http)
    assert n2 == 0


def test_download_images_reports_failures(tmp_path, dataset):
    http = FakeHttp(api_routes(**{ud.SM_FILES_PLAYER: http_error("u", 404)}))
    n, failed = ud.download_images(dataset, tmp_path, http)
    assert n == len(dataset["teams"]) and len(failed) > 0


# ------------------------------------------------------------------ end to end


def test_run_end_to_end_with_fake_api(tmp_path):
    http = FakeHttp(api_routes())
    summary = ud.run(tmp_path, {"SM_USERNAME": "u", "SM_PASSWORD": "p"}, http, thresholds=SMALL)
    assert summary["players"] == len(RAW_PLAYERS)
    assert summary["dataChanged"] is True
    assert (tmp_path / "data/players.json").exists()
    assert summary["imagesDownloaded"] > 0 and summary["imagesFailed"] == []
    # El token obtenido en el login se usa en las llamadas a la API.
    api_calls = [kw for m, u, kw in http.calls if u.startswith(ud.SM_API)]
    assert api_calls and all(kw["token"] == "JWT123" for kw in api_calls)


def test_run_failure_writes_nothing(tmp_path):
    http = FakeHttp(api_routes(**{f"{ud.SM_API}/basic/player": http_error("u", 401)}))
    with pytest.raises(ud.AuthError):
        ud.run(tmp_path, {"SM_TOKEN": "x"}, http)
    assert not (tmp_path / "data").exists()


def test_main_exit_code_on_failure(tmp_path, monkeypatch, capsys):
    monkeypatch.delenv("SM_TOKEN", raising=False)
    monkeypatch.delenv("SM_USERNAME", raising=False)
    monkeypatch.delenv("SM_PASSWORD", raising=False)
    assert ud.main(["--out", str(tmp_path)]) == 1
    assert "No se ha modificado" in capsys.readouterr().err

