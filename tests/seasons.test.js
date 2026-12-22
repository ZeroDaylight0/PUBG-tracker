// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const P = require('../seasons.js');
const D = require('../pubg-data.js');

const id = (n) => `division.bro.official.pc-2018-${n}`;
const season = (n, current, off) => ({ id: id(n), attributes: { isCurrentSeason: !!current, isOffseason: !!off } });
const list = { data: [{ id: 'division.bro.official.2018-09', attributes: {} }, season(29), season(30), season(31, true), season(32)] };
const normal = (rounds, wins, kills, damage) => ({ roundsPlayed: rounds, wins, losses: rounds - wins, top10s: rounds / 2, kills, damageDealt: damage, headshotKills: kills / 4, longestKill: 200 });

test('season list: newest first, no future and no regional seasons', () => {
    assert.deepStrictEqual(P.parseSeasons(list).map((s) => [s.number, s.current]), [[31, true], [30, false], [29, false]]);
    assert.deepStrictEqual(P.parseSeasons({}), []);
});

test('modes are added up, empty ones are skipped', () => {
    const stats = { normal: P.playedModes({ data: { attributes: { gameModeStats: { squad: normal(10, 2, 24, 3000), duo: normal(30, 0, 16, 5000), solo: normal(0, 0, 0, 0) } } } }, 'gameModeStats') };
    assert.deepStrictEqual(Object.keys(stats.normal), ['squad', 'duo']);
    const all = P.summarize(stats, 'normal', '');
    assert.deepStrictEqual([all.rounds, all.wins, all.avgDamage, all.top10, all.headshotRate], [40, 2, 200, 0.5, 0.25]);
    assert.strictEqual(all.kd, 40 / 38);
    assert.strictEqual(P.summarize(stats, 'normal', 'squad').kd, 3);
    assert.strictEqual(P.summarize(stats, 'ranked', ''), null);
    assert.strictEqual(P.summarize(null, 'normal', ''), null);
});

test('ranked: shares are weighted by matches, the rank comes from the best mode', () => {
    const mode = (rounds, ratio, points, tier) => ({ roundsPlayed: rounds, wins: 1, kills: 10, deaths: 5, damageDealt: 1000, top10Ratio: ratio, avgRank: 8, currentRankPoint: points, currentTier: { tier, subTier: '3' }, bestTier: { tier, subTier: '1' } });
    const s = P.summarize({ ranked: { squad: mode(30, 0.5, 2100, 'Gold'), 'squad-fpp': mode(10, 0.1, 2600, 'Platinum') } }, 'ranked', '');
    assert.ok(Math.abs(s.top10 - 0.4) < 1e-9);
    assert.deepStrictEqual([s.points, s.tier, s.kd, s.avgRank], [2600, { tier: 'Platinum', sub: '3' }, 2, 8]);
});

test('comparison leaves out seasons with few matches', () => {
    const seasons = [[33, 3], [32, 20], [31, 0], [30, 20], [29, 60]].map(([number, rounds]) => ({ number, stats: { normal: rounds ? { squad: normal(rounds, 0, rounds * (number === 32 ? 2 : 1), rounds * 100) } : {} } }));
    const rows = P.rows(seasons, 'normal', '');
    assert.deepStrictEqual(rows.map((r) => r.prev && r.prev.number), [32, 30, 30, 29, null]);
    const c = P.compare(rows);
    assert.deepStrictEqual([c.now.number, c.now.sum.kd, c.before.kd, c.seasons], [32, 2, 1, 2]);
    assert.strictEqual(P.compare(rows.slice(4)), null);
});

test('browser mode loads seasons one by one and reports errors', async () => {
    const urls = [];
    let failing = false;
    const fake = async (url) => {
        urls.push(url.split('/shards/')[1]);
        if (failing) return { ok: false, status: 401 };
        if (url.endsWith('/seasons')) return { ok: true, status: 200, json: async () => list };
        if (url.endsWith('/ranked')) return { ok: false, status: 404 };
        return { ok: true, status: 200, json: async () => ({ data: { attributes: { gameModeStats: { squad: normal(10, 1, 9, 1000) } } } }) };
    };
    const settle = () => new Promise((r) => setTimeout(r, 20));
    const loader = new D.SeasonLoader('steam', 'key', fake);
    const first = await loader.state('account.a', 2);
    assert.deepStrictEqual([first.pending, first.total, first.seasons.map((s) => s.stats)], [2, 3, [null, null]]);
    await settle();
    const done = await loader.state('account.a', 2);
    assert.deepStrictEqual([done.pending, done.error, done.seasons[0].stats.ranked], [0, null, {}]);
    assert.deepStrictEqual(urls, ['steam/seasons', `steam/players/account.a/seasons/${id(31)}`, `steam/players/account.a/seasons/${id(31)}/ranked`,
        `steam/players/account.a/seasons/${id(30)}`, `steam/players/account.a/seasons/${id(30)}/ranked`]);

    failing = true;
    const other = new D.SeasonLoader('steam', 'key', fake);
    other.list = P.parseSeasons(list);
    await other.state('account.b', 1);
    await settle();
    const failed = await other.state('account.b', 1);
    assert.deepStrictEqual([failed.pending, /401/.test(failed.error)], [0, true]);
});
