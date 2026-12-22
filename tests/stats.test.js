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
