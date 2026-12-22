// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../replay.js');
const T = require('../telemetry.js');

const START = Date.parse('2026-01-01T00:00:00Z');
const iso = (t) => new Date(START + t * 1000).toISOString();
const ch = (n, x, extra) => Object.assign({ name: n, teamId: 1, accountId: `account.${n}`, location: { x, y: 100, z: 0 } }, extra);
const pos = (t, c) => ({ _T: 'LogPlayerPosition', _D: iso(t), character: c });
const build = (events) => R.build(events, { startTime: START });
const track = (r, n) => r.tracks.find((x) => x.name === n);

test('positions are interpolated and lobby positions are skipped', () => {
    const r = build([pos(-30, ch('A', 9999)), pos(10, ch('A', 1000)), pos(20, ch('A', 2000))]);
    const a = track(r, 'A');
    assert.strictEqual(R.playerAt(a, 5), null);
    assert.strictEqual(R.playerAt(a, 15).x, 1500);
    assert.strictEqual(R.playerAt(a, 99).x, 2000);
    assert.strictEqual(r.duration, 20);
});

test('knocked, revived, dead and back again', () => {
    const r = build([
        pos(10, ch('A', 1000)),
        { _T: 'LogPlayerMakeGroggy', _D: iso(20), attacker: ch('E', 5000), victim: ch('A', 1000) },
        { _T: 'LogPlayerRevive', _D: iso(30), reviver: ch('B', 1100), victim: ch('A', 1000) },
        { _T: 'LogPlayerKillV2', _D: iso(40), killer: ch('E', 5000), victim: ch('A', 1000), killerDamageInfo: { damageCauserName: 'WeapHK416_C', damageTypeCategory: 'Damage_Gun', distance: 4000 } },
        pos(50, ch('A', 7000)), // a position alone does not bring anyone back
        { _T: 'LogParachuteLanding', _D: iso(200), character: ch('A', 9000) },
        pos(210, ch('A', 9500)),
    ]);
    const at = (t) => R.playerAt(track(r, 'A'), t).state;
    assert.deepStrictEqual([15, 25, 35, 45, 100, 205].map(at), ['up', 'down', 'up', 'dead', 'dead', 'up']);
    assert.strictEqual(R.playerAt(track(r, 'A'), 45).x, 1000);
    assert.deepStrictEqual(R.recentFeed(r, 45, 10, 5).map((k) => [k.killer.name, k.victim.name, k.weapon, k.dist]), [['E', 'A', 'M416', 40]]);
    assert.strictEqual(R.recentFeed(r, 39, 10, 5).length, 0);
    assert.strictEqual(R.recentFeed(r, 60, 10, 5).length, 0);
});

test('zone: blue moves smoothly, white jumps', () => {
    const z = (t, blue, white, alive) => ({ _T: 'LogGameStatePeriodic', _D: iso(t), gameState: { numAlivePlayers: alive, safetyZonePosition: { x: 0, y: 0 }, safetyZoneRadius: blue, poisonGasWarningPosition: { x: 0, y: 0 }, poisonGasWarningRadius: white } });
    const r = build([z(10, 1000, 0, 90), z(20, 800, 500, 80)]);
    assert.strictEqual(R.zoneAt(r, 5), null);
    assert.strictEqual(R.zoneAt(r, 15).blue.r, 900);
    assert.strictEqual(R.zoneAt(r, 15).white, null);
    assert.deepStrictEqual([R.zoneAt(r, 20).white.r, R.zoneAt(r, 20).alive], [500, 80]);
});

test('zone: the last circle closes to nothing and the clock knows when the blue circle moves', () => {
    const z = (t, r, x = 5) => ({ _T: 'LogGameStatePeriodic', _D: iso(t), gameState: { safetyZonePosition: { x, y: 5 }, safetyZoneRadius: r, blackZonePosition: { x: 1, y: 2 }, blackZoneRadius: t === 20 ? 30 : 0 } });
    const r = build([z(0, 1000), z(10, 1000), z(20, 800), z(30, 500), z(40, 500), z(50, 0, 0)]);
    assert.deepStrictEqual(r.moves, [{ from: 10, to: 30 }, { from: 40, to: 50 }]);
    assert.deepStrictEqual(R.zoneClock(r, 4), { closing: false, left: 6 });
    assert.deepStrictEqual(R.zoneClock(r, 12), { closing: true, left: 18 });
    assert.deepStrictEqual(R.zoneClock(r, 30), { closing: false, left: 10 });
    assert.strictEqual(R.zoneClock(r, 50), null);
    assert.deepStrictEqual(R.zoneAt(r, 60).blue, { x: 5, y: 5, r: 0 });
    assert.strictEqual(R.zoneAt(r, 45).blue.r, 250);
    assert.strictEqual(R.zoneAt(r, 20).black.r, 30);
    assert.strictEqual(R.zoneAt(r, 30).black, null);
    assert.strictEqual(build([z(0, 0), z(10, 900)]).zones[0].blue, null); // not announced yet is not the same as closed
});

test('demo: blue only shrinks and always contains white', () => {
    for (const m of JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'demo', 'matches.json'), 'utf8'))) {
        const events = JSON.parse(fs.readFileSync(path.join(__dirname, '..', m.telemetry), 'utf8'));
        const data = T.parse(events, m.team_stats.map((s) => s.name), {});
        const r = R.build(events, { startTime: data.startTime });
        r.zones.forEach((z, i) => assert.ok(!i || z.blue.r <= r.zones[i - 1].blue.r + 1, `${m.match_id} blue never grows`));
        for (const z of r.zones) {
            if (z.white) assert.ok(Math.hypot(z.white.x - z.blue.x, z.white.y - z.blue.y) + z.white.r <= z.blue.r + 3, `${m.match_id} white is inside blue at ${z.t}`);
        }
    }
});

test('empty or broken telemetry', () => {
    assert.strictEqual(build([]).duration, 0);
    assert.strictEqual(build([null, {}, { _T: 'LogPlayerPosition', _D: iso(1) }, { _T: 'LogPlayerKillV2', _D: iso(2) }]).tracks.length, 0);
});

test('demo: white circles are nested and the alive count matches the kill feed', () => {
    for (const m of JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'demo', 'matches.json'), 'utf8'))) {
        const events = JSON.parse(fs.readFileSync(path.join(__dirname, '..', m.telemetry), 'utf8'));
        const data = T.parse(events, m.team_stats.map((s) => s.name), {});
        data.phases.slice(1).forEach((p, i) => {
            const outer = data.phases[i].white;
            assert.ok(Math.hypot(p.white.x - outer.x, p.white.y - outer.y) + p.white.r <= outer.r + 2, `${m.match_id} circle ${i + 2}`);
        });
        const r = R.build(events, { startTime: data.startTime });
        assert.strictEqual(r.zones.at(-1).alive, m.players - r.feed.filter((k) => k.t <= r.zones.at(-1).t).length, m.match_id);
        assert.strictEqual(r.tracks.length, m.players, m.match_id);
    }
});
