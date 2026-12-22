// Tactical map, match replay and statistics (index.html)
(function () {
    'use strict';

    const { COLORS: SQUAD_COLORS, FONT, t, $, esc, num, clamp, fmtInt, fmtDec, fmtClock, fmtMode, fmtDate, fmtDay, press } = PubgUi;
    const WORLD = 2048; // the map is drawn as a WORLD x WORLD square before zooming
    const MIN_SCALE = 0.1, MAX_SCALE = 10;
    const STORED_PAGE_SIZE = 20;
    const TRAIL_SECONDS = 120;
    const PREFS_KEY = 'pubgTrackerLayers';

    // --- Map symbols: shape and colour both tell the event type ---
    const SYMBOLS = {
        landing(ctx) { disc(ctx, '#5fd47a'); ctx.beginPath(); ctx.moveTo(0, 4.5); ctx.lineTo(-4.5, -3); ctx.lineTo(4.5, -3); ctx.closePath(); ctx.fillStyle = '#14170f'; ctx.fill(); },
        KILL(ctx) { disc(ctx, '#f0483d'); cross(ctx, '#fff', 3.6); },
        KNOCK(ctx) { disc(ctx, '#14170f', '#ff9d3c'); cross(ctx, '#ff9d3c', 3.2); },
        KNOCKED(ctx) { disc(ctx, '#9a7bff'); stroke(ctx, '#fff', [[-4, -2], [0, 3], [4, -2]]); },
        REVIVE(ctx) { disc(ctx, '#1f9d55'); stroke(ctx, '#fff', [[-4, 0], [4, 0]]); stroke(ctx, '#fff', [[0, -4], [0, 4]]); },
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
            this.heat = { on: false, scope: 'match', layers: new Set(PubgHeatmap.LAYERS.filter((l) => l.on).map((l) => l.id)), image: null, token: 0, cache: new Map() };
            this.stats = new PubgStatsView(this);
            this.compare = new PubgCompareView(this);
            this.review = new PubgReviewView(this);
            this.init();
        }

        async init() {
            this.setupPointer();
            this.setupControls();
            this.renderTexts();
            this.source = await PubgData.getSource();
            if (!this.source) { location.replace('start.html'); return; }
            this.layers = Object.assign({ squad: true, zones: true, plane: true, others: true, follow: false }, this.readPrefs());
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
            this.setupAuto();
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
            this.renderAuto();
            this.renderOpenView();
        }

        // Statistics and the squad review follow the open match and the selected player
        renderOpenView() {
            const view = $('main').dataset.view;
            if (view === 'stats') this.stats.render();
            if (view === 'compare') this.compare.render();
            if (view === 'review') this.review.render();
        }

        loader(text) { $('loader').hidden = !text; $('loaderText').textContent = text || ''; }
        notice(text) {
            if (text !== undefined) this.message = text;
            const shown = this.message || (this.hdLoading ? t('loadingHd') : '');
            $('mapNotice').hidden = !shown; $('mapNotice').textContent = shown;
        }

        setupControls() {
            $('langBtn').onclick = () => this.changeLanguage();
            document.querySelector('.nav').onclick = (e) => { const b = e.target.closest('[data-view]'); if (b) this.showView(b.dataset.view); };
            const openSide = (on) => { document.querySelector('.side').hidden = !on; $('sideBtn').setAttribute('aria-expanded', String(on)); };
            $('sideBtn').onclick = () => openSide(document.querySelector('.side').hidden);
            $('sideClose').onclick = () => { openSide(false); $('sideBtn').focus(); };
            document.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-side]'); if (b) this.showSide(b.dataset.side); };
            document.querySelectorAll('[data-layer]').forEach((el) => {
                el.onchange = () => {
                    if (!this.layers) return;
                    this.layers[el.dataset.layer] = el.checked;
                    try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.layers)); } catch (e) { /* storage is disabled */ }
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
            // One open menu at a time
            const pops = [...document.querySelectorAll('.pop')];
            pops.forEach((p) => p.addEventListener('toggle', () => { if (p.open) pops.forEach((o) => { if (o !== p) o.open = false; }); }));
            document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.pop')) pops.forEach((p) => { p.open = false; }); });
            $('find').onsubmit = (e) => {
                e.preventDefault();
                const nick = $('findNick').value.trim();
                try { if (nick) sessionStorage.setItem('pubgTrackerFind', nick); } catch (err) { /* storage is disabled */ }
                location.href = 'start.html';
            };
            $('saveBtn').onclick = () => this.savePicture();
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
                scrollTo(0, 0);
            };

            const track = $('tapeTrack');
            const seek = (e) => {
                const r = track.getBoundingClientRect();
                this.setTime(clamp((e.clientX - r.left) / r.width, 0, 1) * this.replay.duration);
            };
            track.addEventListener('pointerdown', (e) => { if (!this.replay) return; track.setPointerCapture(e.pointerId); this.play(false); seek(e); });
            const tip = $('tapeTip');
            track.addEventListener('pointermove', (e) => {
                if (!this.replay) return;
                if (track.hasPointerCapture(e.pointerId)) seek(e);
                // The moment under the pointer
                const r = track.getBoundingClientRect(), x = clamp(e.clientX - r.left, 0, r.width);
                tip.hidden = false; tip.style.left = `${x}px`; tip.firstChild.textContent = fmtClock(x / r.width * this.replay.duration);
            });
            for (const type of ['pointerleave', 'pointerup', 'pointercancel']) track.addEventListener(type, (e) => { if (type === 'pointerleave' || e.pointerType !== 'mouse') tip.hidden = true; });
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
            scrollTo(0, 0);
            $('main').dataset.view = view;
            press(document.querySelectorAll('.nav [data-view]'), (b) => b.dataset.view === view);
            if (view !== 'map') { this.play(false); this.setTime(null); }
            this.resize(); // the map has another size in every view
            if (view === 'review') this.fitMap();
            else if (view === 'map' && this.data) this.focusRoute();
            this.renderOpenView();
            this.render();
        }

        showSide(side) {
            press(document.querySelectorAll('[data-side]'), (b) => b.dataset.side === side);
            $('log').hidden = side !== 'log';
            $('details').hidden = side !== 'details';
            $('lobby').hidden = side !== 'lobby';
        }

        // --- Match lists ---
        // player: name the player in every row
        matchHtml(m, key, ids, player) {
            const src = this.source.mapUrl(m.map_id, 'low');
            const place = num(m.rank);
            return `<button type="button" class="match" title="${esc(`${fmtMode(m.mode)}, ${fmtDate(m)}`)}" aria-label="${esc(`${m.map}, ${fmtDate(m)}${player ? `, ${m.player}` : ''}, ${t('place', { n: place })}, ${t('kills')} ${num(m.kills)}, ${t('damage')} ${fmtInt(m.damage)}`)}" data-key="${esc(key)}" ${Object.entries(ids).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>
                <span class="shot">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''}</span>
                <span><b>${esc(m.map)}${player ? ` <small>${esc(fmtDay(m, '2-digit'))}</small>` : ''}</b><small>${esc(player ? m.player : fmtDay(m))}</small></span>
                <span class="n">${num(m.kills)}</span><span class="n">${fmtInt(m.damage)}</span>
                <strong class="${place === 1 ? 'won' : ''}">${esc(t('place', { n: place }))}</strong>
            </button>`;
        }

        renderRecent() {
            const el = $('matchList');
            el.innerHTML = this.recent.length ? this.recent.map((m) => this.matchHtml(m, `r-${num(m.id)}`, { id: num(m.id) })).join('') : `<p class="empty">${esc(t('noRecent'))}</p>`;
            el.onclick = (e) => { const b = e.target.closest('[data-key]'); if (b) this.openMatch(num(b.dataset.id), b.dataset.key); };
            this.markSelected();
        }

        // --- Automatic updates of chosen players (local server only) ---
        async setupAuto() {
            if (!this.source.autoUpdate) return;
            $('autoBox').hidden = $('filterPop').hidden = false;
            $('autoList').onchange = async (e) => {
                const id = e.target.dataset.auto;
                if (!id) return;
                try { this.auto = await this.source.setAutoUpdate({ account_id: id }, e.target.checked); } catch (err) { e.target.checked = !e.target.checked; this.notice(I18n.message(err.message)); return; }
                this.renderAuto();
                this.pollAuto(2000);
            };
            $('autoNow').onclick = async () => {
                try { this.auto = await this.source.updateNow(); } catch (err) { this.notice(I18n.message(err.message)); return; }
                this.renderAuto();
                this.pollAuto(1500);
            };
            await this.loadAuto();
            this.pollAuto(60000);
        }

        async loadAuto() {
            const before = JSON.stringify(this.auto && this.auto.players.map((p) => p.updated_at));
            try { this.auto = await this.source.autoUpdate(); } catch (e) { return; }
            this.renderAuto();
            if (before && this.filters && before !== JSON.stringify(this.auto.players.map((p) => p.updated_at))) this.refreshStored();
        }

        pollAuto(ms) {
            clearTimeout(this.autoTimer);
            this.autoTimer = setTimeout(async () => { await this.loadAuto(); this.pollAuto(this.auto && this.auto.running ? 1500 : 60000); }, ms);
        }

        // New matches were stored in the background
        async refreshStored() {
            try { this.filters = await this.source.historyFilters(); } catch (e) { return; }
            $('storedCount').textContent = num(this.filters.counts && this.filters.counts.matches);
            this.renderFilters();
            this.stats.reset(); this.review.reset(); this.compare.reset(); this.heat.cache.clear();
            if (!$('storedList').hidden) this.loadStoredPage(this.stored.page);
        }

        renderAuto() {
            if (!this.auto) return;
            const on = this.auto.players.filter((p) => p.auto_update).length;
            $('autoTitle').textContent = on ? t('autoOn', { n: on }) : t('autoOff');
            $('autoHint').textContent = num(this.auto.hours) > 0 ? t('autoHint', { n: num(this.auto.hours) }) : t('autoDisabled');
            $('autoNow').disabled = !on || this.auto.running;
            $('autoNow').textContent = t(this.auto.running ? 'autoRunning' : 'autoNow');
            const status = (p) => (!p.auto_update ? '' : p.update_error ? I18n.message(p.update_error) : p.updated_at ? t('autoLast', { time: fmtDate({ created_at: p.updated_at }) }) : t('autoWaiting'));
            $('autoList').innerHTML = this.auto.players.map((p) => `<label><input type="checkbox" data-auto="${esc(p.account_id)}" ${p.auto_update ? 'checked' : ''}><span>${esc(p.name)}<small class="${p.update_error && p.auto_update ? 'bad' : ''}">${esc(status(p))}</small></span></label>`).join('');
        }

        // On a phone the list is below the map: go up to the match that opens
        openMatch(ref, key) { scrollTo(0, 0); if ($('main').dataset.view !== 'review') this.showView('map'); return this.loadMatch(ref, key); }

        async setupStored() {
            try { this.filters = await this.source.historyFilters(); } catch (e) { return 0; }
            const count = num(this.filters.counts && this.filters.counts.matches);
            $('historyTabs').hidden = false;
            $('listTitle').hidden = true;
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
            $('fltPlayer').hidden = f.players.length < 2;
            fill('fltPlayer', 'player', f.players.map((p) => [p.account_id, `${p.name} (${num(p.matches)})`]));
            fill('fltMap', 'map', f.maps.map((m) => [m.id, m.name]));
            fill('fltMode', 'mode', f.modes.map((m) => [m, fmtMode(m)]));
        }

        showTab(tab) {
            press(document.querySelectorAll('#historyTabs [data-tab]'), (b) => b.dataset.tab === tab);
            $('matchList').hidden = tab !== 'recent';
            $('storedList').hidden = $('filters').hidden = tab !== 'stored';
            $('filterPop').hidden = tab !== 'stored' && !this.source.autoUpdate;
            $('pager').hidden = tab !== 'stored' || !(this.pages > 1);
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
            const several = !params.player && this.filters.players.length > 1;
            $('storedList').innerHTML = res.items.length ? res.items.map((m) => this.matchHtml(
                { map: m.map_name, map_id: m.map_id, player: m.name, date: m.date, created_at: m.created_at, mode: m.game_mode, kills: m.kills, damage: m.damage, rank: m.rank },
                keyOf(m), { mid: m.match_id, acc: m.account_id }, several)).join('') : `<p class="empty">${esc(t('noStored'))}</p>`;
            $('storedList').scrollTop = 0;
            this.pages = num(res.pages);
            $('pager').hidden = this.pages < 2 || $('storedList').hidden;
            $('pageInfo').textContent = t('pageInfo', { page: num(res.page), pages: num(res.pages) });
            $('pagePrev').disabled = res.page <= 1;
            $('pageNext').disabled = res.page >= res.pages;
            this.markSelected();
            if (openFirst && res.items.length) this.loadMatch({ match_id: res.items[0].match_id, account_id: res.items[0].account_id }, keyOf(res.items[0]));
        }

        markSelected() {
            document.querySelectorAll('.match').forEach((el) => {
                const on = el.dataset.key === this.selectedKey, list = el.parentNode;
                el.setAttribute('aria-current', String(on));
                if (on && (el.offsetTop < list.scrollTop || el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight - 24)) list.scrollTop = el.offsetTop;
            });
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
                this.events = events;
                this.time = null;
                this.heat.image = null;
                this.notice(telemetryError ? `${I18n.message(telemetryError.message)} ${t('noReplay')}` : (this.mapImg ? '' : t('mapMissing')));
                $('playBtn').disabled = !this.replay;
                $('tapeTrack').setAttribute('aria-valuemax', this.replay ? this.replay.duration : 0);
                this.renderTitle();
                this.renderLobby();
                this.selectPlayer(meta.searched_nick);
                this.setTime(null);
                if ($('main').dataset.view === 'review') this.fitMap();
                this.renderOpenView();
            } catch (err) {
                if (!stale()) this.notice(I18n.message(err.message) || t('matchFailed'));
            } finally {
                if (!stale()) this.loader('');
            }
        }

        renderTitle() {
            const m = this.meta;
            const place = num(m.rank), teams = (m.lobby || []).length;
            const span = Object.assign(document.createElement('span'), { textContent: teams > 1 ? t('placeOf', { n: place, of: teams }) : t('place', { n: place }), className: place === 1 ? 'won' : '' });
            const src = this.source.mapUrl(m.map, 'low'), img = $('matchImage');
            img.hidden = !src;
            if (src) img.src = src;
            $('matchTitle').replaceChildren(m.map_name || '', span);
            $('matchSub').textContent = `${fmtMode(m.mode)}, ${fmtDate(m)}`;
            document.title = `${m.map_name} ${t('place', { n: num(m.rank) })} | PUBG Tracker`;
        }

        loadImage(src) {
            return new Promise((resolve) => {
                if (!src) { resolve(null); return; }
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null);
                // Lets savePicture() read the canvas; a host that does not allow it still gives the image
                if (/^https:/.test(src)) { img.crossOrigin = 'anonymous'; img.onerror = () => { const plain = new Image(); plain.onload = () => resolve(plain); plain.onerror = () => resolve(null); plain.src = src; }; }
                img.src = src;
            });
        }

        // The light image first, sharp tiles of the visible part on top of it
        async loadMapImages(mapId, token) {
            if (this.mapKey === mapId) return;
            const low = await this.loadImage(this.source.mapUrl(mapId, 'low'));
            if (token !== this.loadToken) return;
            const url = PubgData.tilesUrl(mapId);
            this.mapImg = low; this.mapKey = low ? mapId : ''; // a failed download is tried again with the next match
            this.tiles = url ? new PubgTiles.TileLayer(url, () => { if (this.mapKey === mapId) this.render(); }, () => this.loadFullMap(mapId)) : null;
            this.render();
        }

        // No tiles (the site with them is not reachable): the local server has the whole detailed image
        async loadFullMap(mapId) {
            if (this.source.mode !== 'server' || this.mapKey !== mapId) return;
            this.hdLoading = mapId; this.notice();
            const img = await this.loadImage(this.source.mapUrl(mapId, 'high'));
            if (this.hdLoading === mapId) { this.hdLoading = null; this.notice(); }
            if (img && this.mapKey === mapId) { this.mapImg = img; this.render(); }
        }

        // --- Squad and player panels ---
        player() { return this.data.players[this.nick]; }
        colorOf(name) { return SQUAD_COLORS[Math.max(0, this.meta.team_stats.findIndex((s) => s.name === name)) % SQUAD_COLORS.length]; }

        renderSquad() {
            $('squad').innerHTML = `<table><thead><tr><th scope="col">${esc(t('squad'))}</th><th scope="col">${esc(t('kills'))}</th><th scope="col">${esc(t('damage'))}</th></tr></thead><tbody>${
                this.meta.team_stats.map((s, i) => `<tr class="${s.name === this.nick ? 'on' : ''}" style="--c:${SQUAD_COLORS[i % SQUAD_COLORS.length]}"><td><button type="button" data-i="${i}" aria-pressed="${s.name === this.nick}"><span class="mark">${i + 1}</span><span>${esc(s.name)}<small></small></span></button></td><td>${num(s.kills)}</td><td>${fmtInt(s.damage)}</td></tr>`).join('')
            }</tbody></table>`;
            // The timeline and the play button take the colour of the selected player
            $('main').style.setProperty('--me', this.colorOf(this.nick));
            this.stateKey = '';
            this.renderStates();
        }

        // Replay: who of the squad is down or dead right now
        renderStates() {
            const states = this.meta.team_stats.map((s) => { const tr = this.time !== null && this.squadTracks.get(s.name), p = tr && PubgReplay.playerAt(tr, this.time); return p ? p.state : 'up'; });
            const key = states.join() + I18n.lang;
            if (key === this.stateKey) return;
            this.stateKey = key;
            $('squad').querySelectorAll('tbody tr').forEach((row, i) => { row.dataset.state = states[i]; row.querySelector('small').textContent = states[i] === 'up' ? '' : t(`state_${states[i]}`); });
        }

        // Replay: how many are alive and when the blue circle moves next
        renderHud(zone) {
            const el = $('hud');
            el.hidden = !zone;
            if (!zone) return;
            const clock = PubgReplay.zoneClock(this.replay, this.time), n = this.data.phases.filter((p) => p.t <= this.time).length;
            const text = !clock ? '' : clock.closing ? t('zoneCloses', { n: Math.max(1, n), time: fmtClock(clock.left) }) : n ? t('zoneWaits', { n, time: fmtClock(clock.left) }) : t('zoneNone');
            const html = `<span><b>${num(zone.alive)}</b> ${esc(t('aliveNow'))}</span>${text ? `<span class="${clock.closing ? 'closing' : ''}">${esc(text)}</span>` : ''}`;
            if (html !== this.hudHtml) el.innerHTML = this.hudHtml = html;
        }

        playerSelect(id) { return `<select id="${id}" aria-label="${esc(t('player'))}">${this.meta.team_stats.map((s) => `<option ${s.name === this.nick ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`; }

        selectPlayer(nick) {
            if (!this.data.players[nick]) nick = this.meta.team_stats[0].name;
            this.nick = nick;
            this.renderSquad();
            this.renderPlayer();
            if (this.time === null && $('main').dataset.view !== 'review') this.focusRoute();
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
            const title = e.unknown ? t('eliminated') : e.suicide ? t('suicide') : `${t(e.type)} ${I18n.cause(e.name)}`;
            const sub = e.unknown ? t('noKillEvent') : [e.weapon === e.name ? '' : I18n.cause(e.weapon), e.dist ? t('meters', { n: num(e.dist) }) : ''].filter(Boolean).join(', ');
            const tags = [e.headshot && t('headshot'), e.teamKill && t('teamKill'), e.bot && t('bot')].filter(Boolean).join(', ');
            return { title, sub, tags };
        }

        eventHtml(e, i) {
            const { title, sub, tags } = this.eventText(e);
            return `<button type="button" class="ev" data-ev="${i}"><time>${fmtClock(e.t)}</time><canvas data-symbol="${esc(e.type)}"></canvas><span>${esc(title)}<small>${esc(sub)}${tags ? ` <span class="hs">${esc(tags)}</span>` : ''}</small></span></button>`;
        }

        markFuture() {
            const timeline = this.player().timeline;
            const next = this.time === null ? -1 : timeline.findIndex((e) => e.t !== null && e.t > this.time);
            let line = null;
            document.querySelectorAll('#log .ev').forEach((el) => { if (el.classList.toggle('next', +el.dataset.ev === next)) line = el; });
            // Keep the line in view while the match plays, but do not fight someone who scrolls the list
            if (line && next !== this.nextEvent && this.playing && !$('log').matches(':hover')) $('log').scrollTop = line.offsetTop - $('log').offsetTop - $('log').clientHeight / 2;
            this.nextEvent = next;
        }

        // --- Replay clock ---
        setTime(value) {
            if (value === null || !this.replay) { this.time = null; this.playing = false; } else this.time = clamp(value, 0, this.replay.duration);
            this.renderPlayButton();
            $('wholeBtn').hidden = this.time === null;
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

        view() {
            const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
            if (matchMedia('(max-width: 900px)').matches) { const top = $('main').dataset.view === 'map' ? 56 : 0; return { w, h: h - top, cx: w / 2, cy: (h + top) / 2 }; } // only the zone clock lies on the map of a phone
            // The free part between the panels
            const size = (q, side) => { const el = document.querySelector(q); return el && el.offsetWidth ? el[side] + 20 : 0; };
            const left = size('.left', 'offsetWidth') || size('.review', 'offsetWidth'), right = size('.side', 'offsetWidth'), bottom = size('.tape', 'offsetHeight'), top = 76;
            return { w: w - left - right, h: h - top - bottom, cx: (left + w - right) / 2, cy: (top + h - bottom) / 2 };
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
            this.scale = Math.min(free.w / this.px(maxX - minX + pad * 2), free.h / this.px(maxY - minY + pad * 2), 8);
            this.center({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 });
        }

        fitMap() {
            const { w, h, cx, cy } = this.view();
            if (!w || !h) return;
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
            if ($('main').dataset.view === 'review') { tip.hidden = true; return; }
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

        // The map as it is on the screen, with the result and the squad, as a PNG file
        async savePicture() {
            if (!this.data) return;
            const W = 1600, H = 900, P = 420, m = this.meta, out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d');
            const src = this.canvas, dpr = src.width / src.clientWidth, v = this.view();
            // Only the free part between the panels, cut to the shape of the picture
            const k = Math.max((W - P) / v.w, H / v.h), sw = (W - P) / k, sh = H / k;
            out.hidden = true; document.body.append(out); // the font picks letter shapes by the language of the page
            ctx.fillStyle = '#1b202b'; ctx.fillRect(0, 0, W, H);
            ctx.drawImage(src, (v.cx - sw / 2) * dpr, (v.cy - sh / 2) * dpr, sw * dpr, sh * dpr, P, 0, W - P, H);
            const ink = '#f5f7fb', muted = '#a7afc0';
            const text = (s, x, y, size, weight = 400, color = ink, align = 'left', width = P - 64) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y, width); };
            const box = (x, y, w, h, r, color) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); };
            const place = num(m.rank), teams = (m.lobby || []).length;
            text(m.map_name || '', 32, 92, 50, 600);
            text(`${fmtMode(m.mode)}, ${fmtDate(m)}`, 32, 130, 22, 400, muted);
            const result = teams > 1 ? t('placeOf', { n: place, of: teams }) : t('place', { n: place });
            ctx.font = `600 30px ${FONT}`;
            box(32, 158, ctx.measureText(result).width + 36, 54, 16, place === 1 ? '#ffc531' : '#343c4e');
            text(result, 50, 196, 30, 600, place === 1 ? '#1d1600' : ink);
            m.team_stats.forEach((s, i) => {
                const y = 252 + i * 118;
                box(20, y, P - 40, 106, 24, SQUAD_COLORS[i % SQUAD_COLORS.length]);
                text(s.name, 42, y + 40, 26, 600, '#17130a', 'left', P - 84);
                text(`${t('kills')} ${num(s.kills)}`, 42, y + 80, 24, 500, '#17130a');
                text(`${t('damage')} ${fmtInt(s.damage)}`, P - 42, y + 80, 24, 500, '#17130a', 'right');
            });
            text('PUBG Tracker', 32, H - 40, 22, 600, muted);
            out.remove();
            let blob = null;
            try { blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png')); } catch (e) { /* the map image came from a host that does not share it */ }
            if (!blob) { this.notice(t('saveFailed')); return; }
            const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `pubg-${String(m.map_name || 'match').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(m.created_at || '').slice(0, 10)}.png` });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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
            const size = WORLD * this.scale;
            ctx.fillStyle = '#1b202b';
            ctx.fillRect(this.offsetX, this.offsetY, size, size);
            ctx.imageSmoothingQuality = 'high';
            if (this.mapImg) ctx.drawImage(this.mapImg, this.offsetX, this.offsetY, size, size);
            if (this.tiles) this.tiles.draw(ctx, size, this.offsetX, this.offsetY, w, h, window.devicePixelRatio || 1);
            if (this.heat.image) ctx.drawImage(this.heat.image, this.offsetX, this.offsetY, size, size);

            if ($('main').dataset.view === 'review') { this.review.draw(ctx); return; }
            if (this.layers.plane && this.data.planePath) this.drawPlane(ctx);
            const zone = replaying ? PubgReplay.zoneAt(this.replay, now) : null;
            if (this.layers.zones) { if (replaying) this.drawZone(ctx, zone, w, h); else this.drawPhases(ctx); }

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
            this.renderStates();
            this.renderHud(zone);
            this.drawTape();
        }

        drawCircle(ctx, c, color, width) {
            if (!c) return;
            const s = this.screen(c);
            ctx.beginPath(); ctx.arc(s.x, s.y, this.px(c.r) * this.scale, 0, Math.PI * 2);
            ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
        }

        // Whole match: every white circle with its number
        drawPhases(ctx) {
            this.data.phases.forEach(({ white }, i) => {
                this.drawCircle(ctx, white, 'rgba(255,255,255,0.6)', 1.5);
                const s = this.screen(white), r = this.px(white.r) * this.scale;
                if (r < 22) return;
                ctx.beginPath(); ctx.arc(s.x, s.y - r, 11, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
                ctx.fillStyle = '#14170f'; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(String(i + 1), s.x, s.y - r + 0.5);
            });
        }

        drawZone(ctx, zone, w, h) {
            if (!zone) return;
            const size = WORLD * this.scale;
            ctx.save();
            ctx.beginPath(); ctx.rect(this.offsetX, this.offsetY, size, size); ctx.clip(); // zones end where the map ends
            if (zone.blue) {
                const s = this.screen(zone.blue), r = this.px(zone.blue.r) * this.scale;
                ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.moveTo(s.x + r, s.y); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(38, 92, 170, 0.34)'; ctx.fill('evenodd');
                this.drawCircle(ctx, zone.blue, '#5b9dff', 3);
            }
            for (const [c, fill] of [[zone.red, 'rgba(216, 65, 43, 0.28)'], [zone.black, 'rgba(10, 8, 16, 0.5)']]) {
                if (!c) continue;
                const s = this.screen(c);
                ctx.beginPath(); ctx.arc(s.x, s.y, this.px(c.r) * this.scale, 0, Math.PI * 2);
                ctx.fillStyle = fill; ctx.fill();
            }
            this.drawCircle(ctx, zone.white, '#fff', 2.5);
            ctx.restore();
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
                ctx.fillStyle = p.state === 'down' ? '#9a7bff' : tr.bot ? '#8d917f' : '#ece7d6'; ctx.fill();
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
                const s = this.screen(p), r = name === this.nick ? 14 : 11;
                ctx.save();
                ctx.globalAlpha = p.state === 'dead' ? 0.45 : 1;
                ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
                ctx.fillStyle = SQUAD_COLORS[i % SQUAD_COLORS.length]; ctx.fill();
                ctx.lineWidth = name === this.nick ? 3 : 2; ctx.strokeStyle = p.state === 'down' ? '#9a7bff' : name === this.nick ? '#fff' : '#14170f'; ctx.stroke();
                ctx.fillStyle = '#14170f'; ctx.font = `700 ${r + 2}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
            $('feed').innerHTML = items.map((k) => `<div>${k.killer ? name(k.killer) : ''}<span class="gun">${esc(I18n.cause(k.weapon))}</span>${name(k.victim)}</div>`).join('');
        }

        // Timeline: how many are alive, when circles appear, what the selected player did
        drawTape() {
            const { ctx, w, h } = fitCanvas($('tapeCanvas'));
            const R = this.replay, track = $('tapeTrack'), color = this.colorOf(this.nick);
            const length = fmtClock(R ? R.duration : num(this.meta.duration));
            $('clock').textContent = this.time === null ? length : fmtClock(this.time);
            $('clockSub').textContent = this.time === null ? t('wholeMatch') : t('clockOf', { time: length });
            track.setAttribute('aria-valuenow', Math.round(this.time === null ? (R ? R.duration : 0) : this.time));
            track.setAttribute('aria-valuetext', this.time === null ? t('wholeMatch') : fmtClock(this.time));
            if (!R) return;
            const x = (s) => s / R.duration * w;
            const top = 20, bottom = h - 4;
            const most = Math.max(1, ...R.zones.map((z) => z.alive));
            const area = () => {
                ctx.beginPath(); ctx.moveTo(0, bottom);
                let last = 0;
                for (const z of R.zones) { last = z.alive / most * (bottom - top - 2) + 2; ctx.lineTo(x(z.t), bottom - last); }
                ctx.lineTo(w, bottom - last); ctx.lineTo(w, bottom); ctx.closePath();
            };
            ctx.save();
            ctx.beginPath(); ctx.roundRect(0, top, w, bottom - top, 8); ctx.clip();
            area(); ctx.fillStyle = '#3a4357'; ctx.fill();
            ctx.beginPath(); ctx.rect(0, 0, this.time === null ? w : x(this.time), h); ctx.clip();
            area(); ctx.globalAlpha = this.time === null ? 0.55 : 1; ctx.fillStyle = color; ctx.fill();
            ctx.restore();

            ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = `500 14px ${FONT}`;
            this.data.phases.forEach((p, i) => {
                ctx.fillStyle = 'rgba(91,157,255,0.6)'; ctx.fillRect(x(p.t), 0, 2, bottom);
                ctx.fillStyle = '#a7afc0'; ctx.fillText(String(i + 1), x(p.t) + 7, 8);
            });
            // Fights close to each other stand side by side
            const events = this.player().timeline.filter((e) => e.t !== null), room = w - 22;
            const gap = Math.min(21, room / Math.max(1, events.length - 1)), at = events.map((e) => clamp(x(e.t), 11, w - 11));
            for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1] + gap);
            for (let i = at.length - 1, max = w - 11; i >= 0; i--, max -= gap) at[i] = Math.min(at[i], max);
            for (const [i, e] of events.entries()) {
                ctx.save(); ctx.translate(at[i], bottom - 14); ctx.scale(1.2, 1.2); (SYMBOLS[e.type] || SYMBOLS.DEATH)(ctx); ctx.restore();
            }
            if (this.time !== null) {
                const px = clamp(x(this.time), 1, w - 1);
                ctx.beginPath(); ctx.roundRect(px - 2, 12, 4, h - 12, 2); ctx.fillStyle = '#fff'; ctx.fill();
                ctx.beginPath(); ctx.arc(clamp(px, 9, w - 9), 11, 8, 0, Math.PI * 2); ctx.fill();
            }
        }
    }

    window.tracker = new Tracker();
})();
