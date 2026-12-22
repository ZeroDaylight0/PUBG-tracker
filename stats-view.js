// Statistics view: totals, comparison with earlier matches and seasons, charts and tables
(function () {
    'use strict';
    const { t, $, esc, num, clamp, fmtInt, fmtDec, fmtPct, fmtClock, fmtMode, fmtDate, seg, onSeg } = PubgUi;
    const SEASONS_STEP = 6;
    const TIERS = new Set(['Bronze', 'Silver', 'Gold', 'Platinum', 'Crystal', 'Diamond', 'Master', 'Survivor']);
    const FORMAT = {
        killsPerMatch: (v) => fmtDec(v, 1), avgDamage: fmtInt, avgRank: (v) => fmtDec(v, 1), avgSurvived: (v) => fmtClock(Math.round(v)),
        kd: (v) => fmtDec(v, 2), top10: fmtPct, winRate: fmtPct, headshotRate: fmtPct,
    };

    // 1, 2, 5, 10, 20, 50, ... not smaller than v
    function niceStep(v) {
        const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
        return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= v) || 1;
    }

    // "+0.3" next to a value; good: does this change help the player
    function delta(key, diff, better = 1) {
        const text = FORMAT[key](Math.abs(diff));
        if (text === FORMAT[key](0)) return '';
        return `<small class="${diff * better > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${esc(text)}</small>`;
    }

    window.PubgStatsView = class {
        constructor(tracker) {
            this.tracker = tracker;
            this.token = 0;
            this.metric = 'damage';
            this.mode = '';
            this.kind = 'normal';
            this.seasonCount = SEASONS_STEP;
        }

        reset() { this.data = null; this.seasons = null; if ($('main').dataset.view === 'stats') this.render(); }

        // Statistics of the selected player over all matches
        async render() {
            const token = ++this.token, el = $('stats'), meta = this.tracker.meta;
            if (!meta) return;
            const s = meta.team_stats.find((x) => x.name === this.tracker.nick) || meta.team_stats[0];
            const player = { name: s.name, account_id: s.account_id || '' };
            const key = player.account_id || player.name;
            if (!this.data || this.data.key !== key) {
                el.innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
                let rows;
                try { rows = await this.tracker.source.playerMatches(player); } catch (e) {
                    if (token === this.token) el.innerHTML = `<p class="error">${esc(I18n.message(e.message) || t('statsFailed'))}</p>`;
                    return;
                }
                if (token !== this.token) return;
                if (this.seasons && this.seasons.key !== key) { this.seasons = null; this.seasonCount = SEASONS_STEP; }
                this.data = { key, player, rows };
                this.mode = '';
            }
            this.draw();
            if (!this.seasons || this.seasons.pending) this.loadSeasons();
        }

        draw() {
            const { rows, player } = this.data, el = $('stats');
            const modes = [...new Set(rows.map((r) => r.mode))].sort();
            const shown = this.mode ? rows.filter((r) => r.mode === this.mode) : rows;
            const S = PubgStats.summarize(shown);
            const table = (title, groups, label) => (groups.length ? `<section><h3>${esc(t(title))}</h3><div class="wide"><table><thead><tr><th scope="col"></th>${['matches', 'wins', 'avgRank', 'killsPerMatch', 'avgDamage'].map((k) => `<th scope="col">${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${
                groups.map((g) => `<tr><td>${esc(label(g.key))}</td><td>${g.matches}</td><td>${g.wins}</td><td>${fmtDec(g.avgRank, 1)}</td><td>${fmtDec(g.killsPerMatch, 1)}</td><td>${fmtInt(g.avgDamage)}</td></tr>`).join('')}</tbody></table></div></section>` : '');
            const m = this.metric;
            const fmt = (v) => (m === 'survived' ? fmtClock(num(v)) : fmtInt(v));
            const bars = [...shown].reverse();
            const peak = Math.max(...bars.map((r) => num(r[m])), 1);
            const step = m === 'survived' ? Math.max(300, Math.ceil(peak / 3 / 300) * 300) : niceStep(peak / 3);
            const max = Math.ceil(peak / step) * step;
            const lines = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
            const T = PubgStats.trend(shown);
            el.innerHTML = `
                <div class="stats-head"><div><h2>${esc(t(T ? `trend_${T.verdict}` : 'statsTitle', { name: player.name }))}</h2><p class="muted">${esc(T ? t('trendOf', { all: S.matches, n: T.size }) : t('trendFew', { all: S.matches }))}</p></div>
                    <div class="pick">${this.tracker.playerSelect('statsWho')}<select id="statsMode" aria-label="${esc(t('mode'))}"><option value="">${esc(t('allModes'))}</option>${modes.map((x) => `<option value="${esc(x)}" ${x === this.mode ? 'selected' : ''}>${esc(fmtMode(x))}</option>`).join('')}</select></div></div>
                ${shown.length ? `${this.totalsHtml(shown, S, T)}
                <div class="split"><section><div class="chart-head"><h3>${esc(t('perMatch'))}</h3>${seg('metric', ['damage', 'kills', 'survived'].map((k) => [k, t(k)]), m)}</div>
                <div class="chart"><div class="grid">${lines.map((v) => `<span style="top:${(100 - v / max * 100).toFixed(2)}%">${v ? esc(fmt(v)) : ''}</span>`).join('')}</div>
                    <div class="bars">${bars.map((r, i) => `<button type="button" data-bar="${i}" class="${num(r.rank) === 1 ? 'win' : ''}" style="--h:${(num(r[m]) / max * 100).toFixed(2)}%" aria-label="${esc(`${r.map_name}, ${fmtDate(r)}, ${t(m)} ${fmt(r[m])}`)}"></button>`).join('')}</div>
                    <div class="tooltip" id="barTip" hidden></div></div>
                <p class="muted"><i class="key"></i>${esc(t('oldNew'))}</p></section>${this.recordsHtml(shown)}</div>` : `<p class="muted">${esc(t('noStats'))}</p>`}
                <section id="seasons" class="seasons"></section>
                ${shown.length ? `<div class="tables">${table('byMap', PubgStats.groupBy(shown, 'map_name'), (k) => k)}${table('withMates', PubgStats.withMates(shown).slice(0, 10), (k) => k)}${table('byHour', PubgStats.byHour(shown, (r) => new Date(r.created_at).getHours()), (k) => t('hours', { from: String(k).padStart(2, '0'), to: String((k + 4) % 24).padStart(2, '0') }))}${modes.length > 1 && !this.mode ? table('byMode', PubgStats.groupBy(shown, 'mode'), fmtMode) : ''}</div>` : ''}`;
            this.drawSeasons();
            $('statsWho').onchange = (e) => { this.tracker.selectPlayer(e.target.value); this.render(); };
            $('statsMode').onchange = (e) => { this.mode = e.target.value; this.draw(); };
            if (!shown.length) return;
            onSeg(el, 'metric', (v) => { this.metric = v; this.draw(); });
            el.querySelectorAll('[data-record]').forEach((b) => { b.onclick = () => this.open(rows.find((r) => r.match_id === b.dataset.record)); });
            this.setupBars(el.querySelector('.bars'), bars);
        }

        // All matches in big, the latest against the ones before them in small
        totalsHtml(rows, S, T) {
            const now = T && PubgStats.summarize(rows.slice(0, T.size)), before = T && PubgStats.summarize(rows.slice(T.size, T.size * 2));
            const sign = (key) => { const c = T.changes.find((x) => x.key === key); return c && c.sign ? (c.sign > 0 ? 'up' : 'down') : ''; };
            return `<dl class="totals">${['killsPerMatch', 'avgDamage', 'avgRank', 'avgSurvived', 'kd', 'winRate', 'top10', 'headshotRate'].map((k) => `<div${k === 'kd' ? ` title="${esc(t('kdHint'))}"` : ''}><dt>${esc(t(k))}</dt><dd>${esc(FORMAT[k](S[k]))}</dd>${T ? `<dd class="then">${esc(t('was', { v: FORMAT[k](before[k]) }))}<br><b class="${sign(k)}">${esc(t('became', { v: FORMAT[k](now[k]) }))}</b></dd>` : ''}</div>`).join('')}</dl>`;
        }

        recordsHtml(rows) {
            const show = { kills: fmtInt, damage: fmtInt, headshots: fmtInt, longest: (v) => t('meters', { n: fmtInt(v) }) };
            return `<section><h3>${esc(t('records'))}</h3><div class="records">${PubgStats.records(rows).map(({ key, row }) => `<button type="button" data-record="${esc(row.match_id)}"><span>${esc(t(key))}</span><small>${esc(`${row.map_name}, ${fmtDate(row)}`)}</small><b>${esc(show[key](row[key]))}</b></button>`).join('')}</div></section>`;
        }

        // --- Seasons ---
        async loadSeasons() {
            clearTimeout(this.seasonTimer);
            const { player, key } = this.data, count = this.seasonCount;
            let res;
            try { res = await this.tracker.source.seasons(player, count); } catch (e) { res = { seasons: [], total: 0, pending: 0, error: e.message }; }
            if (!this.data || this.data.key !== key || count !== this.seasonCount) return;
            this.seasons = Object.assign({ key }, res);
            this.drawSeasons();
            if (res.pending && $('main').dataset.view === 'stats') this.seasonTimer = setTimeout(() => { if ($('main').dataset.view === 'stats') this.loadSeasons(); }, 3000);
        }

        drawSeasons() {
            const el = $('seasons'), data = this.seasons;
            if (!el) return;
            const head = (extra = '') => `<div class="chart-head"><h3>${esc(t('seasons'))}</h3>${extra}</div>`;
            if (!data) { el.innerHTML = `${head()}<p class="muted">${esc(t('loading'))}</p>`; return; }
            const kind = this.kind, ranked = kind === 'ranked';
            // The mode filter of the page applies here too, if this mode has season stats
            const mode = PubgSeasons.modesOf(data.seasons, kind).includes(this.mode) ? this.mode : '';
            const list = PubgSeasons.rows(data.seasons, kind, mode);
            const played = list.filter((r) => r.sum);
            const status = data.error ? I18n.message(data.error) : data.pending ? t('seasonsLoading', { n: num(data.pending) }) : '';
            const cols = ranked ? ['tier', 'points', 'winRate', 'top10', 'kd', 'avgDamage'] : ['winRate', 'top10', 'kd', 'avgDamage', 'headshotRate'];
            const cell = (r, k) => {
                if (k === 'tier') return `<td>${esc(this.tierName(r.sum.tier))}${r.sum.bestTier && this.tierName(r.sum.bestTier) !== this.tierName(r.sum.tier) ? `<small>${esc(t('bestTier', { v: this.tierName(r.sum.bestTier) }))}</small>` : ''}</td>`;
                if (k === 'points') return `<td>${r.sum.points ? fmtInt(r.sum.points) : ''}</td>`;
                return `<td>${esc(FORMAT[k](r.sum[k]))}${r.prev ? delta(k, r.sum[k] - r.prev.sum[k]) : ''}</td>`;
            };
            const best = played.filter((r) => r.sum.rounds >= PubgSeasons.MIN_ROUNDS).sort((a, b) => b.sum.kd - a.sum.kd)[0];
            const C = PubgSeasons.compare(list);
            const seasonName = (r) => t('season', { n: r.number });
            const verdict = C ? t('seasonVerdict', {
                season: seasonName(C.now), kd: FORMAT.kd(C.now.sum.kd), oldKd: FORMAT.kd(C.before.kd), damage: fmtInt(C.now.sum.avgDamage), oldDamage: fmtInt(C.before.avgDamage), n: C.seasons,
            }) : '';
            el.innerHTML = `${head(seg('kind', [['normal', t('normalModes')], ['ranked', t('ranked')]], kind))}
                ${verdict ? `<p>${esc(verdict)}</p>` : ''}
                ${played.length ? `<div class="wide"><table><thead><tr><th scope="col"></th><th scope="col">${esc(t('matches'))}</th>${cols.map((k) => `<th scope="col">${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${
                    played.map((r) => `<tr class="${r === best && played.length > 1 ? 'best' : ''}"><td>${esc(seasonName(r))}${r.current ? `<small>${esc(t('nowSeason'))}</small>` : r === best && played.length > 1 ? `<small>${esc(t('bestSeason'))}</small>` : ''}</td><td>${fmtInt(r.sum.rounds)}</td>${cols.map((k) => cell(r, k)).join('')}</tr>`).join('')}</tbody></table></div>`
                    : data.pending || data.error ? '' : `<p class="muted">${esc(t(ranked ? 'noRanked' : 'noSeasons'))}</p>`}
                ${status ? `<p class="${data.error ? 'bad' : 'muted'}" role="status">${esc(status)}</p>` : ''}
                ${data.error ? `<button type="button" class="btn" id="seasonsRetry">${esc(t('retry'))}</button>` : ''}
                ${!data.pending && !data.error && data.total > data.seasons.length ? `<button type="button" class="btn" id="seasonsMore">${esc(t('moreSeasons'))}</button>` : ''}`;
            onSeg(el, 'kind', (v) => { this.kind = v; this.drawSeasons(); });
            if ($('seasonsRetry')) $('seasonsRetry').onclick = () => this.loadSeasons();
            if ($('seasonsMore')) $('seasonsMore').onclick = () => { this.seasonCount += SEASONS_STEP; this.loadSeasons(); };
        }

        tierName(x) { return x ? `${TIERS.has(x.tier) ? t(`tier_${x.tier}`) : x.tier} ${x.tier === 'Master' || x.tier === 'Survivor' ? '' : x.sub}`.trim() : ''; }

        // --- Chart ---
        open(r) {
            const T = this.tracker, accountId = this.data.player.account_id || r.account_id;
            const recent = T.recent.find((x) => x.match_id === r.match_id);
            T.openMatch({ match_id: r.match_id, account_id: accountId }, recent ? `r-${num(recent.id)}` : `s-${r.match_id}-${accountId}`);
        }

        setupBars(box, bars) {
            const tip = $('barTip');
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
            box.onclick = (e) => { const b = e.target.closest('[data-bar]'); if (b) this.open(bars[+b.dataset.bar]); };
        }
    };
})();
