// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../review.js');
const H = require('../heatmap.js');

const player = (name, landing, death, extra) => ({ name, account_id: `account.${name}`, kills: 1, damage: 100, survived: 200, landing, death, ...extra });
const near = [100000, 100000], far = [500000, 500000];
const matches = [
    { match_id: 'a', rank: 2, team: [player('A', near, far, { survived: 1500 }), player('B', [110000, 100000], far, { survived: 1300 })] },
    { match_id: 'b', rank: 4, team: [player('A', near, far), player('B', far, near)] },
    { match_id: 'c', rank: 3, team: [player('A', [90000, 100000], null)] },
    { match_id: 'd', rank: 20, team: [player('A', far, far)] },
    { match_id: 'e', rank: 24, team: [player('A', far, far)] },
];

test('near points become one place, biggest first', () => {
    const c = R.cluster([[0, 0], [10, 0], [500, 0], [0, 10]].map((at) => ({ at })), 50);
    assert.deepStrictEqual(c.map((g) => g.items.length), [3, 1]);
    assert.deepStrictEqual(R.cluster([], 50), []);
});

test('best and worst landing of the squad', () => {
    const r = R.analyze(matches, null);
    assert.strictEqual(r.matches, 5);
    assert.deepStrictEqual(r.landings.map((l) => [l.matches, l.avgRank]), [[3, 3], [3, 16]]);
    assert.strictEqual(r.best, r.landings[0]);
    assert.strictEqual(r.worst, r.landings[1]);
    assert.strictEqual(r.worst.early, 1);
    assert.deepStrictEqual([r.died, r.deaths[0].count, r.deaths[1].count], [6, 5, 1]);
    assert.ok(Math.abs(r.phases.early + r.phases.middle + r.phases.late - 1) < 1e-9);
    assert.strictEqual(r.phases.late, 2 / 6);
});

test('one player, and too few matches for a conclusion', () => {
    const r = R.analyze(matches, { name: 'B', account_id: 'account.B' });
    assert.deepStrictEqual([r.matches, r.landings.length, r.best, r.worst], [2, 2, null, null]);
    const none = R.analyze([], null);
    assert.deepStrictEqual([none.matches, none.died, none.deaths, none.phases.early], [0, 0, [], 0]);
});

test('demo matches give a review with conclusions', () => {
    const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
    const same = read('demo/matches.json').filter((m) => m.map === 'Baltic_Main');
    const r = R.analyze(same.map((m) => R.fromTelemetry(m, read(m.telemetry), H.extractPoints)), null);
    assert.strictEqual(r.matches, same.length);
    assert.ok(r.best && r.worst && r.best.avgRank < r.worst.avgRank);
    assert.strictEqual(r.died, same.reduce((n, m) => n + (m.rank === 1 ? 0 : m.team_stats.length), 0));
});
