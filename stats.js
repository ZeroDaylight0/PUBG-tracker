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

    return { summarize, groupBy };
});
