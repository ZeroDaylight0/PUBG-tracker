// Glass edges that bend what is behind them, like a thick lens.
// Chromium can run an SVG filter on the backdrop; other browsers keep the plain blur from app.css.
(function () {
    'use strict';
    const chromium = !!navigator.userAgentData && CSS.supports('backdrop-filter', 'url(#x)');
    const calm = matchMedia('(prefers-reduced-transparency: reduce)').matches;
    if (!chromium || calm) return;

    const NS = 'http://www.w3.org/2000/svg';
    const BEND = 34; // how far the edge pulls the picture, px
    const RIM = 22; // width of the bent edge, px
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', 0); svg.setAttribute('height', 0);
    svg.style.position = 'absolute';
    document.body.append(svg);

    // Red and green hold the shift along x and y; 128 means no shift
    function lensMap(w, h, radius) {
        const k = 0.5; // half resolution is enough for a smooth map
        const cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d'), img = ctx.createImageData(cw, ch), d = img.data;
        for (let y = 0; y < ch; y++) {
            for (let x = 0; x < cw; x++) {
                // Distance to the edge of a rounded rectangle, and the direction to that edge
                const px = (x + 0.5) / k - w / 2, py = (y + 0.5) / k - h / 2;
                const qx = Math.abs(px) - w / 2 + radius, qy = Math.abs(py) - h / 2 + radius;
                let nx = 0, ny = 0, inside;
                if (qx > 0 && qy > 0) {
                    const len = Math.hypot(qx, qy);
                    nx = qx / len; ny = qy / len; inside = radius - len;
                } else if (qx > qy) { nx = 1; inside = radius - qx; } else { ny = 1; inside = radius - qy; }
                const f = Math.min(1, Math.max(0, 1 - inside / RIM)) ** 2;
                const i = (y * cw + x) * 4;
                d[i] = 128 - Math.sign(px) * nx * f * 127;
                d[i + 1] = 128 - Math.sign(py) * ny * f * 127;
                d[i + 2] = 128; d[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        return canvas.toDataURL();
    }

    function node(name, attrs, parent) {
        const el = document.createElementNS(NS, name);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        parent.append(el);
        return el;
    }

    document.querySelectorAll('[data-lens]').forEach((el, i) => {
        const id = `lens-${i}`;
        const filter = node('filter', { id, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', x: 0, y: 0 }, svg);
        const image = node('feImage', { x: 0, y: 0, result: 'map', preserveAspectRatio: 'none' }, filter);
        node('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: BEND * 2, xChannelSelector: 'R', yChannelSelector: 'G' }, filter);
        let last = '';
        new ResizeObserver(() => {
            const w = el.offsetWidth, h = el.offsetHeight;
            if (!w || !h || last === `${w}x${h}`) return;
            last = `${w}x${h}`;
            const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
            for (const n of [filter, image]) { n.setAttribute('width', w); n.setAttribute('height', h); }
            image.setAttribute('href', lensMap(w, h, radius));
            el.style.setProperty('--lens', `url(#${id})`);
        }).observe(el);
    });
})();
