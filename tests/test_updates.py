"""Background work: automatic updates and season stats, with the PUBG API mocked."""
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import app  # noqa: E402
from db import Database  # noqa: E402
from test_server import make_match  # noqa: E402


def stamp(**ago):
    return (datetime.now(timezone.utc) - timedelta(**ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


class BackgroundTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.tmp.cleanup)
        self.db = Database.in_dir(self.tmp.name)
        self.calls = []
        self.answers = {}
        self.sleeps = []
        for p in (mock.patch.object(app, "DB", self.db), mock.patch.object(app, "API_KEY", "k"),
                  mock.patch.object(app, "api_get", side_effect=self.api_get), mock.patch.object(app, "PREFETCHER", mock.Mock()),
                  mock.patch.object(app, "_sleep", side_effect=self.sleeps.append)):
            p.start()
            self.addCleanup(p.stop)

    def api_get(self, url, params=None):
        path = url.split("/shards/")[1]
        self.calls.append((path, params))
        if "/matches/" in path:
            mid = path.rsplit("/", 1)[1]
            if mid == "broken":
                raise app.PubgApiError("PUBG API error 500", 500)
            return make_match(mid)
        answer = self.answers.get(path)
        if isinstance(answer, Exception):
            raise answer
        return answer


class AutoUpdateTest(BackgroundTest):
    def setUp(self):
        super().setUp()
        self.updater = app.AutoUpdater(hours=3)
        for i in range(3):
            self.db.save_player(f"account.{i}", f"P{i}", "steam")
            self.db.set_auto_update(f"account.{i}", i < 2)

    def players(self, **matches):
        return {"data": [{"id": f"account.{k[1:]}", "relationships": {"matches": {"data": [{"id": m} for m in v]}}}
                         for k, v in matches.items()]}

    def by_id(self):
        return {p["account_id"]: p for p in self.db.tracked_players()}

    def set_time(self, account_id, value):
        with self.db.connect() as conn:
            conn.execute("UPDATE players SET updated_at = ? WHERE account_id = ?", (value, account_id))

    def test_stores_every_new_match_with_one_lookup(self):
        self.answers["steam/players"] = self.players(p0=["m1", "m2"], p1=["m2", "m3"])
        self.updater.update_due()
        lookups = [p for path, p in self.calls if path == "steam/players"]
        self.assertEqual(lookups, [{"filter[playerIds]": "account.0,account.1"}])
        self.assertEqual(sorted(p for p, _ in self.calls if "/matches/" in p),
                         ["steam/matches/m1", "steam/matches/m2", "steam/matches/m3"])
        self.assertEqual(self.db.counts()["matches"], 3)
        app.PREFETCHER.enqueue.assert_called_with(["m2", "m3"])
        self.assertTrue(self.by_id()["account.0"]["updated_at"])
        # Nothing is due right after an update
        self.calls.clear()
        self.updater.update_due()
        self.assertEqual(self.calls, [])

    def test_due_again_after_the_interval_or_on_request(self):
        self.answers["steam/players"] = self.players(p0=[], p1=[])
        self.set_time("account.0", stamp(hours=4))
        self.set_time("account.1", stamp(hours=1))
        self.updater.update_due()
        self.assertEqual(self.calls, [("steam/players", {"filter[playerIds]": "account.0"})])
        self.calls.clear()
        self.updater.refresh_now()
        self.updater.update_due()
        self.assertEqual(self.calls[0][1], {"filter[playerIds]": "account.0,account.1"})
        # The schedule can be switched off
        self.calls.clear()
        self.set_time("account.0", stamp(days=9))
        app.AutoUpdater(hours=0).update_due()
        self.assertEqual(self.calls, [])

    def test_failure_is_shown_and_retried_later(self):
        self.set_time("account.0", stamp(hours=5))
        before = self.by_id()["account.0"]["updated_at"]
        self.answers["steam/players"] = app.PubgApiError("PUBG API rejected the key (401).", 401)
        self.updater.update_due()
        p = self.by_id()["account.0"]
        self.assertEqual((p["updated_at"], p["update_error"]), (before, "PUBG API rejected the key (401)."))
        self.calls.clear()
        self.updater.update_due()
        self.assertEqual(self.calls, [])
        self.updater.retry_at = {k: datetime.now(timezone.utc) - timedelta(seconds=1) for k in self.updater.retry_at}
        self.answers["steam/players"] = self.players(p0=["m1"], p1=[])
        self.updater.update_due()
        self.assertIsNone(self.by_id()["account.0"]["update_error"])

    def test_broken_match_does_not_stop_the_others(self):
        self.answers["steam/players"] = self.players(p0=["broken", "m1"], p1=[])
        self.updater.update_due()
        self.assertTrue(self.db.has_match("m1"))
        self.assertIsNone(self.by_id()["account.0"]["update_error"])
        app.PREFETCHER.enqueue.assert_any_call(["m1"])

    def test_ten_players_per_lookup(self):
        for i in range(3, 14):
            self.db.save_player(f"account.{i}", f"P{i}", "steam")
            self.db.set_auto_update(f"account.{i}", True)
        self.answers["steam/players"] = self.players()
        self.updater.update_due()
        self.assertEqual([len(p["filter[playerIds]"].split(",")) for _, p in self.calls], [10, 3])


def season(n, current=False, off=False, prefix="division.bro.official.pc-2018-"):
    return {"type": "season", "id": f"{prefix}{n:02d}", "attributes": {"isCurrentSeason": current, "isOffseason": off}}


class SeasonTest(BackgroundTest):
    def setUp(self):
        super().setUp()
        self.db.save_player("account.0", "P0", "steam")
        self.answers["steam/seasons"] = {"data": [
            season(9, prefix="division.bro.official.2018-"), season(29), season(30), season(31, current=True), season(32)]}
        for n in (29, 30, 31):
            base = f"steam/players/account.0/seasons/division.bro.official.pc-2018-{n}"
            self.answers[base] = {"data": {"attributes": {"gameModeStats": {
                "squad-fpp": {"roundsPlayed": n, "wins": 1}, "solo": {"roundsPlayed": 0}}}}}
            self.answers[f"{base}/ranked"] = app.PubgApiError("Not found (404).", 404)
        self.loader = app.SeasonLoader()

    def load_all(self, count=6):
        first = self.loader.state("account.0", count)
        if self.loader.thread:
            self.loader.thread.join(5)
        return first, self.loader.state("account.0", count)

    def test_list_is_newest_first_without_future_and_old_seasons(self):
        self.assertEqual([(s["number"], s["current"]) for s in app.parse_seasons(self.answers["steam/seasons"])],
                         [(31, True), (30, False), (29, False)])
        self.assertEqual(app.parse_seasons({"data": [season(3, prefix="division.bro.official.playstation-")]})[0]["number"], 3)

    def test_loads_in_the_background_and_keeps_finished_seasons(self):
        first, done = self.load_all(2)
        self.assertEqual((first["pending"], first["total"], [s["stats"] for s in first["seasons"]]), (2, 3, [None, None]))
        self.assertEqual((done["pending"], done["error"]), (0, None))
        self.assertEqual(done["seasons"][0]["stats"], {"normal": {"squad-fpp": {"roundsPlayed": 31, "wins": 1}}, "ranked": {}})
        self.assertEqual([p.split("/")[-1] for p, _ in self.calls if "/players/" in p],
                         ["division.bro.official.pc-2018-31", "ranked", "division.bro.official.pc-2018-30", "ranked"])
        # An hour later only the current season is asked again
        with self.db.connect() as conn:
            conn.execute("UPDATE season_stats SET fetched_at = ?", (stamp(hours=2),))
        self.calls.clear()
        self.load_all(2)
        self.assertEqual({p.split("/")[4] for p, _ in self.calls if "/players/" in p}, {"division.bro.official.pc-2018-31"})

    def test_stays_below_the_request_limit(self):
        self.load_all(3)
        self.assertEqual(self.sleeps, [])  # six requests at once are fine
        self.loader._get("https://api.pubg.com/shards/steam/seasons")
        self.assertGreater(self.sleeps[0], 50)

    def test_error_is_reported_and_not_repeated_at_once(self):
        self.answers["steam/players/account.0/seasons/division.bro.official.pc-2018-31"] = app.PubgApiError("PUBG API rate limit reached (429).", 429)
        _, state = self.load_all()
        self.assertEqual((state["pending"], state["error"]), (0, "PUBG API rate limit reached (429)."))
        self.calls.clear()
        self.loader.state("account.0", 6)
        self.assertEqual(self.calls, [])

    def test_unknown_player(self):
        with self.assertRaises(app.NotFound):
            self.loader.state("account.nobody", 6)


if __name__ == "__main__":
    unittest.main()
