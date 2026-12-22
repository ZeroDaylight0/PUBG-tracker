"""HTTP endpoints of the local server, with the PUBG API mocked."""
import copy
import gzip
import http.client
import json
import re
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import app  # noqa: E402
import heatmap  # noqa: E402
from db import Database  # noqa: E402

FIXTURES = Path(__file__).resolve().parent / "fixtures"
TELEMETRY = json.loads((FIXTURES / "telemetry_v2.json").read_text(encoding="utf-8"))
SECRET = "test-secret-key-0123456789"


def make_match(match_id, map_name="Baltic_Main"):
    match = json.loads((FIXTURES / "match.json").read_text(encoding="utf-8"))
    match["data"]["id"] = match_id
    match["data"]["attributes"]["mapName"] = map_name
    for it in match["included"]:
        if it["type"] == "asset":
            it["attributes"]["URL"] = f"https://telemetry-cdn.pubg.com/bluehole-pubg/steam/{match_id}.json"
        if it["type"] == "participant" and it["attributes"]["stats"]["playerId"] == "account.a":
            it["attributes"]["stats"]["name"] = "Alpha"
    return match


class FakePubg:
    """Stands in for api.pubg.com and the telemetry CDN."""

    def __init__(self, match_ids):
        self.match_ids = list(match_ids)
        self.calls = []
        self.telemetry_calls = []
        self.lock = threading.Lock()

    def api_get(self, url, params=None):
        with self.lock:
            self.calls.append(url)
        if url.endswith("/players"):
            return {"data": [{"id": "account.a", "attributes": {"name": "Alpha"},
                              "relationships": {"matches": {"data": [{"id": m} for m in self.match_ids]}}}]}
        mid = url.rsplit("/", 1)[1]
        return make_match(mid, "Desert_Main" if mid.endswith("d") else "Baltic_Main")

    def session_get(self, url, **kwargs):
        with self.lock:
            self.telemetry_calls.append(url)
        # The telemetry belongs to "Alpha"; give it the account id used by the match
        events = copy.deepcopy(TELEMETRY)
        for ev in events:
            for k in ("character", "attacker", "victim", "killer", "finisher", "dBNOMaker"):
                if isinstance(ev.get(k), dict) and ev[k].get("accountId") == "acc_Alpha":
                    ev[k]["accountId"] = "account.a"
        body = json.dumps(events).encode()
        res = mock.Mock(ok=True, status_code=200, is_redirect=False)
        res.iter_content.return_value = [body[i:i + 4096] for i in range(0, len(body), 4096)]
        return res

    def player_lookups(self):
        return sum(1 for c in self.calls if c.endswith("/players"))

    def match_fetches(self):
        return [c.rsplit("/", 1)[1] for c in self.calls if "/matches/" in c]


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.db = Database.in_dir(self.tmp.name)
        self.fake = FakePubg(["m1", "m2", "m3d"])
        self.jar = {}
        patches = [
            mock.patch.object(app, "DB", self.db),
            mock.patch.object(app, "API_KEY", SECRET),
            mock.patch.object(app, "api_get", side_effect=self.fake.api_get),
            mock.patch.object(app.SESSION, "get", side_effect=self.fake.session_get),
            mock.patch.object(app, "SEARCHES", app.SearchResults()),
            mock.patch.object(app, "PREFETCHER", mock.Mock()),
            mock.patch.object(app, "UPDATER", app.AutoUpdater()),
            mock.patch.object(app, "SEASONS", app.SeasonLoader()),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.server = app.ThreadingHTTPServer(("127.0.0.1", 0), app.PubgProxyHandler)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def request(self, method, path, body=None, headers=None, jar=None):
        jar = self.jar if jar is None else jar  # one browser unless a test brings its own cookies
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        h = {"Host": f"127.0.0.1:{self.port}"}
        if body is not None:
            body = json.dumps(body).encode() if not isinstance(body, bytes) else body
            h["Content-Type"] = "application/json"
        if jar:
            h["Cookie"] = "; ".join(f"{k}={v}" for k, v in jar.items())
        h.update(headers or {})
        conn.request(method, path, body=body, headers=h)
        res = conn.getresponse()
        data = res.read()
        conn.close()
        if res.getheader("Set-Cookie"):
            name, value = res.getheader("Set-Cookie").split(";")[0].split("=", 1)
            jar[name] = value
        if res.getheader("Content-Encoding") == "gzip":
            data = gzip.decompress(data)
        self.assertNotIn(SECRET.encode(), data)  # the key never reaches the browser
        return res, data

    def get_json(self, path, status=200):
        res, data = self.request("GET", path)
        self.assertEqual(res.status, status, data)
        return json.loads(data)

    def search(self, **body):
        res, data = self.request("POST", "/start_analysis", dict({"nickname": "alpha", "platform": "steam", "count": 5}, **body))
        return json.loads(data)

    # --- search & dedup ---------------------------------------------------
    def test_search_stores_matches_once(self):
        self.assertEqual(self.search(), {"success": True, "matches": 3})
        self.assertEqual(sorted(self.fake.match_fetches()), ["m1", "m2", "m3d"])
        self.assertEqual(self.db.counts()["matches"], 3)
        app.PREFETCHER.enqueue.assert_called_with(["m1", "m2", "m3d"])

        # Repeated search: the player is looked up again, matches come from the database
        self.fake.match_ids = ["m4", "m1", "m2", "m3d"]
        self.assertEqual(self.search(), {"success": True, "matches": 4})
        self.assertEqual(sorted(self.fake.match_fetches()), ["m1", "m2", "m3d", "m4"])
        self.assertEqual(self.fake.player_lookups(), 2)
        with self.db.connect() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0], 4)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM participants WHERE account_id = 'account.a'").fetchone()[0], 4)

        recent = self.get_json("/matches_list")
        self.assertEqual([m["match_id"] for m in recent], ["m4", "m1", "m2", "m3d"])
        meta = self.get_json("/match_meta?i=1")
        self.assertEqual((meta["match_id"], meta["searched_nick"], meta["account_id"]), ("m4", "Alpha", "account.a"))
        self.assertEqual([t["name"] for t in meta["team_stats"]], ["Alpha", "Bravo"])
        self.assertEqual([(t["rank"], t["mine"], [p["name"] for p in t["players"]]) for t in meta["lobby"]],
                         [(1, False, ["Enemy"]), (5, True, ["Bravo", "Alpha"])])

    def test_search_validation(self):
        self.assertIn("nickname", self.search(nickname="")["error"])
        self.assertIn("Invalid nickname", self.search(nickname="a,b,c")["error"])
        self.assertIn("Invalid nickname", self.search(nickname="<script>")["error"])
        self.assertIn("platform", self.search(platform="../../x")["error"])
        self.assertEqual(self.fake.calls, [])

    def test_post_requires_json_same_origin_and_small_body(self):
        res, _ = self.request("POST", "/start_analysis", b'{"nickname":"alpha"}', {"Content-Type": "text/plain"})
        self.assertEqual(res.status, 415)
        res, _ = self.request("POST", "/start_analysis", {"nickname": "alpha"}, {"Origin": "https://evil.example"})
        self.assertEqual(res.status, 403)
        res, _ = self.request("POST", "/start_analysis", b"x" * (app.MAX_BODY_BYTES + 1))
        self.assertEqual(res.status, 400)
        res, _ = self.request("POST", "/start_analysis", b"[1]")
        self.assertEqual(res.status, 400)
        res, data = self.request("POST", "/start_analysis", {"nickname": "alpha"}, {"Origin": f"http://localhost:{self.port}"})
        self.assertEqual((res.status, json.loads(data)["success"]), (200, True))

    def test_dns_rebinding_host_is_rejected(self):
        res, _ = self.request("GET", "/mode", headers={"Host": "attacker.example"})
        self.assertEqual(res.status, 403)
        res, _ = self.request("GET", "/mode", headers={"Host": f"localhost:{self.port}"})
        self.assertEqual(res.status, 200)

    def test_security_headers_and_mode(self):
        res, data = self.request("GET", "/mode")
        self.assertEqual(res.getheader("X-Content-Type-Options"), "nosniff")
        self.assertEqual(res.getheader("X-Frame-Options"), "DENY")
        self.assertIn("default-src 'self'", res.getheader("Content-Security-Policy"))
        self.assertEqual(json.loads(data), {"mode": "server", "api_key": True,
                                            "stored": {"matches": 0, "telemetry": 0, "players": 0}})

    # --- several browsers -----------------------------------------------------
    def test_every_browser_has_its_own_search(self):
        one, two = {}, {}
        body = {"nickname": "alpha", "platform": "steam", "count": 5}
        res, _ = self.request("POST", "/start_analysis", body, jar=one)
        self.assertIn("HttpOnly", res.getheader("Set-Cookie"))
        self.assertIn("SameSite=Strict", res.getheader("Set-Cookie"))
        self.request("POST", "/start_analysis", dict(body, count=1), jar=two)
        self.assertNotEqual(one, two)

        def ids(jar):
            return [m["match_id"] for m in json.loads(self.request("GET", "/matches_list", jar=jar)[1])]
        self.assertEqual((ids(one), ids(two), ids({"x": "y"})), (["m1", "m2", "m3d"], ["m1"], []))
        # A second search keeps the cookie and replaces only the list of this browser
        res, _ = self.request("POST", "/start_analysis", dict(body, count=2), jar=one)
        self.assertIsNone(res.getheader("Set-Cookie"))
        self.assertEqual((ids(one), ids(two)), (["m1", "m2"], ["m1"]))
        # An id chosen by somebody else is not accepted
        planted = {app.CLIENT_COOKIE: "planted"}
        self.request("POST", "/start_analysis", body, jar=planted)
        self.assertNotEqual(planted[app.CLIENT_COOKIE], "planted")

    def test_old_searches_are_forgotten(self):
        s = app.SearchResults(max_clients=2)
        a, b = s.put(None, [1]), s.put(None, [2])
        s.get(a)
        c = s.put(None, [3])
        self.assertEqual([s.get(x) for x in (a, b, c)], [[1], [], [3]])

    # --- automatic updates ----------------------------------------------------
    def test_auto_update_is_chosen_per_player(self):
        self.search()
        state = self.get_json("/api/auto_update")
        self.assertEqual([(p["name"], p["auto_update"]) for p in state["players"]], [("Alpha", False)])
        self.search(auto_update=True)
        self.assertTrue(self.get_json("/api/auto_update")["players"][0]["auto_update"])
        self.search()  # a search without the tick does not switch it off
        self.assertTrue(self.get_json("/api/auto_update")["players"][0]["auto_update"])
        res, data = self.request("POST", "/api/auto_update", {"account_id": "account.a", "on": False})
        self.assertFalse(json.loads(data)["players"][0]["auto_update"])
        for body, status in (({"account_id": "account.zzz", "on": True}, 404), ({"account_id": "a b", "on": True}, 400), ({"account_id": "account.a"}, 400)):
            self.assertEqual(self.request("POST", "/api/auto_update", body)[0].status, status)
        res, _ = self.request("POST", "/api/auto_update", {"account_id": "account.a", "on": True}, {"Origin": "https://evil.example"})
        self.assertEqual(res.status, 403)

    # --- squad review and seasons ---------------------------------------------
    def test_review_has_landing_and_death_of_the_squad(self):
        self.search()
        app.ensure_telemetry("m1")
        r = self.get_json("/api/review?account_id=account.a&map=Baltic_Main")
        self.assertEqual((r["stored_matches"], r["missing_telemetry"], r["pending"], len(r["matches"])), (2, 1, 0, 1))
        team = {p["name"]: p for p in r["matches"][0]["team"]}
        self.assertEqual(set(team), {"Alpha", "Bravo"})
        points = heatmap.extract_points(self.db.get_telemetry("m1"), {"account_id": "account.a", "name": "Alpha"})
        self.assertEqual((team["Alpha"]["landing"], team["Alpha"]["death"]), (points["landing"][0], (points["deaths"] or [None])[-1]))
        self.get_json("/api/review?account_id=account.a&map=Mars", 400)

    def test_review_works_in_parts(self):
        self.search()
        for mid in ("m1", "m2"):
            app.ensure_telemetry(mid)
        first = app.review_for("account.a", "Baltic_Main", seconds=0)
        self.assertEqual((len(first["matches"]), first["pending"]), (1, 1))
        self.assertEqual(app.review_for("account.a", "Baltic_Main", seconds=0)["pending"], 0)

    def test_player_matches_name_the_teammates(self):
        self.search()
        self.assertEqual(self.get_json("/api/player_matches?account_id=account.a")[0]["mates"], ["Bravo"])

    # --- telemetry ----------------------------------------------------------
    def test_telemetry_downloaded_once_then_served_from_db(self):
        self.search()
        for _ in range(2):
            res, data = self.request("GET", "/fetch_telemetry?match_id=m1", headers={"Accept-Encoding": "gzip"})
            self.assertEqual(res.status, 200)
            self.assertEqual(res.getheader("Content-Encoding"), "gzip")
            events = json.loads(data)
            self.assertTrue(all("common" not in e for e in events))
            self.assertEqual(len(events), len(TELEMETRY))
        self.assertEqual(self.fake.telemetry_calls, ["https://telemetry-cdn.pubg.com/bluehole-pubg/steam/m1.json"])
        # Without gzip support the server decompresses
        res, data = self.request("GET", "/fetch_telemetry?match_id=m1")
        self.assertIsNone(res.getheader("Content-Encoding"))
        self.assertEqual(len(json.loads(data)), len(TELEMETRY))

    def test_telemetry_rejects_bad_ids_and_hosts(self):
        self.assertIn("Invalid", self.get_json("/fetch_telemetry?match_id=../../etc/passwd", 400)["error"])
        self.get_json("/fetch_telemetry?match_id=unknown", 404)
        # A stored match whose telemetry URL is not on the official CDN is never downloaded (SSRF)
        evil = app.normalize_match(make_match("evil"))
        evil["telemetry"] = "http://169.254.169.254/latest/meta-data"
        self.db.save_match(evil, "steam")
        self.get_json("/fetch_telemetry?match_id=evil", 502)
        self.assertEqual(self.fake.telemetry_calls, [])

    def test_old_url_parameter_is_gone(self):
        self.get_json("/fetch_telemetry?url=https://telemetry-cdn.pubg.com/x.json", 400)

    # --- history ------------------------------------------------------------
    def test_history_list_filters_and_meta(self):
        self.fake.match_ids = [f"h{i:02d}" for i in range(12)] + ["x1d"]
        self.search(count=20)
        page = self.get_json("/api/history?per_page=5&page=2")
        self.assertEqual((page["total"], page["pages"], page["page"], len(page["items"])), (13, 3, 2, 5))
        item = page["items"][0]
        self.assertEqual(set(item) >= {"match_id", "account_id", "map_name", "date", "kills", "rank", "has_telemetry"}, True)
        self.assertEqual(self.get_json("/api/history?map=Desert_Main")["total"], 1)
        self.assertEqual(self.get_json("/api/history?player=Alpha&mode=squad-fpp")["total"], 13)
        self.assertEqual(self.get_json("/api/history?player=nobody")["total"], 0)
        self.get_json("/api/history?map=Nowhere", 400)
        self.get_json("/api/history?mode=<b>", 400)
        self.get_json("/api/history?page=abc", 400)
        self.get_json("/api/history?player=%27%20OR%201%3D1--", 400)

        filters = self.get_json("/api/history/filters")
        self.assertEqual(filters["players"][0]["name"], "Alpha")
        self.assertIn({"id": "Desert_Main", "name": "Miramar"}, filters["maps"])
        self.assertEqual(filters["counts"]["matches"], 13)

        meta = self.get_json(f"/match_meta?match_id={item['match_id']}&account_id=account.a")
        self.assertEqual((meta["match_id"], meta["searched_nick"]), (item["match_id"], "Alpha"))
        self.get_json(f"/match_meta?match_id={item['match_id']}&account_id=account.zzz", 404)
        self.get_json("/match_meta?match_id=nope&account_id=account.a", 404)
        self.get_json("/match_meta?match_id=a/b&account_id=account.a", 400)

    def test_player_matches_for_statistics(self):
        self.search()
        rows = self.get_json("/api/player_matches?account_id=account.a")
        self.assertEqual({r["match_id"] for r in rows}, {"m1", "m2", "m3d"})
        self.assertEqual((rows[0]["kills"], rows[0]["damage"], rows[0]["rank"]), (3, 413, 5))
        self.assertEqual({r["map_name"] for r in rows}, {"Erangel", "Miramar"})
        self.assertTrue(all(r["created_at"] and r["mode"] for r in rows))
        self.assertEqual(self.get_json("/api/player_matches?account_id=account.zzz"), [])
        self.get_json("/api/player_matches?account_id=", 400)

    def test_map_newer_than_the_app_can_be_filtered(self):
        self.db.save_player("account.a", "Alpha", "steam")
        self.db.save_match(app.normalize_match(make_match("n1", "Future_Main")), "steam")
        self.assertEqual(self.get_json("/api/history?map=Future_Main")["total"], 1)
        self.assertEqual(self.get_json("/api/heatmap?account_id=account.a&map=Future_Main")["stored_matches"], 1)

    # --- heatmap ------------------------------------------------------------
    def test_heatmap_aggregates_stored_matches_on_map(self):
        self.search()
        empty = self.get_json("/api/heatmap?account_id=account.a&map=Baltic_Main")
        self.assertEqual((empty["matches"], empty["stored_matches"], empty["missing_telemetry"]), (0, 2, 2))
        self.assertEqual(sorted(app.PREFETCHER.enqueue.call_args.args[0]), ["m1", "m2"])

        for mid in ("m1", "m2", "m3d"):
            app.ensure_telemetry(mid)
        hm = self.get_json("/api/heatmap?account_id=account.a&map=Baltic_Main")
        self.assertEqual((hm["matches"], hm["stored_matches"], hm["missing_telemetry"]), (2, 2, 0))
        single = heatmap.extract_points(self.db.get_telemetry("m1"), {"account_id": "account.a", "name": "Alpha"})
        for layer in heatmap.LAYERS:
            self.assertEqual(len(hm["layers"][layer]), 2 * len(single[layer]), layer)
        self.assertEqual(len(hm["layers"]["landing"]), 2)
        # Cached per (match, player) after the first request
        self.assertIsNotNone(self.db.get_heat_points("m1", "account.a"))
        self.assertEqual(self.get_json("/api/heatmap?account_id=account.a&map=Desert_Main")["matches"], 1)
        self.get_json("/api/heatmap?account_id=account.a&map=Mars", 400)
        self.get_json("/api/heatmap?account_id=&map=Baltic_Main", 400)

    # --- static files ---------------------------------------------------------
    def test_static_files_and_traversal(self):
        res, data = self.request("GET", "/heatmap.js")
        self.assertEqual(res.status, 200)
        self.assertIn(b"PubgHeatmap", data)
        res, data = self.request("GET", "/app.css")
        self.assertEqual(res.status, 200)
        self.assertTrue(res.getheader("Content-Type").startswith("text/css"))
        for path, (_, ctype) in app.STATIC_FILES.items():
            res, data = self.request("GET", path)
            self.assertEqual((res.status, res.getheader("Content-Type")), (200, ctype), path)
            self.assertTrue(data, path)

    def test_map_tiles(self):
        tile = b"RIFF\x00\x00\x00\x00WEBPdata"
        good, bad = mock.Mock(ok=True, content=tile), mock.Mock(ok=False, content=b"not found")
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(app, "MAPS_DIR", Path(tmp)), \
                mock.patch.dict(app.TILE_ERRORS, clear=True), mock.patch.object(app.SESSION, "get", return_value=good) as get:
            for _ in range(2):  # the second one comes from the disk
                res, body = self.request("GET", "/tiles/Sanhok_Main/3/7_0.webp")
                self.assertEqual((res.status, res.getheader("Content-Type"), body), (200, "image/webp", tile))
            self.assertEqual(get.call_count, 1)
            for path in ("Sanhok_Main/3/8_0", "Nowhere/1/0_0", "Sanhok_Main/5/0_0", "../1/0_0"):
                self.assertEqual(self.request("GET", f"/tiles/{path}.webp")[0].status, 404, path)
            self.assertEqual(get.call_count, 1)
            get.return_value = bad
            for x in (0, 1):  # after a failure the site is left alone for a while
                self.assertEqual(self.request("GET", f"/tiles/Taego_Main/1/{x}_0.webp")[0].status, 404)
            self.assertEqual(get.call_count, 2)

    def test_every_local_file_of_the_pages_is_served(self):
        for page in ("index.html", "start.html"):
            html = (ROOT / page).read_text(encoding="utf-8")
            refs = re.findall(r'(?:src|href)="([^"#:]+)"', html)
            self.assertIn("app.css", refs)
            for ref in refs:
                self.assertIn("/" + ref, app.STATIC_FILES, page)
        for ref in re.findall(r"url\(([^)]+)\)", (ROOT / "app.css").read_text(encoding="utf-8")):
            if not ref.startswith('"data:'):  # drawn in the style sheet itself
                self.assertIn("/" + ref, app.STATIC_FILES)
        for bad in ("/app.py", "/../app.py", "/data/../app.py", "/storage/pubg-tracker.sqlite3", "/.env"):
            res, _ = self.request("GET", bad)
            self.assertEqual(res.status, 404, bad)
        res, _ = self.request("GET", "/")
        self.assertEqual((res.status, res.getheader("Location")), (302, "/start"))


class PrefetcherTest(unittest.TestCase):
    def test_jobs_added_while_the_worker_exits_still_run(self):
        done, injected = [], []
        pf = app.TelemetryPrefetcher()
        orig_get = pf.queue.get

        def get(timeout=None):
            # Simulate the worker timing out on an empty queue, then a job arriving before it decides to exit
            if not injected and pf.queue.empty():
                injected.append(True)
                pf.queue.put("late")
                with pf.lock:
                    pf.pending.add("late")
                raise app.queue.Empty
            return orig_get(timeout=0.2)

        pf.queue.get = get
        with mock.patch.object(app, "ensure_telemetry", side_effect=lambda mid: done.append(mid)):
            pf.enqueue(["m1"])
            pf.thread.join(5)
        self.assertEqual(sorted(done), ["late", "m1"])
        self.assertIsNone(pf.thread)
        self.assertEqual(pf.pending, set())


if __name__ == "__main__":
    unittest.main()
