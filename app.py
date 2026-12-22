import argparse
import gzip
import ipaddress
import json
import logging
import os
import queue
import re
import secrets
import sys
import threading
import time
import http.server
import socketserver
import webbrowser
from collections import OrderedDict, deque
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from urllib.parse import urlparse, parse_qs

import requests

import heatmap
from db import Database

BASE_DIR = Path(__file__).resolve().parent
# The packed .exe unpacks itself into a temporary folder: files to keep belong next to the .exe
FROZEN = bool(getattr(sys, "frozen", False))
HOME_DIR = Path(sys.executable).resolve().parent if FROZEN else BASE_DIR
MAPS_DIR = Path(os.environ.get("PUBG_TRACKER_MAPS_DIR") or HOME_DIR / "maps")
DATA_DIR = BASE_DIR / "data"
DEFAULT_STORAGE_DIR = HOME_DIR / "storage"

log = logging.getLogger("pubg-tracker")


def load_local_env() -> None:
    env_path = HOME_DIR / ".env"
    if not env_path.is_file():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() and key.strip() not in os.environ:
            os.environ[key.strip()] = value.strip().strip("\"'")


load_local_env()
API_KEY = os.environ.get("PUBG_API_KEY", "").strip()

PLATFORMS = {"steam", "kakao", "psn", "xbox", "stadia", "console"}
MAX_MATCHES = 20
MAX_BODY_BYTES = 16 * 1024
MAX_TELEMETRY_BYTES = 400 * 1024 * 1024
MAX_RETRY_WAIT = 60
MAX_PLAYERS_PER_LOOKUP = 10  # PUBG API limit for filter[playerIds]
UPDATE_RETRY_SECONDS = 15 * 60
DEFAULT_UPDATE_HOURS = 3.0
MAX_CLIENTS = 100
CLIENT_COOKIE = "pubg_tracker_client"
SEASON_REQUESTS_PER_MINUTE = 6  # leaves room for searches in the limit of 10 requests a minute
SEASON_REFRESH = timedelta(hours=1)
SEASON_LIST_REFRESH = timedelta(days=3)
REVIEW_SECONDS = 4  # longest time one /api/review request spends on reading telemetry

# PUBG nicknames are letters, digits, "-" and "_"; a comma would query several players at once
NICKNAME_RE = re.compile(r"^[\w.-]{2,64}$")
ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,128}$")  # match ids (UUIDs) and account ids (account.<hex>, ai.<n>)
MODE_RE = re.compile(r"^[a-z0-9-]{1,40}$")

MAP_NAMES = {
    "Baltic_Main": "Erangel", "Erangel_Main": "Erangel", "Desert_Main": "Miramar",
    "Savage_Main": "Sanhok", "Summerland_Main": "Karakin", "Chimera_Main": "Paramo",
    "Tiger_Main": "Taego", "Kiki_Main": "Deston", "Neon_Main": "Rondo",
    "DihorOtok_Main": "Vikendi", "Heaven_Main": "Haven", "Range_Main": "Camp Jackal",
}
# Telemetry map id -> image name in github.com/pubg/api-assets (Assets/Maps/<name>_{Low,High}_Res.png)
MAP_ASSETS = {
    "Baltic_Main": "Erangel_Main", "Erangel_Main": "Erangel_Main", "Desert_Main": "Miramar_Main",
    "Savage_Main": "Sanhok_Main", "Summerland_Main": "Karakin_Main", "Chimera_Main": "Paramo_Main",
    "Tiger_Main": "Taego_Main", "Kiki_Main": "Deston_Main", "Neon_Main": "Rondo_Main",
    "DihorOtok_Main": "Vikendi_Main", "Heaven_Main": "Haven_Main", "Range_Main": "Camp_Jackal_Main",
}
MAP_URLS = {
    # The low-res image lives in the git tree; the high-res one is stored in Git LFS.
    "low": "https://raw.githubusercontent.com/pubg/api-assets/master/Assets/Maps/{name}_Low_Res.png",
    "high": "https://media.githubusercontent.com/media/pubg/api-assets/master/Assets/Maps/{name}_High_Res.png",
}
# The detailed maps cut into small tiles (tools/make_tiles.py), published with the live demo
TILES_URL = "https://zerodaylight0.github.io/PUBG-tracker/tiles/{name}/{z}/{x}_{y}.webp"
TILE_RE = re.compile(r"^/tiles/(\w{1,40})/([1-4])/(\d{1,2})_(\d{1,2})\.webp$", re.ASCII)
TILE_RETRY_SECONDS = 600
TILE_ERRORS = {}  # map -> when its tiles were not available
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
API_BASE = "https://api.pubg.com/shards/{platform}"
# Only the official telemetry CDN may be downloaded (no other *.pubg.com host, no redirects)
TELEMETRY_HOSTS = frozenset({"telemetry-cdn.pubg.com"})

SESSION = requests.Session()
DB = None  # Database, opened in main() (tests set it directly)

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
ALLOWED_HOSTS = set(LOCAL_HOSTS)


class PubgApiError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status  # HTTP status of the PUBG API, if it answered


class NotFound(Exception):
    pass


class SearchResults:
    """Matches of the latest search of every browser, so that two people do not replace each other's list.

    A browser is recognised by a random cookie. Only the most recent clients are kept.
    """

    def __init__(self, max_clients=MAX_CLIENTS):
        self.max_clients = max_clients
        self.lock = threading.Lock()
        self.clients = OrderedDict()

    def get(self, client):
        with self.lock:
            if client not in self.clients:
                return []
            self.clients.move_to_end(client)
            return self.clients[client]

    def put(self, client, matches):
        """Returns the client id: a new one unless this server already knows the given one."""
        with self.lock:
            if client not in self.clients:
                client = secrets.token_urlsafe(18)
            self.clients[client] = matches
            self.clients.move_to_end(client)
            while len(self.clients) > self.max_clients:
                self.clients.popitem(last=False)
            return client


SEARCHES = SearchResults()


def get_db():
    if DB is None:
        raise RuntimeError("Database is not open")
    return DB


MAP_LOCKS = {}
MAP_LOCKS_GUARD = threading.Lock()
TELEMETRY_LOCKS = {}
TELEMETRY_LOCKS_GUARD = threading.Lock()


def _sleep(seconds):
    time.sleep(seconds)


def _retry_after(res):
    """Seconds to wait after a 429: Retry-After, else X-RateLimit-Reset (epoch seconds)."""
    try:
        wait = float(res.headers.get("Retry-After", "") or 0)
    except ValueError:
        wait = 0
    if not wait:
        try:
            wait = float(res.headers.get("X-RateLimit-Reset", "") or 0) - time.time()
        except ValueError:
            wait = 0
    return min(MAX_RETRY_WAIT, max(1.0, wait or 5.0))


def api_get(url, params=None, attempts=4):
    """GET from the PUBG API with retries for 429 (rate limit), 5xx and network errors.

    The key only goes into the Authorization header; it is never logged or put
    into an error message.
    """
    headers = {"Authorization": f"Bearer {API_KEY}", "Accept": "application/vnd.api+json"}
    res = None
    for attempt in range(attempts):
        last = attempt == attempts - 1
        try:
            res = SESSION.get(url, headers=headers, params=params, timeout=30)
        except requests.RequestException as e:
            if last:
                raise PubgApiError(f"Could not reach the PUBG API ({e.__class__.__name__})") from None
            _sleep(2 ** attempt)
            continue
        if res.status_code == 429 and not last:
            wait = _retry_after(res)
            log.info("PUBG API rate limit, retrying in %.0fs", wait)
            _sleep(wait)
            continue
        if res.status_code >= 500 and not last:
            _sleep(2 ** attempt)
            continue
        break
    if res.status_code == 401:
        raise PubgApiError("PUBG API rejected the key (401). Check PUBG_API_KEY.", 401)
    if res.status_code == 404:
        raise PubgApiError("Not found (404). Check the nickname (it is case-sensitive) and the platform.", 404)
    if res.status_code == 429:
        raise PubgApiError("PUBG API rate limit reached (429). Wait a minute and try again.", 429)
    if not res.ok:
        raise PubgApiError(f"PUBG API error {res.status_code}", res.status_code)
    return res.json()


def format_date(created_at):
    for fmt in ("%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S.%fZ"):
        try:
            return datetime.strptime(created_at, fmt).strftime("%d.%m %H:%M")
        except (TypeError, ValueError):
            continue
    return created_at or ""


def participant_stats(stats):
    def optional(key):
        value = stats.get(key)
        return None if value is None else int(value)

    return {
        "name": stats.get("name", ""),
        "kills": stats.get("kills", 0),
        "knocks": stats.get("DBNOs", 0),
        "assists": stats.get("assists", 0),
        "headshots": stats.get("headshotKills", 0),
        "damage": int(round(stats.get("damageDealt", 0))),
        "revives": stats.get("revives", 0),
        "longest": int(round(stats.get("longestKill", 0))),
        "survived": int(stats.get("timeSurvived", 0)),
        "rank": stats.get("winPlace", 0),
        "dist": int(stats.get("walkDistance", 0) + stats.get("rideDistance", 0) + stats.get("swimDistance", 0)),
        "heals": optional("heals"),
        "boosts": optional("boosts"),
        "weapons": optional("weaponsAcquired"),
        "streak": optional("killStreaks"),
        "roadkills": optional("roadKills"),
        "vehicles": optional("vehicleDestroys"),
        "walk": optional("walkDistance"),
        "ride": optional("rideDistance"),
        "swim": optional("swimDistance"),
    }


def build_lobby(participants, my_roster):
    """Every team of the match, best place first: the scoreboard of the whole lobby."""
    teams = {}
    for p in participants:
        teams.setdefault(p.get("roster_id") or p["account_id"], []).append(p)
    lobby = [{
        "rank": players[0]["rank"],
        "mine": bool(my_roster) and roster == my_roster,
        "players": [{"name": p["name"], "kills": p["kills"], "knocks": p["knocks"], "damage": p["damage"],
                     "survived": p["survived"], "bot": p["account_id"].startswith("ai.")}
                    for p in sorted(players, key=lambda p: (-p["kills"], -p["damage"], p["name"].lower()))],
    } for roster, players in teams.items()]
    lobby.sort(key=lambda t: (t["rank"], t["players"][0]["name"].lower()))
    return lobby


def normalize_match(match):
    """Flatten a /matches/{id} response into what the database stores (all participants)."""
    included = match.get("included", [])
    roster_of = {}
    for ro in included:
        if ro.get("type") == "roster":
            for ref in ro["relationships"]["participants"]["data"]:
                roster_of[ref["id"]] = ro["id"]
    participants = []
    for it in included:
        if it.get("type") != "participant":
            continue
        stats = it["attributes"]["stats"]
        row = participant_stats(stats)
        row["account_id"] = stats.get("playerId") or f"participant.{it['id']}"
        row["roster_id"] = roster_of.get(it["id"])
        participants.append(row)
    attrs = match["data"]["attributes"]
    return {
        "match_id": match["data"].get("id"),
        "map": attrs.get("mapName"),
        "mode": attrs.get("gameMode", ""),
        "created_at": attrs.get("createdAt"),
        "duration": attrs.get("duration", 0),
        "player_count": len(participants),
        "telemetry": next((it["attributes"]["URL"] for it in included if it.get("type") == "asset"), None),
        "participants": participants,
    }


def build_summary(match, account_id, searched_name):
    """What the UI needs for one player's squad, from a normalized match."""
    parts = match["participants"]
    me = next((p for p in parts if p["account_id"] == account_id), None)
    if me is None:
        raise PubgApiError("Player is missing from match roster")
    squad = [p for p in parts if me.get("roster_id") and p.get("roster_id") == me["roster_id"]] or [me]
    keys = ("name", "account_id") + tuple(k for k in participant_stats({}) if k != "name")
    team = [{k: p.get(k) for k in keys} for p in squad]
    my_name = me["name"] or searched_name
    # The searched player first, then teammates by kills
    team.sort(key=lambda t: (t["name"] != my_name, -t["kills"], t["name"].lower()))
    return {
        "match_id": match["match_id"],
        "account_id": account_id,
        "telemetry": match.get("telemetry"),
        "searched_nick": my_name,
        "team_stats": team,
        "map": match.get("map"),
        "map_name": MAP_NAMES.get(match.get("map"), match.get("map")),
        "mode": match.get("mode") or "",
        "duration": match.get("duration") or 0,
        "created_at": match.get("created_at"),
        "date": format_date(match.get("created_at")),
        "rank": me["rank"],
        "kills": me["kills"],
        "knocks": me["knocks"],
        "damage": me["damage"],
        "survived": me["survived"],
        "players": match.get("player_count") or len(parts),
        "lobby": build_lobby(parts, me.get("roster_id")),
    }


def summarize_match(match, player_id, searched_name):
    """Turn a /matches/{id} response into what the UI needs for one player's squad."""
    return build_summary(normalize_match(match), player_id, searched_name)


def validate_search(nickname, platform):
    if not nickname:
        return "Enter a player nickname"
    if not NICKNAME_RE.match(nickname):
        return "Invalid nickname (letters, digits, '-', '_' and '.' only)"
    if platform not in PLATFORMS:
        return "Unknown platform"
    return None


def load_matches(nickname, platform, count, db=None, prefetch=True):
    """Look the player up, then load their recent matches from the database or the API.

    Matches already stored are never downloaded again; new ones are stored.
    """
    db = db or get_db()
    base = API_BASE.format(platform=platform)
    r = api_get(f"{base}/players", params={"filter[playerNames]": nickname})
    if not r.get("data"):
        raise PubgApiError("Player not found")
    player = r["data"][0]
    pid = player["id"]
    name = player["attributes"].get("name", nickname)
    db.save_player(pid, name, platform)
    mids = [m["id"] for m in player["relationships"]["matches"]["data"][:count] if ID_RE.match(str(m.get("id", "")))]
    if not mids:
        raise PubgApiError("No matches in the last 14 days")

    def fetch(mid):
        return build_summary(db.get_match(mid) or fetch_match(mid, platform, db), pid, name)

    # Match objects are not rate limited, so they can be fetched in parallel
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda mid: _safe(fetch, mid), mids))
    matches = [m for m in results if m is not None]
    if not matches:
        raise PubgApiError("Could not load any match")
    if prefetch:
        PREFETCHER.enqueue(db.matches_without_telemetry([m["match_id"] for m in matches]))
    return matches


def fetch_match(match_id, platform, db):
    match = normalize_match(api_get(f"{API_BASE.format(platform=platform)}/matches/{match_id}"))
    db.save_match(match, platform)
    return match


def _safe(fn, arg):
    try:
        return fn(arg)
    except Exception as e:  # one broken match must not break the whole list
        log.warning("Skipping match %s: %s", arg, e.__class__.__name__ if not isinstance(e, PubgApiError) else e)
        return None


def is_allowed_telemetry_url(url):
    try:
        p = urlparse(url)
        port = p.port
    except (ValueError, TypeError):
        return False
    return (p.scheme == "https" and p.hostname in TELEMETRY_HOSTS and port in (None, 443)
            and not p.username and not p.password)


def download_telemetry(url):
    if not is_allowed_telemetry_url(url):
        raise PubgApiError("Telemetry URL is not on the official PUBG telemetry CDN")
    res = SESSION.get(url, timeout=(15, 300), stream=True, allow_redirects=False)
    try:
        if not res.ok or res.is_redirect:
            raise PubgApiError(f"Telemetry download failed ({res.status_code})")
        buf = bytearray()
        for chunk in res.iter_content(1 << 20):
            buf += chunk
            if len(buf) > MAX_TELEMETRY_BYTES:
                raise PubgApiError("Telemetry file is too large")
    finally:
        res.close()
    events = json.loads(bytes(buf))
    if not isinstance(events, list):
        raise PubgApiError("Unexpected telemetry format")
    return events


def ensure_telemetry(match_id, db=None):
    """gzip blob of the stored telemetry, downloading it once if it is not stored yet."""
    db = db or get_db()
    blob = db.get_telemetry_blob(match_id)
    if blob is not None:
        return blob
    with TELEMETRY_LOCKS_GUARD:
        lock = TELEMETRY_LOCKS.setdefault(match_id, threading.Lock())
    with lock:
        blob = db.get_telemetry_blob(match_id)  # another thread may have stored it meanwhile
        if blob is not None:
            return blob
        match = db.get_match(match_id)
        if match is None or not match.get("telemetry"):
            raise NotFound("Unknown match")
        db.save_telemetry(match_id, download_telemetry(match["telemetry"]))
        return db.get_telemetry_blob(match_id)


class TelemetryPrefetcher:
    """Downloads telemetry of newly stored matches in the background."""

    def __init__(self):
        self.queue = queue.Queue()
        self.pending = set()
        self.lock = threading.Lock()
        self.thread = None

    def enqueue(self, match_ids):
        with self.lock:
            for mid in match_ids:
                if mid not in self.pending:
                    self.pending.add(mid)
                    self.queue.put(mid)
            if self.pending and self.thread is None:
                self.thread = threading.Thread(target=self._run, name="telemetry-prefetch", daemon=True)
                self.thread.start()

    def _run(self):
        while True:
            try:
                mid = self.queue.get(timeout=5)
            except queue.Empty:
                # Decide to exit under the lock enqueue() uses, so a job added meanwhile is never stranded
                with self.lock:
                    if self.queue.empty():
                        self.thread = None
                        return
                continue
            try:
                ensure_telemetry(mid)
            except Exception as e:
                log.warning("Telemetry for %s not stored: %s", mid, e.__class__.__name__)
            finally:
                with self.lock:
                    self.pending.discard(mid)


PREFETCHER = TelemetryPrefetcher()


class AutoUpdater:
    """Stores new matches of the chosen players every few hours while the tracker is running.

    The PUBG API lists all matches of the last 14 days, so one update also closes the gap
    left by days when the computer was off.
    """

    def __init__(self, hours=DEFAULT_UPDATE_HOURS):
        self.hours = hours
        self.wake = threading.Event()
        self.run_lock = threading.Lock()
        self.retry_at = {}
        self.running = False

    def start(self):
        threading.Thread(target=self._run, name="auto-update", daemon=True).start()

    def _run(self):
        while True:
            try:
                self.update_due()
            except Exception:
                log.exception("Automatic update failed")
            self.wake.wait(60)
            self.wake.clear()

    def is_due(self, player, now):
        if self.retry_at.get(player["account_id"], now) > now:
            return False
        return _age(player["updated_at"]) >= timedelta(hours=self.hours)

    def refresh_now(self):
        """Forget the waiting times and update every chosen player in the background."""
        for p in get_db().tracked_players(auto_only=True):
            self.retry_at[p["account_id"]] = None
        self.running = True
        self.wake.set()

    def update_due(self, db=None):
        db = db or get_db()
        with self.run_lock:
            try:
                now = datetime.now(timezone.utc)
                due = {}
                for p in db.tracked_players(auto_only=True):
                    forced = p["account_id"] in self.retry_at and self.retry_at[p["account_id"]] is None
                    if API_KEY and (forced or (self.hours > 0 and self.is_due(p, now))):
                        self.retry_at.pop(p["account_id"], None)
                        due.setdefault(p["shard"], []).append(p)
                self.running = bool(due)
                for shard, players in due.items():
                    for i in range(0, len(players), MAX_PLAYERS_PER_LOOKUP):
                        self._update_players(shard, players[i:i + MAX_PLAYERS_PER_LOOKUP], db)
            finally:
                self.running = False

    def _fail(self, player, error, db):
        self.retry_at[player["account_id"]] = datetime.now(timezone.utc) + timedelta(seconds=UPDATE_RETRY_SECONDS)
        db.save_update(player["account_id"], str(error))
        log.warning("Automatic update of %s failed: %s", player["name"], error)

    def _update_players(self, shard, players, db):
        try:
            r = api_get(f"{API_BASE.format(platform=shard)}/players",
                        params={"filter[playerIds]": ",".join(p["account_id"] for p in players)})
            found = {d["id"]: [m["id"] for m in d["relationships"]["matches"]["data"] if ID_RE.match(str(m.get("id", "")))]
                     for d in r.get("data") or []}
        except PubgApiError as e:
            for p in players:
                self._fail(p, e, db)
            return
        except (KeyError, TypeError, ValueError):
            for p in players:
                self._fail(p, "Unexpected answer from the PUBG API", db)
            return
        for p in players:
            if p["account_id"] not in found:
                self._fail(p, "Player not found", db)
                continue
            listed = found[p["account_id"]]
            new = db.missing_matches(listed)
            with ThreadPoolExecutor(max_workers=4) as pool:
                stored = [m for m in pool.map(lambda mid: _safe(lambda x: fetch_match(x, shard, db), mid), new) if m]
            if new and not stored:
                self._fail(p, "Could not load any match", db)
                continue
            db.save_update(p["account_id"])
            # Also picks up telemetry that an earlier run could not finish
            have = set(listed) - set(db.missing_matches(listed))
            PREFETCHER.enqueue(db.matches_without_telemetry([m for m in listed if m in have]))
            if stored:
                log.info("Automatic update: %d new matches of %s", len(stored), p["name"])


UPDATER = AutoUpdater()


def auto_update_state():
    return {"hours": UPDATER.hours, "running": UPDATER.running, "players": get_db().tracked_players()}


def _age(timestamp):
    """Time since a database timestamp; a clock that was set back makes it look very old."""
    try:
        age = datetime.now(timezone.utc) - datetime.strptime(timestamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return timedelta.max
    return age if age >= timedelta(0) else timedelta.max


# division.bro.official.pc-2018-30, .playstation-30, .xbox-30, .console-30. Seasons of 2018 before
# that numbering are not comparable: they were counted per region.
SEASON_RE = re.compile(r"^division\.bro\.official\.(?:pc-2018|playstation|xbox|console)-(\d{1,3})$")


def parse_seasons(response):
    """Season list of the API -> [{"id", "number", "current"}], newest first, without future seasons."""
    out = []
    for item in response.get("data") or []:
        m = SEASON_RE.match(str(item.get("id", "")))
        attrs = item.get("attributes") or {}
        if m and not attrs.get("isOffseason"):
            out.append({"id": item["id"], "number": int(m.group(1)), "current": bool(attrs.get("isCurrentSeason"))})
    out.sort(key=lambda s: -s["number"])
    current = next((i for i, s in enumerate(out) if s["current"]), 0)
    return out[current:]


def played_modes(response, key):
    modes = ((response.get("data") or {}).get("attributes") or {}).get(key) or {}
    return {mode: stats for mode, stats in modes.items()
            if isinstance(stats, dict) and (stats.get("roundsPlayed") or 0) > 0}


class SeasonLoader:
    """Loads official season stats in the background, without using up the request limit."""

    def __init__(self, per_minute=SEASON_REQUESTS_PER_MINUTE):
        self.sent = deque(maxlen=per_minute)  # times of the latest requests
        self.lock = threading.Lock()
        self.jobs = OrderedDict()  # (account_id, season_id) -> (shard, is_current)
        self.errors = {}  # account_id -> (message, monotonic time)
        self.thread = None

    def state(self, account_id, count, db=None):
        """Season stats known so far. Whatever is missing is queued."""
        db = db or get_db()
        shard = db.shard_of(account_id)
        if shard is None:
            raise NotFound("Player not found")
        cached = db.get_season_list(shard)
        if (cached is None or _age(cached[1]) > SEASON_LIST_REFRESH) and API_KEY:
            try:
                seasons = parse_seasons(api_get(f"{API_BASE.format(platform=shard)}/seasons"))
                db.save_season_list(shard, seasons)
            except PubgApiError:
                if cached is None:
                    raise
                seasons = cached[0]
        elif cached is None:
            raise PubgApiError("PUBG_API_KEY is not configured")
        else:
            seasons = cached[0]
        stats, out, wanted = db.get_season_stats(account_id), [], []
        for s in seasons[:count]:
            known = stats.get(s["id"])
            if known is None or (not known["is_final"] and (not s["current"] or _age(known["fetched_at"]) > SEASON_REFRESH)):
                wanted.append(s)
            out.append({"number": s["number"], "current": s["current"], "stats": known and known["data"]})
        error = self._enqueue(account_id, shard, wanted)
        return {"seasons": out, "total": len(seasons), "pending": 0 if error else len(wanted), "error": error}

    def _enqueue(self, account_id, shard, wanted):
        """Returns the error of the last minute instead of trying again at once."""
        if not wanted:
            return None
        if not API_KEY:
            return "PUBG_API_KEY is not configured"
        with self.lock:
            error = self.errors.get(account_id)
            if error and time.monotonic() - error[1] < 60:
                return error[0]
            self.errors.pop(account_id, None)
            for s in wanted:
                self.jobs.setdefault((account_id, s["id"]), (shard, s["current"]))
            if self.thread is None:
                self.thread = threading.Thread(target=self._run, name="season-stats", daemon=True)
                self.thread.start()
        return None

    def _run(self):
        while True:
            with self.lock:
                if not self.jobs:
                    self.thread = None
                    return
                key, (shard, current) = next(iter(self.jobs.items()))
            account_id, season_id = key
            try:
                self.load(account_id, season_id, shard, current)
                with self.lock:
                    self.jobs.pop(key, None)
            except Exception as e:
                message = str(e) if isinstance(e, PubgApiError) else "Could not load the season stats"
                log.warning("Season stats not loaded: %s", message)
                with self.lock:
                    self.errors[account_id] = (message, time.monotonic())
                    for k in [k for k in self.jobs if k[0] == account_id]:
                        del self.jobs[k]

    def _get(self, url):
        if len(self.sent) == self.sent.maxlen:
            _sleep(max(0.0, 60 - (time.monotonic() - self.sent[0])))
        self.sent.append(time.monotonic())
        return api_get(url)

    def load(self, account_id, season_id, shard, current, db=None):
        base = f"{API_BASE.format(platform=shard)}/players/{account_id}/seasons/{season_id}"
        data = {}
        for name, url, key in (("normal", base, "gameModeStats"), ("ranked", f"{base}/ranked", "rankedGameModeStats")):
            try:
                data[name] = played_modes(self._get(url), key)
            except PubgApiError as e:
                if e.status not in (400, 404):  # no such stats: ranked play started later than seasons
                    raise
                data[name] = {}
        (db or get_db()).save_season_stats(account_id, season_id, data, is_final=not current)


SEASONS = SeasonLoader()


def review_for(account_id, map_id, db=None, limit=300, seconds=REVIEW_SECONDS):
    """Where the squads of a player landed and died in every stored match on a map, with their results.

    Reading telemetry takes time, so one call works for a few seconds at most: "pending" says how
    many matches are left for the next call. Everything read is cached in the database.
    """
    db = db or get_db()
    rows = db.player_matches_on_map(account_id, map_id)[:limit]
    deadline = time.monotonic() + seconds
    matches, missing, pending, read = [], [], 0, 0
    for match_id, has_telemetry, _ in rows:
        if not has_telemetry:
            missing.append(match_id)
            continue
        match = db.get_match(match_id)
        me = next(p for p in match["participants"] if p["account_id"] == account_id)
        squad = [p for p in match["participants"] if me["roster_id"] and p["roster_id"] == me["roster_id"]] or [me]
        points = {p["account_id"]: db.get_heat_points(match_id, p["account_id"]) for p in squad}
        if any(v is None for v in points.values()):
            if read and time.monotonic() > deadline:  # always read one, so that every call gets further
                pending += 1
                continue
            read += 1
            events = db.get_telemetry(match_id)
            for p in squad:
                if points[p["account_id"]] is None:
                    found = heatmap.extract_points(events, {"account_id": p["account_id"], "name": p["name"]})
                    points[p["account_id"]] = found
                    db.save_heat_points(match_id, p["account_id"], found)
        matches.append({
            "match_id": match_id, "rank": me["rank"],
            "team": [{"name": p["name"], "account_id": p["account_id"], "kills": p["kills"], "damage": p["damage"],
                      "survived": p["survived"],
                      "landing": next(iter(points[p["account_id"]]["landing"]), None),
                      # The last death counts: some modes let players come back
                      "death": next(reversed(points[p["account_id"]]["deaths"]), None)} for p in squad],
        })
    if missing:
        PREFETCHER.enqueue(missing)
    return {"map": map_id, "account_id": account_id, "stored_matches": len(rows), "missing_telemetry": len(missing),
            "pending": pending, "matches": matches}


def heatmap_for(account_id, map_id, db=None, limit=300):
    """Heatmap layers of one player across every stored match on a map."""
    db = db or get_db()
    rows = db.player_matches_on_map(account_id, map_id)[:limit]
    layers = {layer: [] for layer in heatmap.LAYERS}
    used, missing = 0, []
    for match_id, has_telemetry, name in rows:
        if not has_telemetry:
            missing.append(match_id)
            continue
        points = db.get_heat_points(match_id, account_id)
        if points is None:
            points = heatmap.extract_points(db.get_telemetry(match_id), {"account_id": account_id, "name": name})
            db.save_heat_points(match_id, account_id, points)
        heatmap.merge(layers, points)
        used += 1
    if missing:
        PREFETCHER.enqueue(missing)
    return {"map": map_id, "account_id": account_id, "matches": used, "stored_matches": len(rows),
            "missing_telemetry": len(missing), "layers": layers}


def get_map_image(map_id, quality):
    """Return PNG bytes for a map, downloading and caching it in maps/ on first use."""
    name = MAP_ASSETS.get(map_id)
    if not name or quality not in MAP_URLS:
        return None
    local = MAPS_DIR / (f"{map_id}.png" if quality == "high" else f"{map_id}_low.png")
    with MAP_LOCKS_GUARD:
        lock = MAP_LOCKS.setdefault(str(local), threading.Lock())
    with lock:
        if local.exists():
            content = local.read_bytes()
            if content.startswith(PNG_MAGIC):
                return content
            local.unlink()  # broken cache (e.g. a saved 404 page)
        res = SESSION.get(MAP_URLS[quality].format(name=name), timeout=600)
        if not res.ok or not res.content.startswith(PNG_MAGIC):
            return None
        MAPS_DIR.mkdir(parents=True, exist_ok=True)
        tmp = local.with_suffix(".tmp")
        tmp.write_bytes(res.content)
        tmp.replace(local)
        return res.content


def get_map_tile(name, z, x, y):
    """Return a WebP tile of the detailed map, cached in maps/tiles/ on first use."""
    if name not in MAP_ASSETS.values() or max(x, y) >= 2 ** z:
        return None
    local = MAPS_DIR / "tiles" / name / str(z) / f"{x}_{y}.webp"
    if local.exists():
        return local.read_bytes()
    if time.monotonic() - TILE_ERRORS.get(name, float("-inf")) < TILE_RETRY_SECONDS:
        return None
    try:
        res = SESSION.get(TILES_URL.format(name=name, z=z, x=x, y=y), timeout=15)
    except requests.RequestException:
        res = None
    if res is None or not res.ok or res.content[8:12] != b"WEBP":
        TILE_ERRORS[name] = time.monotonic()
        return None
    local.parent.mkdir(parents=True, exist_ok=True)
    tmp = local.with_suffix(f".{threading.get_ident()}.tmp")
    tmp.write_bytes(res.content)
    tmp.replace(local)
    return res.content


def load_dictionaries():
    out = {}
    for key in ("damageCauserName", "damageTypeCategory"):
        try:
            out[key] = json.loads((DATA_DIR / f"{key}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            out[key] = {}
    return out


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    # On Windows SO_REUSEADDR lets a second copy silently share the port
    allow_reuse_address = os.name != "nt"


STATIC_FILES = {
    "/start": ("start.html", "text/html; charset=utf-8"),
    "/start.html": ("start.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.css": ("app.css", "text/css; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
    **{f"/{name}.js": (f"{name}.js", "application/javascript; charset=utf-8")
       for name in ("telemetry", "pubg-data", "heatmap", "replay", "stats", "i18n", "app", "start",
                    "review", "review-view", "compare", "compare-view", "stats-view", "seasons", "ui",
                    "tiles")},
    **{f"/fonts/{name}.woff2": (f"fonts/{name}.woff2", "font/woff2")
       for name in ("rubik-latin", "rubik-cyrillic")},
}
# The demo and the browser mode read maps and telemetry straight from PUBG / GitHub
CONTENT_SECURITY_POLICY = "; ".join((
    "default-src 'self'",
    "img-src 'self' data: https://raw.githubusercontent.com https://media.githubusercontent.com",
    "connect-src 'self' https://api.pubg.com https://telemetry-cdn.pubg.com",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
))
# Bundled JSON (dictionaries and demo matches) served as-is: /data/<name>.json, /demo/<name>.json
STATIC_DIRS = ("data", "demo")


def static_json_path(url_path):
    parts = url_path.strip("/").split("/")
    if len(parts) != 2 or parts[0] not in STATIC_DIRS:
        return None
    name = parts[1]
    if not name.endswith(".json") or not all(c.isalnum() or c in "-_." for c in name) or name.startswith("."):
        return None
    path = BASE_DIR / parts[0] / name
    return path if path.is_file() else None


def _host_only(value):
    """'example.com:8000' / '[::1]:8000' -> host name in lower case."""
    value = (value or "").strip().lower()
    if value.startswith("["):
        return value[1:value.find("]")] if "]" in value else ""
    return value.rsplit(":", 1)[0] if value.count(":") == 1 else value


def is_allowed_host(host_header):
    if "*" in ALLOWED_HOSTS:
        return True
    return _host_only(host_header) in ALLOWED_HOSTS


class HttpError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def _param(query, name, default=""):
    return query.get(name, [default])[0].strip()


def _id_param(query, name, required=True):
    value = _param(query, name)
    if not value and not required:
        return None
    if not ID_RE.match(value):
        raise HttpError(400, f"Invalid {name}")
    return value


def _int_param(query, name, default, lo, hi):
    try:
        return max(lo, min(hi, int(_param(query, name, str(default)))))
    except ValueError:
        raise HttpError(400, f"Invalid {name}") from None


def _check_map(map_id):
    """Known maps, plus maps newer than this app that already have stored matches."""
    if map_id not in MAP_NAMES and not get_db().has_map(map_id):
        raise HttpError(400, "Invalid map")


class PubgProxyHandler(http.server.BaseHTTPRequestHandler):
    server_version = "PUBGTracker"
    sys_version = ""

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def _client(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get(CLIENT_COOKIE)
        except CookieError:
            return None
        return cookie.value if cookie else None

    def _check_host(self):
        # Blocks DNS rebinding: another website resolving its name to 127.0.0.1
        if not is_allowed_host(self.headers.get("Host")):
            self.send_error(403, "Host not allowed")
            return False
        return True

    def do_GET(self):
        if not self._check_host():
            return
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)
        try:
            self._route_get(parsed.path, query)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except HttpError as e:
            self._send_json({"error": str(e)}, status=e.status)
        except NotFound as e:
            self._send_json({"error": str(e)}, status=404)
        except PubgApiError as e:
            self._send_json({"error": str(e)}, status=502)
        except requests.RequestException as e:
            self._send_json({"error": f"Upstream error: {e.__class__.__name__}"}, status=502)
        except Exception:
            log.exception("Request failed: %s", parsed.path)
            self._send_json({"error": "Internal error"}, status=500)

    def _route_get(self, path, query):
        if path == "/matches_list":
            self._send_json([
                {"id": i + 1, "match_id": m["match_id"], "map": m["map_name"], "map_id": m["map"], "mode": m["mode"],
                 "created_at": m["created_at"], "date": m["date"], "rank": m["rank"], "kills": m["kills"], "knocks": m["knocks"],
                 "damage": m["damage"], "survived": m["survived"]}
                for i, m in enumerate(SEARCHES.get(self._client()))
            ])
        elif path == "/match_meta":
            if "match_id" in query:
                match_id, account_id = _id_param(query, "match_id"), _id_param(query, "account_id")
                match = get_db().get_match(match_id)
                if match is None:
                    raise NotFound("Match is not stored")
                try:
                    self._send_json(build_summary(match, account_id, ""))
                except PubgApiError:
                    raise NotFound("Player is not in this match") from None
                return
            idx = _int_param(query, "i", 0, -1, 10 ** 6) - 1
            matches = SEARCHES.get(self._client())
            meta = matches[idx] if 0 <= idx < len(matches) else None
            if meta is None:
                raise NotFound("Match not found")
            self._send_json(meta)
        elif path == "/fetch_telemetry":
            blob = ensure_telemetry(_id_param(query, "match_id"))
            if "gzip" in self.headers.get("Accept-Encoding", ""):
                self._send_raw(blob, "application/json", encoding="gzip")
            else:
                self._send_raw(gzip.decompress(blob), "application/json")
        elif path == "/api/history":
            mode = _param(query, "mode")
            map_id = _param(query, "map")
            if mode and not MODE_RE.match(mode):
                raise HttpError(400, "Invalid mode")
            if map_id:
                _check_map(map_id)
            player = _param(query, "player")
            if player and not (ID_RE.match(player) or NICKNAME_RE.match(player)):
                raise HttpError(400, "Invalid player")
            page = _int_param(query, "page", 1, 1, 10 ** 6)
            per_page = _int_param(query, "per_page", 20, 1, 100)
            data = get_db().list_history(player or None, map_id or None, mode or None, page, per_page)
            for it in data["items"]:
                it["map_name"] = MAP_NAMES.get(it["map_id"], it["map_id"])
                it["date"] = format_date(it["created_at"])
                it["has_telemetry"] = bool(it["has_telemetry"])
            self._send_json(data)
        elif path == "/api/history/filters":
            data = get_db().history_filters()
            data["maps"] = [{"id": m, "name": MAP_NAMES.get(m, m)} for m in data["maps"]]
            data["counts"] = get_db().counts()
            self._send_json(data)
        elif path == "/api/player_matches":
            rows = get_db().player_matches(_id_param(query, "account_id"))
            for row in rows:
                row["map_name"] = MAP_NAMES.get(row["map"], row["map"])
                row["date"] = format_date(row["created_at"])
            self._send_json(rows)
        elif path == "/api/auto_update":
            self._send_json(auto_update_state())
        elif path == "/api/seasons":
            self._send_json(SEASONS.state(_id_param(query, "account_id"), _int_param(query, "count", 6, 1, 60)))
        elif path == "/api/review":
            map_id = _param(query, "map")
            _check_map(map_id)
            self._send_json(review_for(_id_param(query, "account_id"), map_id))
        elif path == "/api/heatmap":
            map_id = _param(query, "map")
            _check_map(map_id)
            self._send_json(heatmap_for(_id_param(query, "account_id"), map_id))
        elif path == "/fetch_image":
            content = get_map_image(_param(query, "map_id"), _param(query, "q", "high"))
            if content is None:
                raise NotFound("Map image not available")
            self._send_raw(content, "image/png", cache=True)
        elif TILE_RE.match(path):
            name, z, x, y = TILE_RE.match(path).groups()
            content = get_map_tile(name, int(z), int(x), int(y))
            if content is None:
                raise NotFound("Map tile not available")
            self._send_raw(content, "image/webp", cache=True)
        elif path == "/dictionaries":
            self._send_json(load_dictionaries())
        elif path == "/mode":
            self._send_json({"mode": "server", "api_key": bool(API_KEY), "stored": get_db().counts()})
        elif static_json_path(path):
            self._send_raw(static_json_path(path).read_bytes(), "application/json")
        elif path in STATIC_FILES:
            fname, ctype = STATIC_FILES[path]
            self._send_file(fname, ctype)
        elif path in ("/", "/index"):
            if not SEARCHES.get(self._client()):
                self.send_response(302)
                self.send_header("Location", "/start")
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                self._send_file("index.html", "text/html; charset=utf-8")
        else:
            raise NotFound("Not found")

    def do_POST(self):
        if not self._check_host():
            return
        if self.path not in ("/start_analysis", "/api/auto_update", "/api/auto_update/now"):
            self.send_error(404)
            return
        # CSRF: a cross-site page cannot send application/json without a CORS preflight,
        # and a browser always sends Origin on cross-site POSTs.
        origin = self.headers.get("Origin")
        if origin and not is_allowed_host(urlparse(origin).netloc):
            self._send_json({"success": False, "error": "Cross-origin request blocked"}, status=403)
            return
        if not self.headers.get("Content-Type", "").lower().startswith("application/json"):
            self._send_json({"success": False, "error": "Expected application/json"}, status=415)
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
        except ValueError:
            length = -1
        if not 0 <= length <= MAX_BODY_BYTES:
            self._send_json({"success": False, "error": "Invalid request"}, status=400)
            return
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            self._send_json({"success": False, "error": "Invalid request"}, status=400)
            return
        if self.path == "/api/auto_update":
            account_id = str(body.get("account_id", ""))
            if not ID_RE.match(account_id) or not isinstance(body.get("on"), bool):
                self._send_json({"success": False, "error": "Invalid request"}, status=400)
            elif not get_db().set_auto_update(account_id, body["on"]):
                self._send_json({"success": False, "error": "Player not found"}, status=404)
            else:
                UPDATER.wake.set()
                self._send_json(dict(auto_update_state(), success=True))
            return
        if not API_KEY:
            self._send_json({"success": False, "error": "PUBG_API_KEY is not configured"})
            return
        if self.path == "/api/auto_update/now":
            UPDATER.refresh_now()
            self._send_json(dict(auto_update_state(), success=True))
            return

        nickname = str(body.get("nickname", "")).strip()
        platform = str(body.get("platform", "steam")).strip().lower()
        try:
            count = max(1, min(MAX_MATCHES, int(body.get("count", 5))))
        except (TypeError, ValueError):
            count = 5
        error = validate_search(nickname, platform)
        if error:
            self._send_json({"success": False, "error": error})
            return

        try:
            matches = load_matches(nickname, platform, count)
        except PubgApiError as e:
            self._send_json({"success": False, "error": str(e)})
            return
        except requests.RequestException as e:
            self._send_json({"success": False, "error": f"Network error: {e.__class__.__name__}"})
            return
        except Exception:
            log.exception("Search failed")
            self._send_json({"success": False, "error": "Unexpected error, see the server log"})
            return

        if body.get("auto_update") is True:
            get_db().set_auto_update(matches[0]["account_id"], True)
            UPDATER.wake.set()
        known = self._client()
        client = SEARCHES.put(known, matches)
        headers = {} if client == known else {
            "Set-Cookie": f"{CLIENT_COOKIE}={client}; Path=/; HttpOnly; SameSite=Strict"}
        self._send_json({"success": True, "matches": len(matches)}, headers=headers)

    def _send_file(self, fname, ctype):
        try:
            content = (BASE_DIR / fname).read_bytes()
        except OSError:
            self.send_error(404)
            return
        self._send_raw(content, ctype)

    def _send_json(self, data, status=200, headers=None):
        self._send_raw(json.dumps(data).encode(), "application/json", status=status, headers=headers)

    def _send_raw(self, content, ctype, cache=False, status=200, encoding=None, headers=None):
        self.send_response(status)
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.send_header("Content-Type", ctype)
        if encoding:
            self.send_header("Content-Encoding", encoding)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "max-age=86400" if cache else "no-store")
        self.end_headers()
        self.wfile.write(content)

    def log_message(self, *args):
        return


def _is_loopback(host):
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _env_hours():
    try:
        return float(os.environ.get("PUBG_TRACKER_UPDATE_HOURS") or DEFAULT_UPDATE_HOURS)
    except ValueError:
        return DEFAULT_UPDATE_HOURS


def ask_for_key():
    """First start of the .exe: there is no console to set a variable in, so ask and remember the key."""
    print("PUBG Tracker needs a free PUBG API key from https://developer.pubg.com/")
    try:
        key = input("Paste the key and press Enter (or just press Enter to skip): ").strip()
    except EOFError:
        return ""
    if key:
        with open(HOME_DIR / ".env", "a", encoding="utf-8") as f:
            f.write(f"\nPUBG_API_KEY={key}\n")
    return key


def parse_args(argv=None):
    env = os.environ
    p = argparse.ArgumentParser(description="PUBG Tracker local server")
    p.add_argument("--host", default=env.get("PUBG_TRACKER_HOST", "127.0.0.1"),
                   help="address to listen on (default 127.0.0.1, local only)")
    p.add_argument("--port", type=int, default=int(env.get("PORT", "8000") or 8000))
    p.add_argument("--data-dir", default=env.get("PUBG_TRACKER_DATA_DIR") or str(DEFAULT_STORAGE_DIR),
                   help="where the match database is stored (default ./storage)")
    p.add_argument("--update-hours", type=float, default=_env_hours(),
                   help="how often new matches of the chosen players are stored (default 3, 0 turns it off)")
    p.add_argument("--no-browser", action="store_true",
                   default=env.get("PUBG_TRACKER_NO_BROWSER", "").lower() in ("1", "true", "yes"),
                   help="do not open a browser window")
    return p.parse_args(argv)


def main(argv=None):
    global DB, API_KEY
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    args = parse_args(argv)
    if FROZEN and not API_KEY and sys.stdin and sys.stdin.isatty():
        API_KEY = ask_for_key()
    data_dir = Path(args.data_dir).expanduser().resolve()
    DB = Database.in_dir(data_dir)
    counts = DB.counts()
    log.info("Match database: %s (%d matches, %d with telemetry)", DB.path, counts["matches"], counts["telemetry"])

    extra = {h.strip().lower() for h in os.environ.get("PUBG_TRACKER_ALLOWED_HOSTS", "").split(",") if h.strip()}
    ALLOWED_HOSTS.update(extra)
    if not _is_loopback(args.host):
        ALLOWED_HOSTS.add(args.host.lower())
        log.warning("Listening on %s: the tracker has no login, anyone who can reach this port can use it. "
                    "Add your server name to PUBG_TRACKER_ALLOWED_HOSTS.", args.host)

    try:
        server = ThreadingHTTPServer((args.host, args.port), PubgProxyHandler)
    except OSError as e:
        log.error("Cannot listen on port %d (%s). Is PUBG Tracker already running? "
                  "Try another port: --port %d", args.port, e.strerror or e, args.port + 1)
        raise SystemExit(1) from None
    url = f"http://localhost:{args.port}"
    log.info("PUBG Tracker is running at %s", url)
    if not API_KEY:
        log.warning("Warning: PUBG_API_KEY is not set (environment or .env file)")
    threading.Thread(target=server.serve_forever, daemon=True).start()
    UPDATER.hours = args.update_hours
    UPDATER.start()
    if not args.no_browser and _is_loopback(args.host):
        webbrowser.open(f"{url}/start")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        server.shutdown()
        log.info("\nServer stopped")


if __name__ == "__main__":
    main()
