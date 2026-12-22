// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const C = require('../compare.js');

const row = (id, extra) => Object.assign({ match_id: id, map_name: 'Erangel', rank: 5, kills: 1, damage: 100, headshots: 0, survived: 600, longest: 50 }, extra);
const A = [row('3', { kills: 4, damage: 400 }), row('2', { map_name: 'Sanhok' }), row('1', { damage: 300, rank: 1 })];
const B = [row('3', { damage: 200 }), row('1', { damage: 300, rank: 1 }), row('0', { damage: 900 })];

test('common matches only', () => {
    assert.deepStrictEqual(C.shared([A, B]).map((rows) => rows.map((r) => r.match_id)), [['3', '1'], ['3', '1']]);
    assert.deepStrictEqual(C.shared([A, []]).map((rows) => rows.length), [0, 0]);
});

test('leaders: ties, less is better, unknown values', () => {
    assert.deepStrictEqual(C.leaders([1, 3, 3, null]), [1, 2]);
    assert.deepStrictEqual(C.leaders([1, 3], -1), [0]);
    assert.deepStrictEqual(C.leaders([2, 2]), []);
    assert.deepStrictEqual(C.leaders([null, 5]), []);
});

test('table', () => {
    const t = Object.fromEntries(C.table([A, B, []]).map((r) => [r.key, r]));
    assert.deepStrictEqual(t.killsPerMatch.values, [2, 1, null]);
    assert.deepStrictEqual(t.killsPerMatch.best, [0]);
    assert.deepStrictEqual(t.avgDamage.best, [1]);
    assert.deepStrictEqual(t.avgRank.best, []);
});

test('who does the work', () => {
    const r = C.carry([A, B]);
    assert.strictEqual(r.matches, 2);
    assert.deepStrictEqual(r.players.map((p) => p.first), [2, 1]); // equal damage in match 1 counts for both
    assert.strictEqual(r.players[0].damage, 700 / 1200);
    assert.deepStrictEqual(C.carry([A, []]).players[0], { damage: 0, kills: 0, first: 0 });
});

test('by map', () => {
    assert.deepStrictEqual(C.byMap([A, B], 'avgDamage').map((r) => [r.map, r.matches, r.values, r.best]), [['Erangel', 3, [350, 1400 / 3], [1]], ['Sanhok', 1, [100, null], []]]);
});

test('by season', () => {
    const season = (number, kills, current = false) => ({ number, current, stats: { normal: { squad: { roundsPlayed: 20, wins: 0, losses: 20, kills, damageDealt: 2000 } } } });
    const r = C.bySeason([{ seasons: [season(9, 40, true), season(8, 20)] }, { seasons: [season(9, 30, true), { number: 8, stats: null }] }, null], 'normal', 'kd');
    assert.deepStrictEqual(r.map((x) => [x.number, x.current, x.values, x.best]), [[8, false, [1, null, null], []], [9, true, [2, 1.5, null], [0]]]);
    assert.deepStrictEqual(C.bySeason([null], 'normal', 'kd'), []);
});
