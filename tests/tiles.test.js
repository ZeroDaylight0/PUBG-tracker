// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const T = require('../tiles.js');

test('the level follows the size on the screen', () => {
    assert.equal(T.levelFor(600), 1);
    assert.equal(T.levelFor(2000), 2);
    assert.equal(T.levelFor(5000), 3);
    assert.equal(T.levelFor(8000), 4);
    assert.equal(T.levelFor(90000), 4);
});

test('only tiles inside the window are loaded', () => {
    assert.equal(T.visible(2, 400, 0, 0, 400, 400).length, 16);
    assert.deepEqual(T.visible(2, 400, -100, -200, 100, 100), [{ z: 2, x: 1, y: 2 }]);
    assert.deepEqual(T.visible(2, 400, 350, 350, 400, 400), [{ z: 2, x: 0, y: 0 }]);
    assert.deepEqual(T.visible(4, 8000, 9000, 0, 1000, 1000), []);
    assert.deepEqual(T.visible(4, 8000, -8000, 0, 1000, 1000), []);
    // A screen full of the largest level stays far below what is kept in memory
    assert.ok(T.visible(4, 8192, -1000, -1000, 3840, 2160).length < 60);
});
