// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const S = require('../stats.js');
const I = require('../i18n.js');

const rows = [
    { rank: 1, kills: 4, headshots: 2, damage: 500, longest: 120, survived: 1800, map_name: 'Erangel' },
    { rank: 8, kills: 1, headshots: 0, damage: 100, longest: 300, survived: 1200, map_name: 'Erangel' },
    { rank: 40, kills: 1, headshots: 1, damage: 90, longest: 10, survived: 300, map_name: 'Taego' },
];

test('summary over matches', () => {
    const s = S.summarize(rows);
    assert.deepStrictEqual([s.matches, s.wins, s.kills, s.kd, s.killsPerMatch, s.longest, s.avgSurvived], [3, 1, 6, 3, 2, 300, 1100]);
    assert.ok(Math.abs(s.top10 - 2 / 3) < 1e-9);
    assert.strictEqual(s.headshotRate, 0.5);
    assert.strictEqual(s.avgDamage, 230);
});

test('no matches, only wins and bad numbers do not break it', () => {
    for (const v of Object.values(S.summarize([]))) assert.strictEqual(v, 0);
    assert.strictEqual(S.summarize([rows[0]]).kd, 4);
    assert.strictEqual(S.summarize([{ kills: 'x', rank: null }]).kills, 0);
});

test('groups are sorted by matches', () => {
    assert.deepStrictEqual(S.groupBy(rows, 'map_name').map((g) => [g.key, g.matches, g.wins]), [['Erangel', 2, 1], ['Taego', 1, 0]]);
});

test('both languages have the same texts and placeholders', () => {
    const { en, ru } = I.dicts;
    assert.deepStrictEqual(Object.keys(ru).sort(), Object.keys(en).sort());
    const vars = (s) => (s.match(/\{\w+\}/g) || []).sort();
    for (const k of Object.keys(en)) assert.deepStrictEqual(vars(ru[k]), vars(en[k]), k);
});

const match = (kills, damage, rank, survived) => ({ kills, damage, rank, survived });
const block = (n, k) => Array.from({ length: n }, (_, i) => match(k + (i % 2), k * 100 + (i % 3) * 20, 20 - k * 3 - (i % 2), 600 + k * 200 + (i % 2) * 30));

test('trend compares the latest matches with the ones before them', () => {
    assert.strictEqual(S.trend(block(9, 1)), null);
    const up = S.trend([...block(6, 3), ...block(6, 1)]);
    assert.deepStrictEqual([up.size, up.verdict, up.changes.map((c) => c.sign)], [6, 'better', [1, 1, 1, 1]]);
    assert.strictEqual(S.trend([...block(6, 1), ...block(6, 3)]).verdict, 'worse');
    assert.strictEqual(S.trend([...block(6, 2), ...block(6, 2)]).verdict, 'same');
    // At most 20 against 20, older matches are left out
    assert.strictEqual(S.trend([...block(20, 3), ...block(20, 1), ...block(60, 5)]).verdict, 'better');
});

test('one lucky match is not a trend', () => {
    const rows = [match(12, 1500, 10, 900), ...Array.from({ length: 11 }, () => match(1, 150, 10, 900))];
    assert.deepStrictEqual([S.trend(rows).verdict, S.trend(rows).changes[0].sign], ['same', 0]);
});

test('records and teammates', () => {
    assert.deepStrictEqual(S.records(rows).map((r) => [r.key, r.row[r.key]]), [['kills', 4], ['damage', 500], ['longest', 300], ['headshots', 2]]);
    assert.deepStrictEqual(S.records([]), []);
    const withNames = rows.map((r, i) => ({ ...r, mates: i ? ['Bravo', 'Cat'].slice(0, i) : ['Cat'] }));
    assert.deepStrictEqual(S.withMates(withNames).map((g) => [g.key, g.matches, g.wins]), [['Bravo', 2, 0], ['Cat', 2, 1]]);
});

test('by time of day', () => {
    const r = S.byHour([{ h: 23, kills: 2 }, { h: 20, kills: 4 }, { h: 1, kills: 1 }, { h: NaN, kills: 9 }], (x) => x.h);
    assert.deepStrictEqual(r.map((g) => [g.key, g.matches, g.kills]), [[0, 1, 1], [20, 2, 6]]);
});
