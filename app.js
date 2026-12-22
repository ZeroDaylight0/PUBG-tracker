// Tactical map, match replay and statistics (index.html)
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const { t } = I18n;
    // Squad marker colours follow the numbers 1-4 in the game
    const SQUAD_COLORS = ['#e0b012', '#e5622a', '#3d93f0', '#4fae4a'];
    const MODE_NAMES = { 'squad-fpp': 'Squad FPP', squad: 'Squad TPP', 'duo-fpp': 'Duo FPP', duo: 'Duo TPP', 'solo-fpp': 'Solo FPP', solo: 'Solo TPP' };
    const OWN_EVENTS = new Set(['KILL', 'FINISH', 'KNOCK', 'REVIVE']);
    const WORLD = 2048; // the map is drawn as a WORLD x WORLD square before zooming
    const MIN_SCALE = 0.1, MAX_SCALE = 40;
    const STORED_PAGE_SIZE = 15;
    const TRAIL_SECONDS = 120;
    // Snow and sand: the glass over these maps is darker, so white text stays readable
    const BRIGHT_MAPS = new Set(['DihorOtok_Main', 'Desert_Main']);
    const PREFS_KEY = 'pubgTrackerLayers';

    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Numbers from match data go into HTML: never trust them to be numbers
    const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const fmtInt = (v) => Math.round(num(v)).toLocaleString(I18n.lang);
    const fmtDec = (v, d) => num(v).toLocaleString(I18n.lang, { minimumFractionDigits: d, maximumFractionDigits: d });
    const fmtPct = (v) => `${Math.round(num(v) * 100)}%`;
    const fmtClock = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
    const fmtMode = (m) => MODE_NAMES[m] || String(m || '').replace(/-/g, ' ');
    // Local time of the viewer; the preformatted date is UTC and only a fallback
    function fmtDate(m) {
        const d = new Date(m.created_at || NaN);
        return isNaN(d) ? String(m.date || '') : d.toLocaleString(I18n.lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
    const press = (buttons, on) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(on(b))));

    // --- Map symbols: shape and colour both tell the event type ---
    const SYMBOLS = {
        landing(ctx) { disc(ctx, '#86c25f'); ctx.beginPath(); ctx.moveTo(0, 4.5); ctx.lineTo(-4.5, -3); ctx.lineTo(4.5, -3); ctx.closePath(); ctx.fillStyle = '#14170f'; ctx.fill(); },
        KILL(ctx) { disc(ctx, '#d8412b'); cross(ctx, '#fff', 3.6); },
        KNOCK(ctx) { disc(ctx, '#14170f', '#f2b01e'); cross(ctx, '#f2b01e', 3.2); },
        KNOCKED(ctx) { disc(ctx, '#a86ad8'); stroke(ctx, '#fff', [[-4, -2], [0, 3], [4, -2]]); },
        REVIVE(ctx) { disc(ctx, '#2f8f4e'); stroke(ctx, '#fff', [[-4, 0], [4, 0]]); stroke(ctx, '#fff', [[0, -4], [0, 4]]); },
        DEATH(ctx) {
            disc(ctx, '#ece7d6'); ctx.fillStyle = '#14170f';
            ctx.beginPath(); ctx.arc(0, -1, 4.8, 0, Math.PI * 2); ctx.rect(-2.6, 2, 5.2, 4); ctx.fill();
            ctx.fillStyle = '#ece7d6'; ctx.beginPath(); ctx.arc(-1.9, -0.8, 1.4, 0, Math.PI * 2); ctx.arc(1.9, -0.8, 1.4, 0, Math.PI * 2); ctx.fill();
        },
        crate(ctx) { ctx.fillStyle = '#c8402c'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.fillRect(-6, -5, 12, 10); ctx.strokeRect(-6, -5, 12, 10); ctx.fillStyle = '#3d7fc4'; ctx.fillRect(-5.2, -4.2, 10.4, 3.6); },
    };
    SYMBOLS.FINISH = SYMBOLS.KILL;
    SYMBOLS.REVIVED = SYMBOLS.REVIVE;
    function disc(ctx, fill, ring) {
        ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
        ctx.lineWidth = 1.8; ctx.strokeStyle = ring || '#14170f'; ctx.stroke();
    }
    function stroke(ctx, color, pts) {
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    }
    function cross(ctx, color, s) { stroke(ctx, color, [[-s, -s], [s, s]]); stroke(ctx, color, [[s, -s], [-s, s]]); }
    function paintSymbols(rootEl) {
        rootEl.querySelectorAll('canvas[data-symbol]').forEach((c) => {
            c.width = c.height = 40;
            const ctx = c.getContext('2d');
            ctx.setTransform(2, 0, 0, 2, 20, 20);
            (SYMBOLS[c.dataset.symbol] || SYMBOLS.DEATH)(ctx);
        });
    }

    // Canvas pixels follow the screen density, so lines and text stay sharp
    function fitCanvas(canvas) {
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.clientWidth, h = canvas.clientHeight;
        const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
        if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return { ctx, w, h };
    }

    class Tracker {
        constructor() {
            this.canvas = $('mapCanvas');
            this.scale = 1; this.offsetX = 0; this.offsetY = 0;
            this.loadToken = 0; this.statsToken = 0; this.storedToken = 0;
            this.time = null; // seconds since the match start, or null for the whole match
            this.playing = false;
            this.stored = { page: 1 };
            this.recent = [];
            this.statsMetric = 'damage';
            this.heat = { on: false, scope: 'match', layers: new Set(PubgHeatmap.LAYERS.filter((l) => l.on).map((l) => l.id)), image: null, token: 0, cache: new Map() };
            this.init();
        }

        async init() {
            this.setupPointer();
            this.setupControls();
            this.renderTexts();
            this.source = await PubgData.getSource();
            if (!this.source) { location.replace('start.html'); return; }
            this.layers = Object.assign({ squad: true, zones: true, plane: true, others: true, follow: false, hd: this.source.mode === 'server' }, this.readPrefs());
            document.querySelectorAll('[data-layer]').forEach((el) => { el.checked = !!this.layers[el.dataset.layer]; });
            this.renderTexts();
            let list, dict;
            try {
                [list, dict] = await Promise.all([this.source.list(), this.source.dictionaries()]);
            } catch (err) { this.notice(I18n.message(err.message)); return; }
            this.dictionaries = dict;
            this.recent = list;
            const storedCount = this.source.stored ? await this.setupStored() : 0;
            if (!list.length && !storedCount) { location.replace('start.html'); return; }
            this.renderRecent();
            new ResizeObserver(() => this.resize()).observe($('viewport'));
            if (list.length && location.hash !== '#stored') this.loadMatch(num(list[0].id), `r-${num(list[0].id)}`);
            else { this.showTab('stored'); this.loadStoredPage(1, true); }
        }

        readPrefs() {
            try {
                const saved = JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
                return Object.fromEntries(Object.entries(saved).filter(([, v]) => typeof v === 'boolean'));
            } catch (e) { return {}; }
        }

        // Everything that depends on the language
        renderTexts() {
            I18n.apply();
            if (this.source) {
                $('modeBadge').hidden = this.source.mode === 'server';
                $('modeBadge').textContent = t(this.source.mode === 'demo' ? 'demoData' : 'browserMode');
            }
            const scope = $('heatScope').options;
            scope[0].textContent = t('scopeMatch');
            scope[1].textContent = t(this.source && this.source.mode === 'server' ? 'scopeStored' : 'scopeLoaded');
            $('heatLayers').innerHTML = PubgHeatmap.LAYERS.map((l) => `<label><input type="checkbox" data-heat="${l.id}" ${this.heat.layers.has(l.id) ? 'checked' : ''}>${esc(t(`heat_${l.id}`))}</label>`).join('');
            const legend = [['landing', 'landing'], ['KILL', 'legendKill'], ['KNOCK', 'legendKnock'], ['KNOCKED', 'legendKnocked'], ['REVIVE', 'legendRevive'], ['DEATH', 'legendDeath'], ['crate', 'crate']];
            $('legend').innerHTML = legend.map(([s, key]) => `<span><canvas data-symbol="${s}"></canvas>${esc(t(key))}</span>`).join('');
            paintSymbols($('legend'));
            $('langBtn').lang = I18n.lang === 'ru' ? 'en' : 'ru'; // the font has regional letter shapes
            this.renderPlayButton();
        }

        changeLanguage() {
            I18n.set(I18n.lang === 'ru' ? 'en' : 'ru');
            this.renderTexts();
            if (!this.source) return;
            this.renderRecent();
            if (this.filters) { this.renderFilters(); this.loadStoredPage(this.stored.page); }
            if (this.data) { this.renderTitle(); this.renderLobby(); this.renderSquad(); this.renderPlayer(); this.updateHeatmap(); this.render(); }
            if ($('main').dataset.view === 'stats') this.renderStats();
        }

        loader(text) { $('loader').hidden = !text; $('loaderText').textContent = text || ''; }
        notice(text) {
            if (text !== undefined) this.message = text;
            const shown = this.message || (this.hdLoading ? t('loadingHd') : '');
            $('mapNotice').hidden = !shown; $('mapNotice').textContent = shown;
        }

        setupControls() {
            $('langBtn').onclick = () => this.changeLanguage();
            document.querySelector('.bar .seg').onclick = (e) => { const b = e.target.closest('[data-view]'); if (b) this.showView(b.dataset.view); };
            document.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-side]'); if (b) this.showSide(b.dataset.side); };
            document.querySelectorAll('[data-layer]').forEach((el) => {
                el.onchange = () => {
                    if (!this.layers) return;
                    this.layers[el.dataset.layer] = el.checked;
                    try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.layers)); } catch (e) { /* storage is disabled */ }
                    if (el.dataset.layer === 'hd' && this.meta) this.loadMapImages(this.meta.map, this.loadToken);
                    this.render();
                };
            });
            $('heatToggle').onchange = (e) => { this.heat.on = e.target.checked; this.updateHeatmap(); };
            $('heatScope').onchange = (e) => { this.heat.scope = e.target.value; this.updateHeatmap(); };
            $('heatLayers').onchange = (e) => {
                const id = e.target.dataset.heat;
                if (!id) return;
                if (e.target.checked) this.heat.layers.add(id); else this.heat.layers.delete(id);
                this.updateHeatmap();
            };
            // Only one card fits next to the kill feed
            const pops = [...document.querySelectorAll('.pop')];
            pops.forEach((p) => p.addEventListener('toggle', () => { if (p.open) pops.forEach((o) => { if (o !== p) o.open = false; }); }));
            $('zoomIn').onclick = () => this.zoomAt(1.5);
            $('zoomOut').onclick = () => this.zoomAt(1 / 1.5);
            $('zoomFit').onclick = () => { this.fitMap(); this.render(); };
            $('playBtn').onclick = () => this.play(!this.playing);
            $('wholeBtn').onclick = () => this.setTime(null);
            $('squad').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) this.selectPlayer(this.meta.team_stats[+b.dataset.i].name); };
            $('log').onclick = (e) => {
                const b = e.target.closest('[data-ev]');
                if (!b) return;
                const ev = this.player().timeline[+b.dataset.ev];
                if (ev.t != null && this.replay) this.setTime(ev.t);
                this.focusOn(ev.loc);
            };

            const track = $('tapeTrack');
            const seek = (e) => {
                const r = track.getBoundingClientRect();
                this.setTime(clamp((e.clientX - r.left) / r.width, 0, 1) * this.replay.duration);
            };
            track.addEventListener('pointerdown', (e) => { if (!this.replay) return; track.setPointerCapture(e.pointerId); this.play(false); seek(e); });
            track.addEventListener('pointermove', (e) => { if (this.replay && track.hasPointerCapture(e.pointerId)) seek(e); });
            document.addEventListener('keydown', (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || !this.replay || $('main').dataset.view !== 'map') return;
                if (e.target.closest('input, select, summary') || (e.key === ' ' && e.target.closest('button, a'))) return;
                const now = this.time || 0;
                const keys = {
                    ' ': () => this.play(!this.playing), ArrowLeft: () => this.setTime(now - 10), ArrowRight: () => this.setTime(now + 10),
                    Home: () => this.setTime(0), End: () => this.setTime(this.replay.duration), Escape: () => this.setTime(null),
                };
                if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
            });
        }

        showView(view) {
            $('main').dataset.view = view;
            press(document.querySelectorAll('.bar [data-view]'), (b) => b.dataset.view === view);
            if (view === 'stats') { this.play(false); this.renderStats(); }
        }

        showSide(side) {
            press(document.querySelectorAll('[data-side]'), (b) => b.dataset.side === side);
            $('log').hidden = side !== 'log';
            $('details').hidden = side !== 'details';
            $('lobby').hidden = side !== 'lobby';
        }

        // --- Match lists ---
        matchHtml(m, key, ids) {
            const rank = num(m.rank);
            return `<button type="button" class="match" data-key="${esc(key)}" ${Object.entries(ids).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
                <span class="place ${rank === 1 ? 'win' : rank <= 10 ? 'top' : ''}">${esc(t('place', { n: rank }))}</span>
                <span class="what"><b>${esc(m.map)}</b><small>${m.player ? `${esc(m.player)}, ` : ''}${esc(fmtMode(m.mode))}</small><small>${esc(fmtDate(m))}</small></span>
                <span class="nums">${[['kills', num(m.kills)], ['knocks', num(m.knocks)], ['damage', fmtInt(m.damage)], ['survived', fmtClock(num(m.survived))]].map(([k, v]) => `<span>${esc(t(k))}<b>${v}</b></span>`).join('')}</span>
            </button>`;
        }

        renderRecent() {
            const el = $('matchList');
            el.innerHTML = this.recent.map((m) => this.matchHtml(m, `r-${num(m.id)}`, { id: num(m.id) })).join('');
            el.onclick = (e) => { const b = e.target.closest('[data-key]'); if (b) this.openMatch(num(b.dataset.id), b.dataset.key); };
            this.markSelected();
        }

        openMatch(ref, key) { this.showView('map'); return this.loadMatch(ref, key); }

        async setupStored() {
            try { this.filters = await this.source.historyFilters(); } catch (e) { return 0; }
            const count = num(this.filters.counts && this.filters.counts.matches);
            $('historyTabs').hidden = false;
            $('storedCount').textContent = count;
            this.renderFilters();
            ['fltPlayer', 'fltMap', 'fltMode'].forEach((id) => { $(id).onchange = () => this.loadStoredPage(1); });
            $('historyTabs').onclick = (e) => {
                const b = e.target.closest('[data-tab]');
                if (!b) return;
                this.showTab(b.dataset.tab);
                if (b.dataset.tab === 'stored') this.loadStoredPage(this.stored.page);
            };
            $('pagePrev').onclick = () => this.loadStoredPage(this.stored.page - 1);
            $('pageNext').onclick = () => this.loadStoredPage(this.stored.page + 1);
            $('storedList').onclick = (e) => {
                const b = e.target.closest('[data-key]');
                if (b) this.openMatch({ match_id: b.dataset.mid, account_id: b.dataset.acc }, b.dataset.key);
            };
            return count;
        }

        renderFilters() {
            const f = this.filters;
            const fill = (id, all, items) => {
                const el = $(id), value = el.value;
                el.innerHTML = [['', t(all)], ...items].map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
                el.value = value;
            };
            fill('fltPlayer', 'allPlayers', f.players.map((p) => [p.account_id, `${p.name} (${num(p.matches)})`]));
            fill('fltMap', 'allMaps', f.maps.map((m) => [m.id, m.name]));
            fill('fltMode', 'allModes', f.modes.map((m) => [m, fmtMode(m)]));
        }

        showTab(tab) {
            press(document.querySelectorAll('#historyTabs [data-tab]'), (b) => b.dataset.tab === tab);
            $('matchList').hidden = tab !== 'recent';
            $('storedPanel').hidden = tab !== 'stored';
        }

        async loadStoredPage(page, openFirst) {
            const token = ++this.storedToken;
            const params = { player: $('fltPlayer').value, map: $('fltMap').value, mode: $('fltMode').value, page: Math.max(1, page), per_page: STORED_PAGE_SIZE };
            let res;
            try { res = await this.source.history(params); } catch (e) {
                if (token === this.storedToken) $('storedList').innerHTML = `<p class="empty">${esc(I18n.message(e.message))}</p>`;
                return;
            }
            if (token !== this.storedToken) return; // a newer filter or page was requested meanwhile
            this.stored.page = res.page;
            const keyOf = (m) => `s-${m.match_id}-${m.account_id}`;
            $('storedList').innerHTML = res.items.map((m) => this.matchHtml(
                { map: m.map_name, player: m.name, date: m.date, created_at: m.created_at, mode: m.game_mode, kills: m.kills, knocks: m.knocks, damage: m.damage, survived: m.survived, rank: m.rank },
                keyOf(m), { mid: m.match_id, acc: m.account_id })).join('') || `<p class="empty">${esc(t('noStored'))}</p>`;
            $('pageInfo').textContent = t('pageInfo', { page: num(res.page), pages: num(res.pages) });
            $('pagePrev').disabled = res.page <= 1;
            $('pageNext').disabled = res.page >= res.pages;
            this.markSelected();
            if (openFirst && res.items.length) this.loadMatch({ match_id: res.items[0].match_id, account_id: res.items[0].account_id }, keyOf(res.items[0]));
        }

        markSelected() {
            document.querySelectorAll('.match').forEach((el) => el.setAttribute('aria-current', String(el.dataset.key === this.selectedKey)));
        }

        // --- One match ---
        async loadMatch(ref, key) {
            const token = ++this.loadToken;
            const stale = () => token !== this.loadToken;
            this.play(false);
            this.loader(t('loadingMatch'));
            this.selectedKey = key;
            this.markSelected();
            try {
                const meta = await this.source.meta(ref);
                if (stale()) return;
                this.loader(t('loadingTelemetry'));
                // Without telemetry the official stats are still shown, just without map events
                let telemetryError = null;
                const [events] = await Promise.all([
                    this.source.telemetry(meta).catch((e) => { telemetryError = e; return []; }),
                    this.loadMapImages(meta.map, token),
                ]);
                if (stale()) return;

                const team = meta.team_stats.map((s) => s.name);
                const ranks = Object.fromEntries(meta.team_stats.map((s) => [s.name, s.rank]));
                this.mapUnits = PubgTelemetry.MAP_SIZES[meta.map] || 816000;
                this.data = PubgTelemetry.parse(events, team, { dictionaries: this.dictionaries, eliminated: (n) => ranks[n] !== 1 });
                const replay = PubgReplay.build(events, { startTime: this.data.startTime, dictionaries: this.dictionaries });
                this.replay = replay.duration > 0 ? replay : null;
                this.squadTracks = new Map(team.map((n) => [n, replay.tracks.find((tr) => tr.name === n)]));
                this.meta = meta;
                document.body.classList.toggle('bright-map', BRIGHT_MAPS.has(meta.map));
                this.events = events;
                this.time = null;
                this.heat.image = null;
                this.notice(telemetryError ? `${I18n.message(telemetryError.message)} ${t('noReplay')}` : (this.mapImg ? '' : t('mapMissing')));
                $('playBtn').disabled = $('wholeBtn').disabled = !this.replay;
                $('tapeTrack').setAttribute('aria-valuemax', this.replay ? this.replay.duration : 0);
                this.renderTitle();
                this.renderLobby();
                this.selectPlayer(meta.searched_nick);
                this.setTime(null);
            } catch (err) {
                if (!stale()) this.notice(I18n.message(err.message) || t('matchFailed'));
            } finally {
                if (!stale()) this.loader('');
            }
        }

        renderTitle() {
            const m = this.meta;
            const small = document.createElement('small');
            small.textContent = `${t('place', { n: num(m.rank) })}, ${fmtMode(m.mode)}, ${fmtDate(m)}`;
            $('matchTitle').replaceChildren(`${m.map_name || ''} `, small);
            document.title = `${m.map_name} ${t('place', { n: num(m.rank) })} | PUBG Tracker`;
        }

        loadImage(src) {
            return new Promise((resolve) => {
                if (!src) { resolve(null); return; }
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                img.src = src;
            });
        }

        // The light image first; the detailed one (about 100 MB) only when it is switched on
        async loadMapImages(mapId, token) {
            const wanted = this.layers.hd ? 'high' : 'low';
            if (this.mapKey === `${mapId}-${wanted}`) return;
            // Nothing is remembered for a failed download, so the next match tries again
            const show = (img, key) => { this.mapImg = img; this.surround = null; this.mapKey = img ? key : ''; this.render(); };
            if (!this.mapKey || !this.mapKey.startsWith(`${mapId}-`) || wanted === 'low') {
                const low = await this.loadImage(this.source.mapUrl(mapId, 'low'));
                if (token !== this.loadToken) return;
                show(low, `${mapId}-low`);
            }
            if (wanted === 'high') {
                const load = this.hdLoading = this.loadImage(this.source.mapUrl(mapId, 'high'));
                this.notice();
                load.then((img) => {
                    if (this.hdLoading === load) { this.hdLoading = null; this.notice(); }
                    if (img && this.layers.hd && (token === this.loadToken || (this.mapKey || '').startsWith(`${mapId}-`))) show(img, `${mapId}-high`);
                });
            }
        }

        // --- Squad and player panels ---
        player() { return this.data.players[this.nick]; }
        colorOf(name) { return SQUAD_COLORS[Math.max(0, this.meta.team_stats.findIndex((s) => s.name === name)) % SQUAD_COLORS.length]; }

        renderSquad() {
            $('squad').innerHTML = `<table><thead><tr><th scope="col">${esc(t('player'))}</th><th scope="col" title="${esc(t('kills'))}">K</th><th scope="col" title="${esc(t('knocks'))}">DBNO</th><th scope="col">${esc(t('damage'))}</th></tr></thead><tbody>${
                this.meta.team_stats.map((s, i) => `<tr class="${s.name === this.nick ? 'on' : ''}"><td><button type="button" data-i="${i}" aria-pressed="${s.name === this.nick}"><span class="mark" style="background:${SQUAD_COLORS[i % SQUAD_COLORS.length]}">${i + 1}</span><span>${esc(s.name)}</span></button></td><td>${num(s.kills)}</td><td>${num(s.knocks)}</td><td>${fmtInt(s.damage)}</td></tr>`).join('')
            }</tbody></table>`;
        }

        selectPlayer(nick) {
            if (!this.data.players[nick]) nick = this.meta.team_stats[0].name;
            this.nick = nick;
            this.renderSquad();
            this.renderPlayer();
            if (this.time === null) this.focusRoute();
            this.render();
            this.updateHeatmap();
        }

        renderPlayer() {
            const p = this.player();
            const s = this.meta.team_stats.find((x) => x.name === this.nick);
            $('log').innerHTML = p.timeline.map((e, i) => this.eventHtml(e, i)).join('') || `<p class="empty">${esc(t('noEvents'))}</p>`;
            paintSymbols($('log'));

            // Counters come from the official match stats; telemetry adds what they do not have
            const everyone = (this.meta.lobby || []).flatMap((team) => team.players);
            // Place in the lobby by one stat, e.g. "448 #5 of 96"
            const placed = (key) => {
                const v = num(s[key]), html = esc(fmtInt(v));
                return everyone.length < 2 || !v ? html : `${html} <small>${esc(t('inLobby', { n: 1 + everyone.filter((x) => num(x[key]) > v).length, of: everyone.length }))}</small>`;
            };
            const known = (key, format = fmtInt) => (s[key] === null || s[key] === undefined ? null : format(s[key]));
            const km = (v) => t('km', { n: fmtDec(num(v) / 1000, 1) });
            const facts = [
                ['damage', placed('damage'), true], ['kills', placed('kills'), true], ['knocks', placed('knocks'), true], ['survived', fmtClock(num(s.survived))],
                ['assists', num(s.assists)], ['headshots', num(s.headshots)], ['damageTaken', p.hasDamage ? fmtInt(p.damageTaken) : null],
                ['longest', t('meters', { n: num(s.longest) })], ['botKills', this.replay ? p.kills.filter((k) => k.bot).length : null],
                ['streak', known('streak')], ['revives', num(s.revives)], ['heals', known('heals')], ['boosts', known('boosts')], ['weaponsPicked', known('weapons')],
                ['roadkills', known('roadkills')], ['vehicles', known('vehicles')],
                ['distance', km(s.dist)], ['walk', known('walk', km)], ['ride', known('ride', km)], ['swim', s.swim ? km(s.swim) : null],
            ].filter(([, v]) => v !== null);
            const top = Math.max(1, ...p.weaponStats.map((w) => w.damage));
            const hasDamage = p.weaponStats.some((w) => w.damage > 0);
            const guns = p.weaponStats.length ? `<table class="guns"><thead><tr><th scope="col">${esc(t('weapon'))}</th>${hasDamage ? `<th scope="col">${esc(t('damage'))}</th><th scope="col">${esc(t('hits'))}</th>` : ''}<th scope="col">K</th></tr></thead><tbody>${
                p.weaponStats.map((w) => `<tr><td>${esc(w.weapon)}${hasDamage ? `<i class="meter" style="width:${(w.damage / top * 100).toFixed(1)}%"></i>` : ''}</td>${hasDamage ? `<td>${fmtInt(w.damage)}</td><td title="${esc(t('headHits'))}: ${w.headHits}">${w.hits}</td>` : ''}<td>${w.kills}</td></tr>`).join('')
            }</tbody></table>${hasDamage ? '' : `<p class="muted">${esc(t('weaponsNoDamage'))}</p>`}` : `<p class="muted">${esc(t('noWeapons'))}</p>`;
            $('details').innerHTML = `<h3>${esc(t('weapons'))}</h3>${guns}<dl class="facts">${facts.map(([k, v, html]) => `<div><dt>${esc(t(k))}</dt><dd>${html ? v : esc(v)}</dd></div>`).join('')}</dl>`;
            this.markFuture();
        }

        // The whole match: every team by place, or every player by damage
        renderLobby() {
            const m = this.meta, el = $('lobby'), lobby = m.lobby || [];
            if (!lobby.length) { el.innerHTML = `<p class="muted">${esc(t('noLobby'))}</p>`; return; }
            const all = lobby.flatMap((team) => team.players.map((p) => ({ p, mine: team.mine, rank: num(team.rank) })));
            const facts = [['duration', fmtClock(num(m.duration))], ['teams', lobby.length], ['players', all.length], ['bots', all.filter((x) => x.p.bot).length],
                ['squadTotal', fmtInt(m.team_stats.reduce((n, s) => n + num(s.damage), 0))]];
            const sort = this.lobbySort === 'damage' ? 'damage' : 'place';
            const row = ({ p, mine, rank }, first) => `<tr class="${mine ? 'mine' : ''}${first ? ' first' : ''}"><td>${first ? esc(t('place', { n: rank })) : ''}</td><td>${esc(p.name)}${p.bot ? ` <small>${esc(t('bot'))}</small>` : ''}</td><td>${num(p.kills)}</td><td>${fmtInt(p.damage)}</td></tr>`;
            const rows = sort === 'damage' ? [...all].sort((a, b) => num(b.p.damage) - num(a.p.damage)).map((x) => row(x, true)).join('')
                : lobby.map((team) => team.players.map((p, i) => row({ p, mine: team.mine, rank: num(team.rank) }, i === 0)).join('')).join('');
            el.innerHTML = `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(t(k))}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
                <div class="seg small" role="group">${[['place', 'byPlace'], ['damage', 'byDamage']].map(([k, label]) => `<button type="button" data-sort="${k}" aria-pressed="${k === sort}">${esc(t(label))}</button>`).join('')}</div>
                <table class="board"><thead><tr><th scope="col">${esc(t('rank'))}</th><th scope="col">${esc(t('player'))}</th><th scope="col" title="${esc(t('kills'))}">K</th><th scope="col">${esc(t('damage'))}</th></tr></thead><tbody>${rows}</tbody></table>`;
            el.querySelectorAll('[data-sort]').forEach((b) => { b.onclick = () => { this.lobbySort = b.dataset.sort; this.renderLobby(); $('lobby').querySelector(`[data-sort="${this.lobbySort}"]`).focus(); }; });
        }

        eventText(e) {
            const title = e.unknown ? t('eliminated') : e.suicide ? t('suicide') : `${t(e.type)} ${e.name || ''}`;
            const sub = e.unknown ? t('noKillEvent') : [e.weapon === e.name ? '' : e.weapon, e.dist ? t('meters', { n: num(e.dist) }) : ''].filter(Boolean).join(', ');
            const tags = [e.headshot && t('headshot'), e.teamKill && t('teamKill'), e.bot && t('bot')].filter(Boolean).join(', ');
            return { title, sub, tags };
        }

        eventHtml(e, i) {
            const { title, sub, tags } = this.eventText(e);
            return `<button type="button" class="ev" data-ev="${i}"><time>${fmtClock(e.t)}</time><canvas data-symbol="${esc(e.type)}"></canvas><span>${esc(title)}<small>${esc(sub)}${tags ? ` <span class="hs">${esc(tags)}</span>` : ''}</small></span></button>`;
        }

        markFuture() {
            const timeline = this.player().timeline;
            document.querySelectorAll('#log .ev').forEach((el) => {
                const at = timeline[+el.dataset.ev].t;
                el.classList.toggle('future', this.time !== null && at !== null && at > this.time);
            });
        }

        // --- Replay clock ---
        setTime(value) {
            if (value === null || !this.replay) { this.time = null; this.playing = false; } else this.time = clamp(value, 0, this.replay.duration);
            this.renderPlayButton();
            $('wholeBtn').setAttribute('aria-pressed', String(this.time === null));
            if (this.data) this.markFuture();
            this.render();
        }

        play(on) {
            if (on && this.replay) {
                if (this.time === null || this.time >= this.replay.duration) { this.time = 0; if (!this.layers.follow) this.fitMap(); }
                this.playing = true;
                let last = null;
                const run = this.playRun = (this.playRun || 0) + 1;
                const frame = (now) => {
                    if (!this.playing || run !== this.playRun) return;
                    // A tab in the background gets no frames: do not jump when it is back
                    const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
                    last = now;
                    const next = this.time + dt * num($('speed').value);
                    if (next >= this.replay.duration) this.playing = false;
                    this.setTime(next);
                    if (this.playing) requestAnimationFrame(frame);
                };
                requestAnimationFrame(frame);
            } else this.playing = false;
            this.renderPlayButton();
        }

        renderPlayButton() {
            const label = t(this.playing ? 'pause' : 'play');
            const btn = $('playBtn');
            if (btn.title === label) return;
            btn.title = label; btn.setAttribute('aria-label', label);
            btn.querySelector('use').setAttribute('href', this.playing ? '#i-pause' : '#i-play');
        }

        // --- Camera ---
        px(v) { return v / this.mapUnits * WORLD; }
        screen(p) { return { x: this.px(p.x) * this.scale + this.offsetX, y: this.px(p.y) * this.scale + this.offsetY }; }

        // Part of the map that no panel covers. The map itself fills the window.
        view() {
            const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
            const box = (sel) => document.querySelector(sel).getBoundingClientRect();
            const tape = box('.tape');
            if (tape.width) { // hidden while the statistics are open: keep the last answer
                const phone = matchMedia('(max-width: 900px)').matches;
                const x0 = phone ? 0 : box('.matches').right, x1 = phone ? W : box('.side').left;
                const y0 = box('.bar').bottom + scrollY, y1 = tape.top + scrollY;
                this.free = { x: x0, y: y0, w: Math.max(80, x1 - x0), h: Math.max(80, y1 - y0) };
            }
            const f = this.free || { x: 0, y: 0, w: W, h: H };
            return { ...f, cx: f.x + f.w / 2, cy: f.y + f.h / 2 };
        }

        resize() {
            const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
            if (!w || !h) return; // hidden while the statistics are open
            // Keep the same place in the centre
            if (this.viewW) { this.offsetX += (w - this.viewW) / 2; this.offsetY += (h - this.viewH) / 2; }
            this.viewW = w; this.viewH = h;
            this.render();
        }

        center(p) {
            this.offsetX = this.view().cx - this.px(p.x) * this.scale;
            this.offsetY = this.view().cy - this.px(p.y) * this.scale;
        }

        focusRoute() {
            const p = this.player();
            const pts = [...p.path, ...p.timeline.map((e) => e.loc)].filter(Boolean);
            if (!pts.length) { this.fitMap(); return; }
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const q of pts) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
            const pad = this.mapUnits * 0.04;
            const free = this.view();
            this.scale = Math.min(free.w / this.px(maxX - minX + pad * 2), free.h / this.px(maxY - minY + pad * 2), 12);
            this.center({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
        }

        fitMap() {
            const { w, h, cx, cy } = this.view();
            this.scale = Math.max(MIN_SCALE, Math.min(w, h) / WORLD);
            this.offsetX = cx - WORLD * this.scale / 2;
            this.offsetY = cy - WORLD * this.scale / 2;
        }

        focusOn(loc) {
            if (!loc) return;
            this.scale = Math.max(this.scale, 3);
            this.center(loc);
            this.render();
        }

        zoomAt(k, x = this.view().cx, y = this.view().cy) {
            const next = clamp(this.scale * k, MIN_SCALE, MAX_SCALE), f = next / this.scale;
            this.offsetX = x - (x - this.offsetX) * f;
            this.offsetY = y - (y - this.offsetY) * f;
            this.scale = next;
            this.render();
        }

        // Mouse, touch and pen: drag with one pointer, pinch with two
        setupPointer() {
            const c = this.canvas, active = new Map();
            const at = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
            c.addEventListener('pointerdown', (e) => {
                c.setPointerCapture(e.pointerId);
                active.set(e.pointerId, at(e));
                c.classList.add('dragging');
                if (e.pointerType !== 'mouse') this.hover(at(e));
            });
            c.addEventListener('pointermove', (e) => {
                const p = at(e), old = active.get(e.pointerId);
                if (!old) { this.hover(p); return; }
                const other = [...active].find(([id]) => id !== e.pointerId);
                active.set(e.pointerId, p);
                if (active.size === 1) { this.offsetX += p.x - old.x; this.offsetY += p.y - old.y; } else if (active.size === 2) {
                    const o = other[1];
                    const before = Math.hypot(old.x - o.x, old.y - o.y), after = Math.hypot(p.x - o.x, p.y - o.y);
                    this.offsetX += (p.x - old.x) / 2; this.offsetY += (p.y - old.y) / 2;
                    if (before > 10) this.zoomAt(after / before, (p.x + o.x) / 2, (p.y + o.y) / 2);
                }
                if (Math.hypot(p.x - old.x, p.y - old.y) > 1) $('tooltip').hidden = true;
                this.render();
            });
            const up = (e) => { active.delete(e.pointerId); if (!active.size) c.classList.remove('dragging'); };
            c.addEventListener('pointerup', up);
            c.addEventListener('pointercancel', up);
            c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') $('tooltip').hidden = true; });
            c.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e); this.zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0012), p.x, p.y); }, { passive: false });
        }

        hover(m) {
            const tip = $('tooltip');
            if (!this.data) return;
            let best = 16, html = '';
            const near = (loc, make) => {
                if (!loc) return;
                const s = this.screen(loc), d = Math.hypot(m.x - s.x, m.y - s.y);
                if (d < best) { best = d; html = make(); }
            };
            const visible = this.player().timeline.filter((e) => this.time === null || (e.t !== null && e.t <= this.time));
            for (const e of visible) {
                near(e.loc, () => {
                    const { title, sub, tags } = this.eventText(e);
                    return `<b>${esc(title)}</b>${esc([fmtClock(e.t), sub, tags].filter(Boolean).join(', '))}`;
                });
            }
            if (this.time !== null) {
                for (const tr of this.replay.tracks) {
                    const p = PubgReplay.playerAt(tr, this.time);
                    if (p && p.state !== 'dead' && (this.layers.others || this.squadTracks.has(tr.name))) near(p, () => `<b>${esc(tr.name)}</b>${tr.bot ? esc(t('bot')) : ''}`);
                }
            }
            tip.hidden = !html;
            if (!html) return;
            tip.innerHTML = html;
            tip.style.left = `${Math.max(4, Math.min(m.x + 14, this.canvas.clientWidth - tip.offsetWidth - 8))}px`;
            tip.style.top = `${Math.max(4, Math.min(m.y + 14, this.canvas.clientHeight - tip.offsetHeight - 8))}px`;
        }

        // --- Heatmap ---
        async heatPoints(scope, player) {
            if (scope === 'match') return { layers: PubgHeatmap.extractPoints(this.events, player) };
            const key = `${this.meta.map}|${player.account_id || player.name}`;
            if (this.heat.cache.has(key)) return this.heat.cache.get(key);
            const token = this.heat.token;
            const res = await this.source.heatmapAll(this.meta, player, PubgHeatmap.extractPoints,
                (i, n) => { if (token === this.heat.token) $('heatStatus').textContent = t('heatLoading', { i, n }); });
            // An answer without every match's telemetry is not cached: it fills in as downloads finish
            if (!res.missing_telemetry) this.heat.cache.set(key, res);
            return res;
        }

        async updateHeatmap() {
            const token = ++this.heat.token;
            const status = (text) => { $('heatStatus').textContent = text; };
            if (!this.heat.on || !this.meta) { this.heat.image = null; status(''); this.render(); return; }
            const s = this.meta.team_stats.find((x) => x.name === this.nick) || {};
            status(t('loading'));
            let res;
            try {
                res = await this.heatPoints(this.heat.scope, { name: this.nick, account_id: s.account_id || '' });
            } catch (e) {
                if (token === this.heat.token) { status(I18n.message(e.message) || t('heatFailed')); this.heat.image = null; this.render(); }
                return;
            }
            if (token !== this.heat.token) return;
            const grid = PubgHeatmap.buildGrid(res.layers, [...this.heat.layers], { size: 256, mapUnits: this.mapUnits });
            const c = document.createElement('canvas');
            c.width = c.height = grid.size;
            c.getContext('2d').putImageData(new ImageData(PubgHeatmap.colorize(grid), grid.size, grid.size), 0, 0);
            this.heat.image = grid.points ? c : null;
            let text = grid.points ? t(res.matches === undefined ? 'heatPoints' : 'heatMatches', { m: num(res.matches), p: grid.points }) : t('heatEmpty');
            if (num(res.missing_telemetry)) text += `, ${t('heatMissing', { n: num(res.missing_telemetry) })}`;
            status(text);
            this.render();
        }

        // --- Drawing (screen coordinates, so sizes do not depend on the zoom) ---
        // Several changes in one frame are drawn once
        render() {
            if (this.frame) return;
            this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
        }

        draw() {
            const { ctx, w, h } = fitCanvas(this.canvas);
            if (!this.data || !w) return;
            const replaying = this.time !== null;
            const now = replaying ? this.time : Infinity;
            if (replaying && this.layers.follow) {
                const me = this.squadTracks.get(this.nick), at = me && PubgReplay.playerAt(me, now);
                if (at) this.center(at);
            }
            this.drawSurround(ctx, w, h);
            const size = WORLD * this.scale;
            ctx.fillStyle = '#1c211a';
            ctx.fillRect(this.offsetX, this.offsetY, size, size);
            if (this.mapImg) ctx.drawImage(this.mapImg, this.offsetX, this.offsetY, size, size);
            if (this.heat.image) ctx.drawImage(this.heat.image, this.offsetX, this.offsetY, size, size);

            if (this.layers.plane && this.data.planePath) this.drawPlane(ctx);
            const zone = replaying ? PubgReplay.zoneAt(this.replay, now) : null;
            if (this.layers.zones) { if (replaying) this.drawZone(ctx, zone, w, h); else this.data.phases.forEach((p) => this.drawCircle(ctx, p.white, 'rgba(255,255,255,0.55)', 1.5)); }

            const team = this.meta.team_stats.map((s) => s.name);
            for (const n of team) {
                if (n !== this.nick && this.layers.squad) this.drawRoute(ctx, this.data.players[n], this.colorOf(n), 2, now, 0.75);
            }
            this.drawRoute(ctx, this.player(), this.colorOf(this.nick), 4, now, 1);

            if (replaying) {
                this.replay.crates.forEach((c) => { if (c.t <= now) this.drawSymbol(ctx, 'crate', c); });
                if (this.layers.others) this.drawOthers(ctx, now);
                this.drawShots(ctx, now);
            }
            const p = this.player();
            if (p.landing && p.landing.t <= now) this.drawSymbol(ctx, 'landing', p.landing);
            for (const e of p.timeline) if (!replaying || (e.t !== null && e.t <= now)) this.drawSymbol(ctx, e.type, e.loc);
            if (replaying) this.drawSquad(ctx, team, now);
            this.renderFeed(now);
            this.drawTape(zone);
        }

        // Around the map: the map itself, enlarged and out of focus
        drawSurround(ctx, w, h) {
            if (!this.mapImg) return;
            if (!this.surround) {
                const c = this.surround = document.createElement('canvas');
                c.width = c.height = 24;
                const g = c.getContext('2d');
                g.imageSmoothingQuality = 'high';
                g.drawImage(this.mapImg, 0, 0, 24, 24);
                g.fillStyle = 'rgba(8, 12, 14, 0.12)'; g.fillRect(0, 0, 24, 24);
            }
            const s = Math.max(w, h) * 1.15;
            ctx.drawImage(this.surround, (w - s) / 2, (h - s) / 2, s, s);
        }

        drawCircle(ctx, c, color, width) {
            if (!c) return;
            const s = this.screen(c);
            ctx.beginPath(); ctx.arc(s.x, s.y, this.px(c.r) * this.scale, 0, Math.PI * 2);
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
        }

        drawZone(ctx, zone, w, h) {
            if (!zone) return;
            if (zone.blue) {
                const s = this.screen(zone.blue);
                ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(s.x, s.y, this.px(zone.blue.r) * this.scale, 0, Math.PI * 2, true);
                ctx.fillStyle = 'rgba(38, 92, 170, 0.34)'; ctx.fill('evenodd');
                this.drawCircle(ctx, zone.blue, '#4c9df0', 3);
            }
            if (zone.red) {
                const s = this.screen(zone.red);
                ctx.beginPath(); ctx.arc(s.x, s.y, this.px(zone.red.r) * this.scale, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(216, 65, 43, 0.28)'; ctx.fill();
            }
            this.drawCircle(ctx, zone.white, '#fff', 2.5);
        }

        drawPlane(ctx) {
            const { start, end } = this.data.planePath;
            const dx = end.x - start.x, dy = end.y - start.y, k = this.mapUnits * 1.5 / (Math.hypot(dx, dy) || 1);
            const a = this.screen({ x: start.x - dx * k, y: start.y - dy * k }), b = this.screen({ x: end.x + dx * k, y: end.y + dy * k });
            ctx.save();
            ctx.beginPath(); ctx.rect(this.offsetX, this.offsetY, WORLD * this.scale, WORLD * this.scale); ctx.clip();
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
            ctx.setLineDash([12, 10]); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
            ctx.restore();
        }

        drawRoute(ctx, p, color, width, now, alpha) {
            ctx.save();
            ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineJoin = ctx.lineCap = 'round';
            if (p.jump && p.landing && p.landing.t <= now) {
                const a = this.screen(p.jump), b = this.screen(p.landing);
                ctx.setLineDash([5, 6]); ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
            }
            const pts = p.path.filter((q) => q.t <= now).map((q) => this.screen(q));
            const track = now === Infinity ? null : this.squadTracks.get(p === this.player() ? this.nick : Object.keys(this.data.players).find((n) => this.data.players[n] === p));
            const head = track && PubgReplay.playerAt(track, now);
            if (head && pts.length) pts.push(this.screen(head));
            if (pts.length > 1) {
                const path = new Path2D();
                pts.forEach((q, i) => (i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)));
                ctx.lineWidth = width + 2.5; ctx.strokeStyle = 'rgba(20,23,15,0.65)'; ctx.stroke(path);
                ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(path);
            }
            ctx.restore();
        }

        drawSymbol(ctx, type, loc) {
            if (!loc) return;
            const s = this.screen(loc);
            ctx.save(); ctx.translate(s.x, s.y); (SYMBOLS[type] || SYMBOLS.DEATH)(ctx); ctx.restore();
        }

        drawOthers(ctx, now) {
            for (const tr of this.replay.tracks) {
                if (this.squadTracks.has(tr.name)) continue;
                const p = PubgReplay.playerAt(tr, now);
                if (!p) continue;
                const s = this.screen(p);
                if (p.state === 'dead') {
                    // The place of a death fades out
                    const left = 1 - (now - p.since) / TRAIL_SECONDS;
                    if (left <= 0) continue;
                    ctx.globalAlpha = left; ctx.strokeStyle = '#ece7d6'; ctx.lineWidth = 1.5;
                    ctx.beginPath(); ctx.moveTo(s.x - 3, s.y - 3); ctx.lineTo(s.x + 3, s.y + 3); ctx.moveTo(s.x + 3, s.y - 3); ctx.lineTo(s.x - 3, s.y + 3); ctx.stroke();
                    ctx.globalAlpha = 1;
                    continue;
                }
                ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
                ctx.fillStyle = p.state === 'down' ? '#a86ad8' : tr.bot ? '#8d917f' : '#ece7d6'; ctx.fill();
                ctx.lineWidth = 1.5; ctx.strokeStyle = '#14170f'; ctx.stroke();
            }
        }

        feedWindow() { return Math.max(10, num($('speed').value) * 2); }

        // Lines from the killer to the victim for the latest kills
        drawShots(ctx, now) {
            for (const k of PubgReplay.recentFeed(this.replay, now, this.feedWindow() / 2, 6)) {
                if (!k.killer || !k.killer.loc || !k.victim.loc) continue;
                const mine = this.squadTracks.has(k.killer.name) || this.squadTracks.has(k.victim.name);
                if (!mine && !this.layers.others) continue;
                const a = this.screen(k.killer.loc), b = this.screen(k.victim.loc);
                ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
                ctx.strokeStyle = '#f0735c'; ctx.lineWidth = mine ? 2.5 : 1.2; ctx.stroke();
            }
        }

        drawSquad(ctx, team, now) {
            const order = team.map((n, i) => [n, i]).sort((a, b) => (a[0] === this.nick) - (b[0] === this.nick));
            for (const [name, i] of order) {
                const tr = this.squadTracks.get(name), p = tr && PubgReplay.playerAt(tr, now);
                if (!p || (p.state === 'dead' && name === this.nick)) continue; // the selected player has a death symbol
                const s = this.screen(p), r = name === this.nick ? 12 : 10;
                ctx.save();
                ctx.globalAlpha = p.state === 'dead' ? 0.45 : 1;
                ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
                ctx.fillStyle = SQUAD_COLORS[i % SQUAD_COLORS.length]; ctx.fill();
                ctx.lineWidth = name === this.nick ? 3 : 2; ctx.strokeStyle = p.state === 'down' ? '#a86ad8' : name === this.nick ? '#fff' : '#14170f'; ctx.stroke();
                ctx.fillStyle = '#14170f'; ctx.font = `800 ${r + 4}px 'Sofia Sans Condensed', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(p.state === 'dead' ? '×' : String(i + 1), s.x, s.y + 1);
                ctx.restore();
            }
        }

        renderFeed(now) {
            const items = this.time === null ? [] : PubgReplay.recentFeed(this.replay, now, this.feedWindow(), 5);
            const key = items.map((k) => `${k.t}${k.victim.name}`).join() + this.meta.match_id;
            if (key === this.feedKey) return;
            this.feedKey = key;
            const name = (p) => `<span${this.squadTracks.has(p.name) ? ` style="color:${this.colorOf(p.name)}"` : ''}>${esc(p.name)}</span>`;
            $('feed').innerHTML = items.map((k) => `<div>${k.killer ? name(k.killer) : ''}<span class="gun">${esc(k.weapon)}</span>${name(k.victim)}</div>`).join('');
        }

        // Timeline: how many are alive, when circles appear, what the selected player did
        drawTape(zone) {
            const { ctx, w, h } = fitCanvas($('tapeCanvas'));
            const R = this.replay, track = $('tapeTrack');
            $('clock').textContent = fmtClock(this.time === null ? (R ? R.duration : num(this.meta.duration)) : this.time);
            track.setAttribute('aria-valuenow', Math.round(this.time === null ? (R ? R.duration : 0) : this.time));
            track.setAttribute('aria-valuetext', this.time === null ? t('wholeMatch') : fmtClock(this.time));
            if (!R) return;
            const x = (s) => s / R.duration * w;
            const top = 18, bottom = h - 2;
            const font = (weight) => `${weight} 13px 'Sofia Sans Condensed', sans-serif`;
            ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, top, w, bottom - top);

            const most = Math.max(1, ...R.zones.map((z) => z.alive));
            const area = () => {
                ctx.beginPath(); ctx.moveTo(0, bottom);
                let last = 0;
                for (const z of R.zones) { last = z.alive / most * (bottom - top - 4); ctx.lineTo(x(z.t), bottom - last); }
                ctx.lineTo(w, bottom - last); ctx.lineTo(w, bottom); ctx.closePath();
            };
            area(); ctx.fillStyle = 'rgba(255,255,255,0.24)'; ctx.fill();
            if (this.time !== null) {
                ctx.save(); ctx.beginPath(); ctx.rect(0, 0, x(this.time), h); ctx.clip(); area(); ctx.fillStyle = 'rgba(255,196,61,0.6)'; ctx.fill(); ctx.restore();
            }

            ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
            const phases = this.data.phases;
            phases.forEach((p, i) => {
                const px = x(p.t), room = x(i + 1 < phases.length ? phases[i + 1].t : R.duration) - px;
                ctx.fillStyle = 'rgba(76,157,240,0.8)'; ctx.fillRect(px, 2, 1.5, bottom - 2);
                const label = t('phase', { n: i + 1 });
                ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.font = font(400);
                ctx.fillText(ctx.measureText(label).width + 8 < room ? label : String(i + 1), px + 5, 8);
            });
            for (const e of this.player().timeline) {
                if (e.t === null) continue;
                ctx.save(); ctx.translate(clamp(x(e.t), 9, w - 9), (top + bottom) / 2); (SYMBOLS[e.type] || SYMBOLS.DEATH)(ctx); ctx.restore();
            }
            if (this.time !== null) {
                const px = clamp(x(this.time), 1, w - 1);
                ctx.fillStyle = '#ece7d6'; ctx.fillRect(px - 1, 0, 2, h);
                if (zone) {
                    const label = `${t('alive')} ${num(zone.alive)}`;
                    ctx.font = font(700);
                    const tw = ctx.measureText(label).width + 10, lx = clamp(px - tw / 2, 0, w - tw);
                    ctx.fillStyle = '#ece7d6'; ctx.fillRect(lx, 0, tw, 16);
                    ctx.fillStyle = '#14170f'; ctx.fillText(label, lx + 5, 8.5);
                }
            }
        }

        // --- Statistics over all matches of the selected player ---
        async renderStats() {
            const token = ++this.statsToken, el = $('stats');
            if (!this.meta) return;
            const s = this.meta.team_stats.find((x) => x.name === this.nick);
            const player = { name: s.name, account_id: s.account_id || '' };
            const key = player.account_id || player.name;
            if (!this.statsData || this.statsData.key !== key) {
                el.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
                let rows;
                try { rows = await this.source.playerMatches(player); } catch (e) {
                    if (token === this.statsToken) el.innerHTML = `<p class="error">${esc(I18n.message(e.message) || t('statsFailed'))}</p>`;
                    return;
                }
                if (token !== this.statsToken) return;
                this.statsData = { key, name: s.name, account_id: player.account_id, rows };
                this.statsMode = '';
            }
            this.drawStats();
        }

        drawStats() {
            const { rows, name, account_id: accountId } = this.statsData, el = $('stats');
            const modes = [...new Set(rows.map((r) => r.mode))].sort();
            const shown = this.statsMode ? rows.filter((r) => r.mode === this.statsMode) : rows;
            const S = PubgStats.summarize(shown);
            const totals = [
                ['wins', `${S.wins}`], ['top10', fmtPct(S.top10)], ['kd', fmtDec(S.kd, 2)], ['killsPerMatch', fmtDec(S.killsPerMatch, 1)], ['avgDamage', fmtInt(S.avgDamage)],
                ['avgRank', fmtDec(S.avgRank, 1)], ['headshotRate', fmtPct(S.headshotRate)], ['longest', t('meters', { n: fmtInt(S.longest) })], ['avgSurvived', fmtClock(Math.round(S.avgSurvived))],
            ];
            const table = (title, groups, label) => `<section><h3>${esc(t(title))}</h3><table><thead><tr><th scope="col"></th>${['matches', 'wins', 'avgRank', 'killsPerMatch', 'avgDamage'].map((k) => `<th scope="col">${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${
                groups.map((g) => `<tr><td>${esc(label(g.key))}</td><td>${g.matches}</td><td>${g.wins}</td><td>${fmtDec(g.avgRank, 1)}</td><td>${fmtDec(g.killsPerMatch, 1)}</td><td>${fmtInt(g.avgDamage)}</td></tr>`).join('')}</tbody></table></section>`;
            const metrics = ['damage', 'kills', 'survived'];
            const m = this.statsMetric;
            const fmt = (v) => (m === 'survived' ? fmtClock(num(v)) : fmtInt(v));
            const bars = [...shown].reverse();
            const peak = Math.max(...bars.map((r) => num(r[m])), 1);
            const step = m === 'survived' ? Math.max(300, Math.ceil(peak / 3 / 300) * 300) : niceStep(peak / 3);
            const max = Math.ceil(peak / step) * step;
            const lines = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
            el.innerHTML = `
                <div class="stats-head"><h2>${esc(t('statsOf', { name, n: S.matches }))}</h2>
                    <select id="statsMode" aria-label="${esc(t('mode'))}"><option value="">${esc(t('allModes'))}</option>${modes.map((x) => `<option value="${esc(x)}" ${x === this.statsMode ? 'selected' : ''}>${esc(fmtMode(x))}</option>`).join('')}</select></div>
                ${shown.length ? `<dl class="totals">${totals.map(([k, v]) => `<div${k === 'kd' ? ` title="${esc(t('kdHint'))}"` : ''}><dt>${esc(t(k))}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
                <div class="chart-head"><h3>${esc(t('perMatch'))}</h3><div class="seg small" role="group">${metrics.map((k) => `<button type="button" data-metric="${k}" aria-pressed="${k === m}">${esc(t(k))}</button>`).join('')}</div></div>
                <div class="chart"><div class="grid">${lines.map((v) => `<span style="top:${(100 - v / max * 100).toFixed(2)}%">${v ? esc(fmt(v)) : ''}</span>`).join('')}</div>
                    <div class="bars">${bars.map((r, i) => `<button type="button" data-bar="${i}" class="${num(r.rank) === 1 ? 'win' : ''}" style="--h:${(num(r[m]) / max * 100).toFixed(2)}%" aria-label="${esc(`${r.map_name}, ${fmtDate(r)}, ${t(m)} ${fmt(r[m])}`)}"></button>`).join('')}</div>
                    <div class="tooltip" id="barTip" hidden></div></div>
                <p class="muted">${esc(t('oldNew'))}</p>
                <div class="tables">${table('byMap', PubgStats.groupBy(shown, 'map_name'), (k) => k)}${table('byMode', PubgStats.groupBy(shown, 'mode'), fmtMode)}</div>` : `<p class="muted">${esc(t('noStats'))}</p>`}`;
            $('statsMode').onchange = (e) => { this.statsMode = e.target.value; this.drawStats(); };
            if (!shown.length) return;
            el.querySelectorAll('[data-metric]').forEach((b) => { b.onclick = () => { this.statsMetric = b.dataset.metric; this.drawStats(); el.querySelector(`[data-metric="${this.statsMetric}"]`).focus(); }; });
            const box = el.querySelector('.bars'), tip = $('barTip');
            const showTip = (e) => {
                const b = e.target.closest('[data-bar]');
                tip.hidden = !b;
                if (!b) return;
                const r = bars[+b.dataset.bar];
                tip.innerHTML = `<b>${esc(r.map_name)} ${esc(t('place', { n: num(r.rank) }))}</b>${esc(fmtDate(r))}<br>${esc(t('damage'))} ${fmtInt(r.damage)}<br>${esc(t('kills'))} ${num(r.kills)}<br>${esc(t('survived'))} ${fmtClock(num(r.survived))}`;
                tip.style.left = `${clamp(b.offsetLeft + b.offsetWidth + 6, 0, Math.max(0, box.offsetWidth - tip.offsetWidth))}px`;
                tip.style.top = '0';
            };
            box.onpointerover = showTip;
            box.addEventListener('focusin', showTip);
            box.onpointerleave = () => { tip.hidden = true; };
            box.onclick = (e) => {
                const b = e.target.closest('[data-bar]');
                if (!b) return;
                const r = bars[+b.dataset.bar];
                const recent = this.recent.find((x) => x.match_id === r.match_id);
                this.openMatch({ match_id: r.match_id, account_id: accountId || r.account_id }, recent ? `r-${num(recent.id)}` : `s-${r.match_id}-${accountId}`);
            };
        }
    }

    // 1, 2, 5, 10, 20, 50, ... not smaller than v
    function niceStep(v) {
        const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
        return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= v) || 1;
    }

    window.tracker = new Tracker();
})();
