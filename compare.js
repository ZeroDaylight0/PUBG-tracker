// Several players side by side. Works in the browser (window.PubgCompare) and in Node (tests).
// lists: one array of match rows per player, newest first (see stats.js)
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./stats.js'), require('./seasons.js'));
    else root.PubgCompare = factory(root.PubgStats, root.PubgSeasons);
})(typeof self !== 'undefined' ? self : this, function (Stats, Seasons) {
    'use strict';

    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    // better: 1 = more is better, -1 = less is better
    const METRICS = [
        { key: 'kd', better: 1 }, { key: 'avgDamage', better: 1 }, { key: 'killsPerMatch', better: 1 }, { key: 'headshotRate', better: 1 }, { key: 'longest', better: 1 },
        { key: 'winRate', better: 1 }, { key: 'top10', better: 1 }, { key: 'avgRank', better: -1 }, { key: 'avgSurvived', better: 1 },
    ];

    // Only the matches that everybody played
    function shared(lists) {
        const ids = lists.map((rows) => new Set(rows.map((r) => r.match_id)));
        return lists.map((rows) => rows.filter((r) => ids.every((set) => set.has(r.match_id))));
    }

    // Indexes of the best values. Nobody is best when everybody is equal or there is nobody to compare with
    function leaders(values, better = 1) {
        const known = values.filter((v) => v !== null);
        const best = better > 0 ? Math.max(...known) : Math.min(...known);
        if (known.length < 2 || known.every((v) => v === best)) return [];
        return values.flatMap((v, i) => (v === best ? [i] : []));
    }

    // [{ key, values, best }]: values has null for a player without matches
    function table(lists) {
        const sums = lists.map((rows) => (rows.length ? Stats.summarize(rows) : null));
        return METRICS.map(({ key, better }) => {
            const values = sums.map((s) => s && s[key]);
            return { key, values, best: leaders(values, better) };
        });
    }

    // Who does the work in the common matches: share of the damage and kills, and in how many matches each player was first by damage
    function carry(lists) {
        const common = shared(lists), matches = common[0] ? common[0].length : 0;
        const sum = (rows, key) => rows.reduce((s, r) => s + n(r[key]), 0);
        const damage = common.map((rows) => sum(rows, 'damage')), kills = common.map((rows) => sum(rows, 'kills'));
        const all = (list) => list.reduce((a, b) => a + b, 0);
        const first = lists.map(() => 0);
        const byId = common.map((rows) => new Map(rows.map((r) => [r.match_id, n(r.damage)])));
        for (const id of byId.length ? byId[0].keys() : []) {
            const values = byId.map((m) => m.get(id)), top = Math.max(...values);
            if (top > 0) values.forEach((v, i) => { if (v === top) first[i]++; });
        }
        return { matches, players: lists.map((_, i) => ({ damage: all(damage) ? damage[i] / all(damage) : 0, kills: all(kills) ? kills[i] / all(kills) : 0, first: first[i] })) };
    }

    // [{ map, matches, values, best }] by one metric of METRICS, most played map first
    function byMap(lists, key) {
        const groups = lists.map((rows) => new Map(Stats.groupBy(rows, 'map_name').map((g) => [g.key, g])));
        const maps = [...new Set(groups.flatMap((g) => [...g.keys()]))];
        return maps.map((map) => {
            const values = groups.map((g) => (g.has(map) ? g.get(map)[key] : null));
            return { map, matches: Math.max(...groups.map((g) => (g.has(map) ? g.get(map).matches : 0))), values, best: leaders(values, METRICS.find((m) => m.key === key).better) };
        }).sort((a, b) => b.matches - a.matches || a.map.localeCompare(b.map));
    }

    // Official seasons, oldest first: [{ number, current, values, best }]. states: answers of source.seasons()
    function bySeason(states, kind, key) {
        const rows = states.map((s) => new Map(Seasons.rows((s && s.seasons) || [], kind, '').map((r) => [r.number, r])));
        const numbers = [...new Set(rows.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
        return numbers.map((number) => {
            const values = rows.map((m) => { const r = m.get(number); return r && r.sum && r.sum[key] !== undefined ? r.sum[key] : null; });
            return { number, current: rows.some((m) => m.has(number) && m.get(number).current), values, best: leaders(values) };
        }).filter((r) => r.values.some((v) => v !== null));
    }

    return { METRICS, shared, leaders, table, carry, byMap, bySeason };
});
