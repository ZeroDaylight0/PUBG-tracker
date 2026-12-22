// Squad review: where a squad lands and dies, and which landings end well.
// Works in the browser (window.PubgReview) and in Node (tests). Coordinates are in centimeters.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PubgReview = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
    const mean = (list, f) => (list.length ? list.reduce((s, x) => s + n(f(x)), 0) / list.length : 0);
    const RADIUS = 45000; // 450 m, about one town
    const MIN_MATCHES = 3; // fewer landings in one place prove nothing
    const EARLY = 5 * 60, LATE = 20 * 60;

    // Groups of near points, biggest first: take the point with the most neighbours, then repeat with the rest
    function cluster(items, radius) {
        const near = (a, b) => (a.at[0] - b.at[0]) ** 2 + (a.at[1] - b.at[1]) ** 2 <= radius * radius;
        const around = new Map(items.map((a) => [a, items.filter((b) => near(a, b))]));
        const left = new Set(items), out = [];
        while (left.size) {
            let best = [];
            for (const a of left) {
                const group = around.get(a).filter((b) => left.has(b));
                around.set(a, group);
                if (group.length > best.length) best = group;
            }
            best.forEach((x) => left.delete(x));
            out.push({ x: mean(best, (i) => i.at[0]), y: mean(best, (i) => i.at[1]), items: best });
        }
        return out;
    }

    // matches: [{ match_id, rank, team: [{ name, account_id, kills, damage, survived, landing, death }] }]
    // who: one player ({ name, account_id }), or null for the whole squad
    function analyze(matches, who, radius = RADIUS) {
        const same = (p) => !who || (who.account_id && p.account_id ? who.account_id === p.account_id : who.name === p.name);
        const played = matches.flatMap((m) => m.team.filter(same).map((p) => Object.assign({ match_id: m.match_id, rank: n(m.rank) }, p)));
        const landings = cluster(played.filter((p) => p.landing).map((p) => Object.assign({ at: p.landing }, p)), radius).map((c) => {
            const ids = [...new Set(c.items.map((i) => i.match_id))];
            const ranks = ids.map((id) => c.items.find((i) => i.match_id === id).rank);
            return {
                x: c.x, y: c.y, points: c.items.map((i) => i.at), matches: ids.length,
                avgRank: mean(ranks, (r) => r), wins: ranks.filter((r) => r === 1).length,
                kills: mean(c.items, (i) => i.kills), damage: mean(c.items, (i) => i.damage),
                early: c.items.filter((i) => i.death && n(i.survived) < EARLY).length / c.items.length,
            };
        }).sort((a, b) => b.matches - a.matches || a.avgRank - b.avgRank);
        const died = played.filter((p) => p.death);
        const deaths = cluster(died.map((p) => Object.assign({ at: p.death }, p)), radius).map((c) => ({
            x: c.x, y: c.y, points: c.items.map((i) => i.at), count: c.items.length, share: c.items.length / died.length, survived: mean(c.items, (i) => i.survived),
        }));
        const known = landings.filter((l) => l.matches >= MIN_MATCHES);
        const byRank = [...known].sort((a, b) => a.avgRank - b.avgRank || b.damage - a.damage);
        const phase = (from, to) => (died.length ? died.filter((p) => n(p.survived) >= from && n(p.survived) < to).length / died.length : 0);
        return {
            matches: new Set(played.map((p) => p.match_id)).size,
            landings, deaths, died: died.length,
            best: byRank.length > 1 ? byRank[0] : null,
            worst: byRank.length > 1 ? byRank[byRank.length - 1] : null,
            phases: { early: phase(0, EARLY), middle: phase(EARLY, LATE), late: phase(LATE, Infinity) },
        };
    }

    // One match in the shape analyze() needs, from its summary and telemetry. Same as review_for() in app.py
    function fromTelemetry(meta, events, extract) {
        return {
            match_id: meta.match_id, rank: meta.rank,
            team: meta.team_stats.map((p) => {
                const pts = extract(events, { name: p.name, account_id: p.account_id });
                return { name: p.name, account_id: p.account_id, kills: p.kills, damage: p.damage, survived: p.survived, landing: pts.landing[0] || null, death: pts.deaths[pts.deaths.length - 1] || null };
            }),
        };
    }

    return { RADIUS, MIN_MATCHES, cluster, analyze, fromTelemetry };
});
