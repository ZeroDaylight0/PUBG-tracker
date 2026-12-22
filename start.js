// Search page
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const { t } = I18n;
    const RECENT_KEY = 'pubgTrackerRecent';
    const RECENT_MAX = 6;
    let mode = 'server', storedCount = 0;

    const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; } };
    const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage is disabled */ } };

    function showError(text) { $('error').textContent = text || ''; $('error').hidden = !text; }
    function busy(on) { $('submitBtn').disabled = on; $('submitBtn').textContent = t(on ? 'loadingData' : 'load'); }

    function fill(search) {
        if (search.nickname) $('nickname').value = search.nickname;
        if (search.platform) $('platform').value = search.platform;
        if (search.count) $('matchCount').value = search.count;
        showCount();
    }

    function renderTexts() {
        I18n.apply();
        $('langBtn').lang = I18n.lang === 'ru' ? 'en' : 'ru'; // the font has regional letter shapes
        busy(false);
        $('storedBtn').textContent = t('browse', { n: storedCount });
        const recent = read(RECENT_KEY, []).filter((r) => r && r.nickname);
        const box = $('recent');
        box.hidden = !recent.length;
        box.replaceChildren(Object.assign(document.createElement('small'), { textContent: t('recent') }), ...recent.map((r) => {
            const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: r.nickname });
            b.onclick = () => { fill(r); $('startForm').requestSubmit(); };
            return b;
        }));
    }

    async function search({ nickname, platform, count }) {
        if (mode === 'browser') {
            const key = $('apiKey').value.trim();
            if (!key) throw new Error(t('errKey'));
            PubgData.apiKey.set(key, $('rememberKey').checked);
            const matches = await PubgData.loadMatchesDirect({ key, nickname, platform, count });
            if (!PubgData.saveSession(matches, false, platform)) throw new Error(t('errStorage'));
            return;
        }
        let result;
        try {
            const res = await fetch('start_analysis', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nickname, platform, count, auto_update: $('autoUpdate').checked }),
            });
            result = await res.json();
        } catch (e) {
            throw new Error(t('errServer'));
        }
        if (!result.success) throw new Error(result.error || t('errLoad'));
        PubgData.clearSession();
    }

    $('startForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const s = { nickname: $('nickname').value.trim(), platform: $('platform').value, count: Number($('matchCount').value) };
        if (!s.nickname) { showError(t('errNick')); $('nickname').focus(); return; }
        showError('');
        busy(true);
        try {
            await search(s);
            write(RECENT_KEY, [s, ...read(RECENT_KEY, []).filter((r) => r.nickname !== s.nickname || r.platform !== s.platform)].slice(0, RECENT_MAX));
            location.href = 'index.html';
        } catch (err) {
            showError(I18n.message(err.message) || t('errLoad'));
        } finally {
            busy(false);
        }
    });

    const showCount = () => { const el = $('matchCount'); $('matchValue').textContent = el.value; el.style.setProperty('--fill', `${(el.value - el.min) / (el.max - el.min) * 100}%`); };
    $('matchCount').addEventListener('input', showCount);
    $('demoBtn').addEventListener('click', async () => {
        showError('');
        try { await PubgData.loadDemo(); location.href = 'index.html'; } catch (e) { showError(t('errDemo')); }
    });
    $('storedBtn').addEventListener('click', () => { PubgData.clearSession(); location.href = 'index.html#stored'; });
    $('langBtn').addEventListener('click', () => { I18n.set(I18n.lang === 'ru' ? 'en' : 'ru'); renderTexts(); });

    PubgData.serverInfo().then((info) => {
        mode = info ? 'server' : 'browser';
        storedCount = info && info.stored ? Number(info.stored.matches) || 0 : 0;
        $('storedBtn').hidden = !storedCount;
        $('storedBtn').textContent = t('browse', { n: storedCount });
        $('autoGroup').hidden = mode !== 'server';
        $('browserNote').hidden = $('keyGroup').hidden = mode !== 'browser';
        if (mode === 'browser') {
            $('apiKey').value = PubgData.apiKey.get();
            $('rememberKey').checked = PubgData.apiKey.remembered();
        }
        // A search from the header of the tracker
        let wanted = '';
        try { wanted = sessionStorage.getItem('pubgTrackerFind') || ''; sessionStorage.removeItem('pubgTrackerFind'); } catch (e) { /* storage is disabled */ }
        if (wanted) { $('nickname').value = wanted; $('startForm').requestSubmit(); }
        startZone(mode === 'server' ? 'fetch_image?map_id=Baltic_Main&q=low' : new PubgData.BrowserSource({ matches: [] }).mapUrl('Baltic_Main', 'low'));
    });
    const recent = read(RECENT_KEY, []);
    fill(recent[0] || read('pubgTrackerSearch', {}));
    renderTexts();

    // The zone closes over Erangel once when the page opens
    function startZone(mapUrl) {
        const canvas = $('zoneCanvas'), ctx = canvas.getContext('2d');
        const map = new Image();
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const white = { x: 0.47, y: 0.45, r: 0.17 }, DURATION = 5000;
        let f = still ? 1 : 0, began = null;
        const tiles = new PubgTiles.TileLayer(PubgData.tilesUrl('Baltic_Main'), () => { if (f === 1) draw(); }, () => {});
        function draw() {
            const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
            if (!w || !h) return;
            canvas.width = w * dpr; canvas.height = h * dpr;
            const s = Math.max(w * 1.3, h * 1.3);
            const cx = w > 900 ? (w + 430) / 2 : w / 2, cy = h / 2, ox = cx - white.x * s, oy = cy - white.y * s;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            if (map.naturalWidth) ctx.drawImage(map, ox, oy, s, s);
            tiles.draw(ctx, s, ox, oy, w, h, dpr);
            const r = white.r * s;
            const k = 1 - (1 - f) ** 3, blue = (0.62 + (white.r * 1.6 - 0.62) * k) * s;
            const bx = cx + 0.05 * s * (1 - k), by = cy - 0.03 * s * (1 - k);
            ctx.fillStyle = 'rgba(38, 92, 170, 0.42)';
            ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(bx, by, blue, 0, Math.PI * 2, true); ctx.fill('evenodd');
            ctx.lineWidth = 3; ctx.strokeStyle = '#5b9dff'; ctx.beginPath(); ctx.arc(bx, by, blue, 0, Math.PI * 2); ctx.stroke();
            ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        }
        function step(now) {
            began = began === null ? now : began;
            f = Math.min(1, (now - began) / DURATION);
            draw();
            if (f < 1) requestAnimationFrame(step);
        }
        const go = () => { if (still) draw(); else requestAnimationFrame(step); };
        map.onload = go; map.onerror = go;
        map.src = mapUrl;
        addEventListener('resize', draw);
    }
})();
