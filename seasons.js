// Official season statistics. Works in the browser (window.PubgSeasons) and in Node (tests).
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PubgSeasons = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const ratio = (a, b) => (b ? a / b : 0);
    // Seasons before this numbering were counted per region and cannot be compared
    const SEASON_ID = /^division\.bro\.official\.(?:pc-2018|playstation|xbox|console)-(\d{1,3})$/;
    // Fewer matches say little about a season
    const MIN_ROUNDS = 10;

    // Season list of the API, newest first, without future seasons. Same as parse_seasons() in app.py
    function parseSeasons(response) {
        const out = [];
        for (const item of (response && response.data) || []) {
            const m = SEASON_ID.exec(String(item.id || '')), a = item.attributes || {};
            if (m && !a.isOffseason) out.push({ id: item.id, number: Number(m[1]), current: !!a.isCurrentSeason });
        }
        out.sort((a, b) => b.number - a.number);
        return out.slice(Math.max(0, out.findIndex((s) => s.current)));
    }

    // Modes with at least one match. Same as played_modes() in app.py
    function playedModes(response, key) {
        const modes = (((response || {}).data || {}).attributes || {})[key] || {};
        return Object.fromEntries(Object.entries(modes).filter(([, s]) => s && n(s.roundsPlayed) > 0));
    }

    const modesOf = (seasons, kind) => [...new Set(seasons.flatMap((s) => Object.keys((s.stats && s.stats[kind]) || {})))].sort();

    // One season in one mode ('' for all modes together), or null if nothing was played
    function summarize(stats, kind, mode) {
        const all = (stats && stats[kind]) || {};
        const list = Object.entries(all).filter(([k]) => !mode || k === mode).map(([, s]) => s);
        const sum = (f) => list.reduce((total, s) => total + n(f(s)), 0);
        const rounds = sum((s) => s.roundsPlayed);
        if (!rounds) return null;
        const ranked = kind === 'ranked';
        const wins = sum((s) => s.wins), kills = sum((s) => s.kills);
        const out = {
            rounds, wins, kills,
            winRate: ratio(wins, rounds),
            // Ranked stats have the share of top 10 places, normal stats the number of them
            top10: ratio(sum((s) => (ranked ? n(s.top10Ratio) * n(s.roundsPlayed) : s.top10s)), rounds),
            kd: ratio(kills, Math.max(1, sum((s) => (ranked ? s.deaths : s.losses)))),
            avgDamage: ratio(sum((s) => s.damageDealt), rounds),
        };
        if (ranked) {
            // Every mode has its own rank: show the best one
            const best = list.reduce((a, b) => (n(b.currentRankPoint) > n(a.currentRankPoint) ? b : a));
            const tier = (x) => (x && x.tier ? { tier: String(x.tier), sub: String(x.subTier || '') } : null);
            Object.assign(out, { points: n(best.currentRankPoint), tier: tier(best.currentTier), bestTier: tier(best.bestTier), avgRank: ratio(sum((s) => n(s.avgRank) * n(s.roundsPlayed)), rounds) });
        } else {
            Object.assign(out, { headshotRate: ratio(sum((s) => s.headshotKills), kills), longest: list.reduce((m, s) => Math.max(m, n(s.longestKill)), 0) });
        }
        return out;
    }

    // [{ number, current, stats, sum, prev }]: prev is the closest older season with matches
    function rows(seasons, kind, mode) {
        const out = seasons.map((s) => ({ number: s.number, current: !!s.current, loaded: !!s.stats, sum: summarize(s.stats, kind, mode), prev: null }));
        out.forEach((r, i) => { r.prev = out.slice(i + 1).find((x) => x.sum) || null; });
        return out;
    }

    // The latest season with enough matches against the average of the older ones shown, or null
    function compare(list) {
        const good = list.filter((r) => r.sum && r.sum.rounds >= MIN_ROUNDS);
        if (good.length < 2) return null;
        const [now, ...old] = good;
        const total = old.reduce((s, r) => s + r.sum.rounds, 0);
        const mean = (key) => old.reduce((s, r) => s + r.sum[key] * r.sum.rounds, 0) / total;
        return { now, seasons: old.length, before: { kd: mean('kd'), avgDamage: mean('avgDamage'), top10: mean('top10'), winRate: mean('winRate') } };
    }

    return { MIN_ROUNDS, parseSeasons, playedModes, modesOf, summarize, rows, compare };
});
