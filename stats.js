// Player statistics over several matches. Works in the browser (window.PubgStats) and in Node (tests).
// A row is one match of one player: { rank, kills, knocks, assists, headshots, damage, longest, survived, map_name, mode, ... }
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PubgStats = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const sum = (rows, key) => rows.reduce((s, r) => s + n(r[key]), 0);
    const ratio = (a, b) => (b ? a / b : 0);

    function summarize(rows) {
        const matches = rows.length;
        const wins = rows.filter((r) => n(r.rank) === 1).length;
        const kills = sum(rows, 'kills');
        return {
            matches, wins, kills,
            winRate: ratio(wins, matches),
            top10: ratio(rows.filter((r) => n(r.rank) >= 1 && n(r.rank) <= 10).length, matches),
            // The API does not report deaths: every match that was not won counts as one
            kd: ratio(kills, Math.max(1, matches - wins)) * (matches ? 1 : 0),
            killsPerMatch: ratio(kills, matches),
            avgDamage: ratio(sum(rows, 'damage'), matches),
            avgRank: ratio(sum(rows, 'rank'), matches),
            avgSurvived: ratio(sum(rows, 'survived'), matches),
            headshotRate: ratio(sum(rows, 'headshots'), kills),
            longest: rows.reduce((m, r) => Math.max(m, n(r.longest)), 0),
            bestKills: rows.reduce((m, r) => Math.max(m, n(r.kills)), 0),
        };
    }

    // [{ key, ...summary }], most played first
    function groupBy(rows, key) {
        const groups = new Map();
        for (const r of rows) {
            const k = r[key] || '';
            if (!groups.has(k)) groups.set(k, []);
            groups.get(k).push(r);
        }
        return [...groups].map(([k, g]) => Object.assign({ key: k }, summarize(g)))
            .sort((a, b) => b.matches - a.matches || a.key.localeCompare(b.key));
    }

    // What the verdict looks at. better: 1 = more is better, -1 = less is better
    const TREND = [
        { key: 'killsPerMatch', of: (r) => n(r.kills), better: 1 },
        { key: 'avgDamage', of: (r) => n(r.damage), better: 1 },
        { key: 'avgRank', of: (r) => n(r.rank), better: -1 },
        { key: 'avgSurvived', of: (r) => n(r.survived), better: 1 },
    ];
    const TREND_MAX = 20, TREND_MIN = 5;

    // The latest matches against the same number of matches before them. rows: newest first.
    // A change counts only when it is above 10% and above the usual scatter between matches (1.5 standard errors).
    function trend(rows) {
        const size = Math.min(TREND_MAX, Math.floor(rows.length / 2));
        if (size < TREND_MIN) return null;
        const now = rows.slice(0, size), before = rows.slice(size, size * 2);
        const stat = (list, of) => {
            const v = list.map(of), mean = v.reduce((a, b) => a + b, 0) / v.length;
            return { mean, error2: v.reduce((a, b) => a + (b - mean) ** 2, 0) / (v.length - 1) / v.length };
        };
        const changes = TREND.map(({ key, of, better }) => {
            const a = stat(now, of), b = stat(before, of), diff = a.mean - b.mean;
            const real = Math.abs(diff) > Math.max(0.1 * Math.abs(b.mean), 1.5 * Math.sqrt(a.error2 + b.error2));
            return { key, now: a.mean, before: b.mean, diff, sign: real ? Math.sign(diff) * better : 0 };
        });
        const score = changes.reduce((s, c) => s + c.sign, 0);
        return { size, changes, verdict: score >= 2 ? 'better' : score <= -2 ? 'worse' : 'same' };
    }

    // Best single matches: [{ key, row }]
    function records(rows) {
        return ['kills', 'damage', 'longest', 'headshots'].map((key) => ({
            key, row: rows.reduce((best, r) => (n(r[key]) > n(best && best[key]) ? r : best), null),
        })).filter((r) => r.row);
    }

    // Results by the time of day in steps of four hours. hourOf: local hour of a row, NaN when the date is unknown
    function byHour(rows, hourOf) {
        const groups = new Map();
        for (const r of rows) {
            const h = hourOf(r);
            if (!(h >= 0)) continue;
            const from = Math.floor(h / 4) * 4;
            groups.set(from, [...(groups.get(from) || []), r]);
        }
        return [...groups].map(([key, g]) => Object.assign({ key }, summarize(g))).sort((a, b) => a.key - b.key);
    }

    // Results with every teammate, most matches together first. row.mates: names
    function withMates(rows) {
        const groups = new Map();
        for (const r of rows) for (const name of r.mates || []) groups.set(name, [...(groups.get(name) || []), r]);
        return [...groups].map(([key, g]) => Object.assign({ key }, summarize(g))).sort((a, b) => b.matches - a.matches || a.key.localeCompare(b.key));
    }

    return { summarize, groupBy, trend, records, withMates, byHour };
});
