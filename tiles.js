// The detailed map in small tiles: only what is on screen is loaded, in the size it needs.
// Works in the browser (window.PubgTiles) and in Node (tests). Tiles are made by tools/make_tiles.py.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PubgTiles = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const TILE = 512, LEVELS = [1, 2, 3, 4]; // level z has 2^z x 2^z tiles
    const KEEP = 160; // tiles in memory, about 1 MB each

    // The smallest level that is sharp for a map drawn `pixels` wide
    const levelFor = (pixels) => LEVELS.find((z) => TILE * 2 ** z >= pixels * 0.8) || LEVELS[LEVELS.length - 1];

    // Tiles of a level inside a w x h window; the map is `size` wide and starts at x, y
    function visible(z, size, x, y, w, h) {
        const n = 2 ** z, side = size / n, out = [];
        const from = (o) => Math.max(0, Math.floor(-o / side)), to = (o, len) => Math.min(n - 1, Math.ceil((len - o) / side) - 1);
        for (let ty = from(y); ty <= to(y, h); ty++) for (let tx = from(x); tx <= to(x, w); tx++) out.push({ z, x: tx, y: ty });
        return out;
    }

    class TileLayer {
        // onLoad: a tile is ready to draw; onMissing: there are no tiles for this map
        constructor(url, onLoad, onMissing) {
            this.url = url; this.onLoad = onLoad; this.onMissing = onMissing;
            this.tiles = new Map(); // "z/x_y" -> Image, oldest first
            this.missing = false; this.any = false; this.timer = 0; this.wanted = [];
        }

        draw(ctx, size, x, y, w, h, dpr) {
            if (this.missing) return;
            const level = levelFor(size * dpr);
            // Lower levels fill the gaps until the sharp tiles arrive
            for (const z of LEVELS.filter((v) => v <= level)) {
                const side = size / 2 ** z, snap = (v) => Math.round(v * dpr) / dpr; // whole pixels: no seams
                for (const c of visible(z, size, x, y, w, h)) {
                    const key = `${z}/${c.x}_${c.y}`, img = this.tiles.get(key);
                    if (!img || !img.ready) continue;
                    this.tiles.delete(key); this.tiles.set(key, img); // used last
                    const left = snap(x + c.x * side), top = snap(y + c.y * side);
                    ctx.drawImage(img, left, top, snap(x + (c.x + 1) * side) - left, snap(y + (c.y + 1) * side) - top);
                }
            }
            this.wanted = [...visible(LEVELS[0], size, x, y, w, h), ...(level > LEVELS[0] ? visible(level, size, x, y, w, h) : [])];
            // While the map moves, only the place where it is after a moment is loaded
            if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; this.load(); }, 60);
        }

        load() {
            for (const c of this.wanted) {
                const key = `${c.z}/${c.x}_${c.y}`;
                if (this.missing || this.tiles.has(key)) continue;
                const img = new Image();
                img.onload = () => { img.ready = this.any = true; this.onLoad(); };
                img.onerror = () => { if (!this.any && !this.missing) { this.missing = true; this.onMissing(); } };
                img.src = this.url + key + '.webp';
                this.tiles.set(key, img);
            }
            for (const key of this.tiles.keys()) { if (this.tiles.size <= KEEP) break; this.tiles.delete(key); }
        }
    }

    return { TILE, LEVELS, levelFor, visible, TileLayer };
});
