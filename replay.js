// Match replay: where everybody is, who is alive and what the zone looks like at any second.
// Works in the browser (window.PubgReplay) and in Node (tests).
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./telemetry.js'));
    else root.PubgReplay = factory(root.PubgTelemetry);
})(typeof self !== 'undefined' ? self : this, function (Telemetry) {
    'use strict';

    // Index of the last item with item.t <= t, or -1
    function lastIndex(items, t) {
        let lo = 0, hi = items.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (items[mid].t <= t) lo = mid + 1; else hi = mid;
        }
        return lo - 1;
    }

    const lerp = (a, b, f) => a + (b - a) * f;
    const validLoc = (l) => !!l && typeof l.x === 'number' && typeof l.y === 'number' && !(l.x === 0 && l.y === 0);

    function build(events, options) {
        options = options || {};
        const weaponName = Telemetry.makeNamer(options.dictionaries);
        const start = options.startTime || 0;
        const clock = (iso) => (Date.parse(iso) - start) / 1000;
        const tracks = new Map();
        const zones = [], feed = [], crates = [];
        let duration = 0;

        const trackOf = (c) => {
            const id = c && (c.accountId || c.name);
            if (!id || !c.name) return null;
            if (!tracks.has(id)) tracks.set(id, { name: c.name, teamId: c.teamId, bot: Telemetry.isBot(c), samples: [], states: [] });
            return tracks.get(id);
        };
        const sample = (c, t) => {
            const tr = trackOf(c);
            if (tr && validLoc(c.location)) tr.samples.push({ t, x: c.location.x, y: c.location.y });
            return tr;
        };
        const state = (tr, t, value) => { if (tr) tr.states.push({ t, value }); };
        const who = (c) => (c && c.name ? { name: c.name, bot: Telemetry.isBot(c), loc: validLoc(c.location) ? c.location : null } : null);

        for (const ev of events || []) {
            if (!ev || !ev._D) continue;
            const t = clock(ev._D);
            if (!(t >= 0)) continue; // lobby
            switch (ev._T) {
                case 'LogPlayerPosition':
                    sample(ev.character, t);
                    break;
                case 'LogParachuteLanding':
                    // Also how a dead player comes back (comeback arena, recall)
                    state(sample(ev.character, t), t, 'up');
                    break;
                case 'LogGameStatePeriodic': {
                    const gs = ev.gameState || {};
                    zones.push(Object.assign({ t, alive: gs.numAlivePlayers || 0, teams: gs.numAliveTeams || 0 }, Telemetry.zoneCircles(gs)));
                    break;
                }
                case 'LogPlayerMakeGroggy':
                    sample(ev.attacker, t);
                    state(sample(ev.victim, t), t, 'down');
                    break;
                case 'LogPlayerRevive':
                    state(sample(ev.victim, t), t, 'up');
                    break;
                case 'LogPlayerKill':
                case 'LogPlayerKillV2': {
                    const k = Telemetry.normalizeKill(ev);
                    sample(k.killer, t);
                    state(sample(k.victim, t), t, 'dead');
                    const by = k.killer && k.victim && k.killer.name === k.victim.name ? null : k.killer;
                    if (k.victim && k.victim.name) {
                        feed.push({ t, killer: who(by), victim: who(k.victim), weapon: weaponName(k.info.causer, k.info.category), dist: k.info.dist, headshot: k.info.headshot });
                    }
                    break;
                }
                case 'LogCarePackageLand': {
                    const loc = ev.itemPackage && ev.itemPackage.location;
                    if (validLoc(loc)) crates.push({ t, x: loc.x, y: loc.y });
                    break;
                }
                default:
                    continue;
            }
            duration = Math.max(duration, t);
        }

        const byTime = (a, b) => a.t - b.t;
        zones.sort(byTime);
        // The last blue circle closes completely: a radius of 0 after a real circle means that no place is safe
        zones.forEach((z, i) => { const old = i && zones[i - 1].blue; if (!z.blue && old) z.blue = { x: old.x, y: old.y, r: 0 }; });
        feed.sort(byTime); crates.sort(byTime);
        for (const tr of tracks.values()) {
            tr.samples.sort(byTime); tr.states.sort(byTime);
        }
        return { duration: Math.ceil(duration), tracks: [...tracks.values()], zones, moves: closings(zones), feed, crates };
    }

    // When the blue circle closes: [{ from, to }]
    function closings(zones) {
        const out = [];
        for (let i = 1; i < zones.length; i++) {
            const a = zones[i - 1], b = zones[i];
            if (!a.blue || !b.blue || a.blue.r - b.blue.r <= a.blue.r * 0.002) continue;
            const last = out[out.length - 1];
            if (last && last.to === a.t) last.to = b.t; else out.push({ from: a.t, to: b.t });
        }
        return out;
    }

    // { closing, left }: is the blue circle moving, and seconds until that changes. null when it will not move again
    function zoneClock(replay, t) {
        const move = replay.moves.find((m) => t < m.to);
        return move ? { closing: t >= move.from, left: Math.ceil((t >= move.from ? move.to : move.from) - t) } : null;
    }

    // { x, y, state: 'up' | 'down' | 'dead', since } or null before the player is first seen
    function playerAt(track, t) {
        const s = track.samples, i = lastIndex(s, t);
        if (i < 0) return null;
        const st = track.states[lastIndex(track.states, t)];
        const state = st ? st.value : 'up';
        let x = s[i].x, y = s[i].y;
        if (state !== 'dead' && i + 1 < s.length) {
            const f = (t - s[i].t) / (s[i + 1].t - s[i].t || 1);
            x = lerp(x, s[i + 1].x, f); y = lerp(y, s[i + 1].y, f);
        }
        return { x, y, state, since: st ? st.t : 0 };
    }

    function lerpCircle(a, b, f) {
        return a && b ? { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), r: lerp(a.r, b.r, f) } : a;
    }

    // Blue circle moves smoothly between samples, the white one jumps when it is announced
    function zoneAt(replay, t) {
        const z = replay.zones, i = lastIndex(z, t);
        if (i < 0) return null;
        const a = z[i], b = z[i + 1];
        const f = b ? (t - a.t) / (b.t - a.t || 1) : 0;
        return { blue: lerpCircle(a.blue, b && b.blue, f), white: a.white, red: a.red, black: a.black, alive: a.alive, teams: a.teams };
    }

    // Kills in the window (t - seconds, t], newest first
    function recentFeed(replay, t, seconds, limit) {
        const out = [];
        for (let i = lastIndex(replay.feed, t); i >= 0 && out.length < (limit || 5); i--) {
            if (replay.feed[i].t <= t - seconds) break;
            out.push(replay.feed[i]);
        }
        return out;
    }

    return { build, playerAt, zoneAt, zoneClock, recentFeed, lastIndex };
});
