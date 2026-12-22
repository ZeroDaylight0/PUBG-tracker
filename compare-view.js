// Comparison of up to four players: one table, every section uses the same player columns
(function () {
    'use strict';
    const { t, $, esc, num, fmtInt, fmtDec, fmtPct, fmtClock, fmtDate, seg, onSeg } = PubgUi;
    const MAX_PLAYERS = 4, SEASONS = 6, LATEST = 15;
    const COLORS = ['#e0b012', '#e5622a', '#3d93f0', '#4fae4a'];
    const FORMAT = {
        kd: (v) => fmtDec(v, 2), avgDamage: fmtInt, killsPerMatch: (v) => fmtDec(v, 1), headshotRate: fmtPct, longest: (v) => t('meters', { n: fmtInt(v) }),
        winRate: fmtPct, top10: fmtPct, avgRank: (v) => fmtDec(v, 1), avgSurvived: (v) => fmtClock(Math.round(v)),
    };
    const SEASON_METRICS = ['kd', 'avgDamage', 'winRate', 'top10'];
    const MAP_METRICS = ['avgDamage', 'kd', 'killsPerMatch', 'winRate', 'avgRank'];
    const idOf = (p) => p.account_id || p.name;

    window.PubgCompareView = class {
        constructor(tracker) {
            this.tracker = tracker;
            this.token = 0;
            this.players = null; // [{ account_id, name }]
            this.rows = new Map(); this.seasons = new Map();
            this.scope = 'common'; this.kind = 'normal'; this.seasonKey = 'kd'; this.mapKey = 'avgDamage';
        }

        reset() { this.rows.clear(); this.known = null; if ($('main').dataset.view === 'compare') this.render(); }

        async render() {
            const token = ++this.token, T = this.tracker;
            if (!T.meta) return;
            // Starts with the squad of the open match; later choices of the user stay
            if (!this.players) this.players = T.meta.team_stats.slice(0, MAX_PLAYERS).map((s) => ({ account_id: s.account_id || '', name: s.name }));
            const missing = this.players.filter((p) => !this.rows.has(idOf(p)));
            if (missing.length || !this.known) {
                if (!$('compare').childElementCount) $('compare').innerHTML = `<p class="muted">${esc(t('loading'))}</p>`;
                try {
                    const [known] = await Promise.all([this.known || T.source.people(), ...missing.map(async (p) => { this.rows.set(idOf(p), await T.source.playerMatches(p)); })]);
                    this.known = known;
                } catch (e) {
                    if (token === this.token) $('compare').innerHTML = `<p class="error">${esc(I18n.message(e.message) || t('statsFailed'))}</p>`;
                    return;
                }
                if (token !== this.token) return;
            }
            this.draw();
            this.loadSeasons();
        }

        async loadSeasons() {
            clearTimeout(this.timer);
            const wanted = this.players.filter((p) => { const s = this.seasons.get(idOf(p)); return !s || s.pending; });
            if (!wanted.length) return;
            await Promise.all(wanted.map(async (p) => {
                let res;
                try { res = await this.tracker.source.seasons(p, SEASONS); } catch (e) { res = { seasons: [], pending: 0, error: e.message }; }
                this.seasons.set(idOf(p), res);
            }));
            if ($('main').dataset.view !== 'compare') return;
            this.draw();
            if (this.players.some((p) => (this.seasons.get(idOf(p)) || {}).pending)) this.timer = setTimeout(() => { if ($('main').dataset.view === 'compare') this.loadSeasons(); }, 3000);
        }

        // A value with a bar of its size next to the others
        cells(values, best, format, bars = true) {
            const top = Math.max(...values.map((v) => num(v)));
            return values.map((v, i) => (v === null ? '<td class="none"></td>'
                : `<td class="${best.includes(i) ? 'best' : ''}">${esc(format(v))}${bars && top > 0 ? `<i style="width:${(num(v) / top * 100).toFixed(1)}%;background:${COLORS[i]}"></i>` : ''}</td>`)).join('');
        }

        draw() {
            const el = $('compare'), P = this.players, all = P.map((p) => this.rows.get(idOf(p)) || []);
            const common = PubgCompare.shared(all), several = P.length > 1;
            const lists = this.scope === 'common' && several ? common : all;
            const empty = !lists.some((rows) => rows.length);
            const others = this.known.filter((p) => !P.some((x) => idOf(x) === idOf(p)));
            const options = (keys, active) => keys.map((k) => `<option value="${k}" ${k === active ? 'selected' : ''}>${esc(t(k))}</option>`).join('');
            const section = (title, control = '') => `<tr class="section"><th scope="colgroup" colspan="${P.length + 1}"><div><h3>${esc(title)}</h3>${control}</div></th></tr>`;
            const row = (label, cells, attrs = '') => `<tr ${attrs}><th scope="row">${label}</th>${cells}</tr>`;

            const parts = [];
            if (!empty) parts.push(section(t('averages')), ...PubgCompare.table(lists).map(({ key, values, best }) => row(esc(t(key)), this.cells(values, best, FORMAT[key], key !== 'avgRank'))));
            const C = PubgCompare.carry(all);
            if (several && C.matches) {
                const share = (key, format) => { const v = C.players.map((p) => p[key]); return this.cells(v, PubgCompare.leaders(v), format); };
                parts.push(section(t('carry')), row(esc(t('shareDamage')), share('damage', fmtPct)), row(esc(t('shareKills')), share('kills', fmtPct)), row(esc(t('firstDamage')), share('first', fmtInt)));
            }
            const states = P.map((p) => this.seasons.get(idOf(p))), pending = states.reduce((n, s) => n + num(s && s.pending), 0), error = (states.find((s) => s && s.error) || {}).error;
            const seasons = PubgCompare.bySeason(states, this.kind, this.seasonKey).reverse();
            parts.push(section(t('seasons'), `<div class="pick">${seg('kind', [['normal', t('normalModes')], ['ranked', t('ranked')]], this.kind)}<select id="cmpSeason" aria-label="${esc(t('seasons'))}">${options(SEASON_METRICS, this.seasonKey)}</select></div>`));
            parts.push(...seasons.map((s) => row(`${esc(t('season', { n: s.number }))}${s.current ? ` <small>${esc(t('nowSeason'))}</small>` : ''}`, this.cells(s.values, s.best, FORMAT[this.seasonKey]))));
            const status = states.some((s) => !s) ? t('loading') : error ? I18n.message(error) : pending ? t('seasonsLoading', { n: pending }) : seasons.length ? '' : t(this.kind === 'ranked' ? 'noRanked' : 'noSeasonData');
            if (status) parts.push(`<tr><td class="status" colspan="${P.length + 1}">${esc(status)}</td></tr>`);
            if (!empty) {
                parts.push(section(t('byMap'), `<select id="cmpMap" aria-label="${esc(t('byMap'))}">${options(MAP_METRICS, this.mapKey)}</select>`),
                    ...PubgCompare.byMap(lists, this.mapKey).map((m) => row(`${esc(m.map)} <small>${esc(t('matchesOf', { n: m.matches }))}</small>`, this.cells(m.values, m.best, FORMAT[this.mapKey], this.mapKey !== 'avgRank'))));
            }
            if (several && C.matches) {
                parts.push(section(t('latestCommon')));
                common[0].slice(0, LATEST).forEach((r) => {
                    const mine = common.map((rows) => rows.find((x) => x.match_id === r.match_id)), damage = mine.map((x) => num(x.damage)), best = PubgCompare.leaders(damage);
                    parts.push(row(`<button type="button" data-open="${esc(r.match_id)}">${esc(r.map_name)} <span class="${num(r.rank) === 1 ? 'won' : ''}">${esc(t('place', { n: num(r.rank) }))}</span> <small>${esc(fmtDate(r))}</small></button>`,
                        mine.map((x, i) => `<td class="${best.includes(i) ? 'best' : ''}">${fmtInt(x.damage)} <small>${esc(t('killsOf', { n: num(x.kills) }))}</small></td>`).join('')));
                });
            }
            const hint = !several ? t('compareOne') : this.scope === 'all' ? t('compareAll') : C.matches ? t('compareCommon', { n: C.matches }) : t('compareNone');
            el.innerHTML = `<div class="stats-head"><div><h2>${esc(t('compare'))}</h2><p class="muted">${esc(hint)}</p></div>
                    <div class="pick">${several ? seg('scope', [['common', t('commonMatches')], ['all', t('allMatches')]], this.scope) : ''}${P.length < MAX_PLAYERS && others.length ? `<select id="cmpAdd" aria-label="${esc(t('addPlayer'))}"><option value="">${esc(t('addPlayer'))}</option>${others.map((p) => `<option value="${esc(idOf(p))}">${esc(p.name)} (${num(p.matches)})</option>`).join('')}</select>` : ''}</div></div>
                <div class="wide"><table class="compare"><thead><tr><td></td>${P.map((p, i) => `<th scope="col"><div><span class="mark" style="background:${COLORS[i]}">${i + 1}</span><span class="name">${esc(p.name)}</span>${several ? `<button type="button" class="drop" data-drop="${i}" title="${esc(t('removePlayer', { name: p.name }))}" aria-label="${esc(t('removePlayer', { name: p.name }))}">×</button>` : ''}</div></th>`).join('')}</tr></thead><tbody>${parts.join('')}</tbody></table></div>`;

            onSeg(el, 'scope', (v) => { this.scope = v; this.draw(); });
            onSeg(el, 'kind', (v) => { this.kind = v; this.draw(); });
            const pick = (id, field) => { if ($(id)) $(id).onchange = (e) => { this[field] = e.target.value; this.draw(); $(id).focus({ preventScroll: true }); }; };
            pick('cmpSeason', 'seasonKey'); pick('cmpMap', 'mapKey');
            if ($('cmpAdd')) $('cmpAdd').onchange = (e) => { const p = others.find((x) => idOf(x) === e.target.value); if (p) { this.players.push({ account_id: p.account_id, name: p.name }); this.render(); } };
            el.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => { this.players.splice(+b.dataset.drop, 1); this.render(); }; });
            el.querySelectorAll('[data-open]').forEach((b) => {
                b.onclick = () => {
                    const T = this.tracker, recent = T.recent.find((x) => x.match_id === b.dataset.open);
                    T.openMatch({ match_id: b.dataset.open, account_id: P[0].account_id }, recent ? `r-${num(recent.id)}` : `s-${b.dataset.open}-${P[0].account_id}`);
                };
            });
        }
    };
})();
