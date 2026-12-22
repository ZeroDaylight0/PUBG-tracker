// Comparison of up to four players: who carries, every metric on one line, seasons, matches and maps
(function () {
    'use strict';
    const { COLORS, t, $, esc, num, fmtInt, fmtDec, fmtPct, fmtClock, fmtDate, seg, onSeg } = PubgUi;
    const MAX_PLAYERS = 4, SEASONS = 6, LATEST = 8;
    const FORMAT = {
        kd: (v) => fmtDec(v, 2), avgDamage: fmtInt, killsPerMatch: (v) => fmtDec(v, 1), headshotRate: fmtPct, longest: (v) => t('meters', { n: fmtInt(v) }),
        winRate: fmtPct, top10: fmtPct, avgRank: (v) => fmtDec(v, 1), avgSurvived: (v) => fmtClock(Math.round(v)),
    };
    const SEASON_METRICS = ['kd', 'avgDamage', 'winRate', 'top10'];
    const MAP_METRICS = ['avgDamage', 'kd', 'killsPerMatch', 'winRate', 'avgRank'];
    const idOf = (p) => p.account_id || p.name;

    // The player's colour mixed into the empty cell, with whichever text colour reads better on it
    const shade = (hex, part) => {
        const mix = [1, 3, 5].map((k, i) => Math.round(parseInt(hex.slice(k, k + 2), 16) * part + [40, 47, 61][i] * (1 - part)));
        const [r, g, b] = mix.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return `background:rgb(${mix});color:${0.2126 * r + 0.7152 * g + 0.0722 * b > 0.183 ? '#17130a' : '#fff'}`;
    };

    window.PubgCompareView = class {
        constructor(tracker) {
            this.tracker = tracker;
            this.token = 0;
            this.players = null; // [{ account_id, name }]
            this.rows = new Map(); this.seasons = new Map();
            this.scope = 'common'; this.kind = 'normal'; this.seasonKey = 'kd'; this.mapKey = 'avgDamage';
            let wide = innerWidth;
            addEventListener('resize', () => { if (innerWidth === wide || $('main').dataset.view !== 'compare' || !this.known) return; wide = innerWidth; this.draw(); });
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

        // One line per metric: every player stands where the value is between zero and the best one
        lineHtml(label, values, best, format, better = 1) {
            const known = values.flatMap((v, i) => (v === null ? [] : [{ v: num(v), i }]));
            const top = Math.max(...known.map((x) => x.v)), low = Math.min(...known.map((x) => x.v));
            const at = (v) => (better > 0 ? (top ? v / top : 0) : (v ? low / v : 0));
            return `<div class="line"><span>${esc(label)}</span><div class="rail">${known.map((x) => ({ ...x, at: at(x.v) })).sort((a, b) => a.at - b.at)
                .map((x) => `<b class="${best.includes(x.i) ? 'best' : ''}" data-at="${x.at.toFixed(4)}" style="background:${COLORS[x.i]}" title="${esc(this.players[x.i].name)}"><span class="sr">${esc(this.players[x.i].name)} </span>${esc(format(x.v))}</b>`).join('')}</div></div>`;
        }

        // Equal and close values stand side by side, not on top of each other
        placeLines() {
            $('compare').querySelectorAll('.rail').forEach((rail) => {
                const marks = [...rail.children], w = marks.length ? marks[0].offsetWidth : 0, room = rail.clientWidth - w, gap = w + 4;
                const x = marks.map((m) => m.dataset.at * room);
                for (let i = 1; i < x.length; i++) x[i] = Math.max(x[i], x[i - 1] + gap);
                if (x.length) x[x.length - 1] = Math.min(x[x.length - 1], room);
                for (let i = x.length - 2; i >= 0; i--) x[i] = Math.min(x[i], x[i + 1] - gap);
                marks.forEach((m, i) => { m.style.left = `${Math.max(0, x[i]).toFixed(1)}px`; });
            });
        }

        // Rows are players, columns are maps or matches; a stronger colour is a better value
        gridHtml(columns, format, better = 1) {
            const all = columns.flatMap((c) => c.values).filter((v) => v !== null).map(num), top = Math.max(...all, 0), low = Math.min(...all);
            const cell = (v, i, best) => {
                if (v === null) return '<td></td>';
                const k = better > 0 ? (top ? num(v) / top : 0) : (num(v) ? low / num(v) : 0);
                return `<td><i class="${best.includes(i) ? 'best' : ''}" style="${shade(COLORS[i], 0.12 + k * 0.88)}">${esc(format(v))}</i></td>`;
            };
            return `<div class="wide"><table class="heat"><thead><tr><td></td>${columns.map((c) => `<th scope="col">${c.head}</th>`).join('')}</tr></thead><tbody>${
                this.players.map((p, i) => `<tr><th scope="row">${esc(p.name)}</th>${columns.map((c) => cell(c.values[i], i, c.best)).join('')}</tr>`).join('')}</tbody></table></div>`;
        }

        // Seasons from left to right, a line per player with the name and the latest value at its end
        chartHtml(seasons, format) {
            const small = innerWidth <= 900, W = small ? 350 : 660, H = small ? 260 : 300, L = 46, R = small ? 128 : 170, B = 34, T = 14;
            const all = seasons.flatMap((s) => s.values).filter((v) => v !== null).map(num);
            const top = Math.max(...all), low = Math.min(...all), pad = (top - low) * 0.12 || top * 0.1 || 1, hi = top + pad, lo = Math.max(0, low - pad);
            const X = (i) => (seasons.length < 2 ? (W - R + L) / 2 : L + i * (W - R - L) / (seasons.length - 1)), Y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
            const ends = this.players.flatMap((p, i) => { const last = seasons.findLastIndex((s) => s.values[i] !== null); return last < 0 ? [] : [{ i, last, v: num(seasons[last].values[i]), y: Y(num(seasons[last].values[i])) }]; }).sort((a, b) => a.y - b.y);
            for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 21);
            const over = ends.length ? ends[ends.length - 1].y - (H - B) : 0;
            if (over > 0) ends.forEach((e) => { e.y -= over; });
            const lines = this.players.map((p, i) => {
                const pts = seasons.flatMap((s, k) => (s.values[i] === null ? [] : [[X(k), Y(num(s.values[i])), s]]));
                return `<polyline points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" stroke="${COLORS[i]}"/>${pts.map(([x, y, s]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${COLORS[i]}"><title>${esc(`${p.name}, ${t('season', { n: s.number })}: ${format(s.values[i])}`)}</title></circle>`).join('')}`;
            }).join('');
            const spoken = seasons.map((s) => `${t('season', { n: s.number })}: ${this.players.map((p, i) => (s.values[i] === null ? '' : `${p.name} ${format(s.values[i])}`)).filter(Boolean).join(', ')}`).join('. ');
            return `<svg class="lines" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spoken)}">${[hi - pad, (hi + lo) / 2, lo + (low > pad ? pad : 0)].map((v) => `<path d="M${L} ${Y(v).toFixed(1)}H${W - R}"/><text x="0" y="${(Y(v) + 5).toFixed(1)}">${esc(format(v))}</text>`).join('')}${
                seasons.map((s, k) => `<text x="${X(k).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(s.number)}</text>`).join('')}${lines}${
                ends.map((e) => `<text class="name" x="${(X(seasons.length - 1) + 14).toFixed(1)}" y="${(e.y + 5).toFixed(1)}">${esc(this.players[e.i].name.slice(0, small ? 12 : 14))} <tspan>${small ? '' : esc(format(e.v))}</tspan></text>`).join('')}</svg>`;
        }

        draw() {
            const el = $('compare'), P = this.players, T = this.tracker, all = P.map((p) => this.rows.get(idOf(p)) || []);
            const common = PubgCompare.shared(all), several = P.length > 1, C = PubgCompare.carry(all);
            const together = several && this.scope === 'common', lists = together ? common : all;
            const others = this.known.filter((p) => !P.some((x) => idOf(x) === idOf(p)));
            const options = (keys, active) => keys.map((k) => `<option value="${k}" ${k === active ? 'selected' : ''}>${esc(t(k))}</option>`).join('');
            const card = (cls, title, control, html) => `<section class="card ${cls}"><div class="card-head"><h3>${esc(title)}</h3>${control}</div>${html}</section>`;
            const image = (map) => { const src = T.source.mapUrl(map, 'low'); return src ? `<img src="${esc(src)}" alt="" loading="lazy">` : ''; };
            const table = PubgCompare.table(lists), byKey = Object.fromEntries(table.map((r) => [r.key, r]));

            // Who carries: the wider the card, the more of the damage
            const share = together && C.matches > 0;
            const who = `<div class="who" style="--n:${P.length};--cols:${P.map((p, i) => `minmax(0, ${share ? Math.max(0.6, C.players[i].damage * P.length).toFixed(3) : 1}fr)`).join(' ')}">${P.map((p, i) => {
                const damage = byKey.avgDamage.values[i];
                const main = share ? [fmtPct(C.players[i].damage), t('ofDamage')] : damage === null ? ['–', t('nobody')] : [fmtInt(damage), t('avgDamage')];
                const more = share ? [t('ofKills', { n: fmtPct(C.players[i].kills) }), t('firstIn', { n: C.players[i].first, of: C.matches })] : [];
                return `<div style="background:${COLORS[i]}"><h3>${esc(p.name)}</h3>${several ? `<button type="button" data-drop="${i}" title="${esc(t('removePlayer', { name: p.name }))}" aria-label="${esc(t('removePlayer', { name: p.name }))}"><svg class="icon"><use href="#i-close"/></svg></button>` : ''}<p><strong>${esc(main[0])}</strong> ${esc(main[1])}</p>${more.length ? `<small>${more.map((x) => `<span>${esc(x)}</span>`).join('')}</small>` : ''}</div>`;
            }).join('')}</div>`;

            const cards = [];
            if (lists.some((rows) => rows.length)) {
                const same = table.filter((r) => several && !r.best.length && r.values.every((v) => v !== null && v === r.values[0]));
                cards.push(card('full', t('byNumbers'), '', `${table.filter((r) => !same.includes(r)).map((r) => this.lineHtml(t(r.key), r.values, r.best, FORMAT[r.key], r.key === 'avgRank' ? -1 : 1)).join('')}${
                    same.length ? `<p class="same">${esc(t('equalAll'))}: ${same.map((r) => `${esc(t(r.key))} <b>${esc(FORMAT[r.key](r.values[0]))}</b>`).join(', ')}</p>` : ''}`));
            }
            const states = P.map((p) => this.seasons.get(idOf(p))), pending = states.reduce((n, s) => n + num(s && s.pending), 0), error = (states.find((s) => s && s.error) || {}).error;
            const seasons = PubgCompare.bySeason(states, this.kind, this.seasonKey);
            const status = states.some((s) => !s) ? t('loading') : error ? I18n.message(error) : pending ? t('seasonsLoading', { n: pending }) : seasons.length ? '' : t(this.kind === 'ranked' ? 'noRanked' : 'noSeasonData');
            cards.push(card('', t('seasonsBy'), `${seg('kind', [['normal', t('normalModes')], ['ranked', t('ranked')]], this.kind)}<select id="cmpSeason" aria-label="${esc(t('seasons'))}">${options(SEASON_METRICS, this.seasonKey)}</select>`,
                `${seasons.length ? this.chartHtml(seasons, FORMAT[this.seasonKey]) : ''}${status ? `<p class="muted" role="status">${esc(status)}</p>` : ''}`));
            if (several && C.matches) {
                cards.push(card('', t('latestCommon'), '', this.gridHtml(common[0].slice(0, innerWidth <= 900 ? 4 : LATEST).map((r) => {
                    const values = common.map((rows) => num(rows.find((x) => x.match_id === r.match_id).damage));
                    const title = `${r.map_name}, ${t('place', { n: num(r.rank) })}, ${fmtDate(r)}`;
                    return { values, best: PubgCompare.leaders(values), head: `<button type="button" class="tile" data-open="${esc(r.match_id)}" title="${esc(title)}" aria-label="${esc(title)}">${image(r.map)}<span class="${num(r.rank) === 1 ? 'won' : ''}">${esc(t('place', { n: num(r.rank) }))}</span></button>` };
                }), fmtInt)));
            }
            if (lists.some((rows) => rows.length)) {
                const maps = new Map(lists.flat().map((r) => [r.map_name, r.map]));
                cards.push(card('full', t('byMap'), `<select id="cmpMap" aria-label="${esc(t('byMap'))}">${options(MAP_METRICS, this.mapKey)}</select>`, this.gridHtml(PubgCompare.byMap(lists, this.mapKey).map((m) => (
                    { values: m.values, best: m.best, head: `<span class="tile">${image(maps.get(m.map))}<span>${esc(m.map)} <small>${num(m.matches)}</small></span></span>` })), FORMAT[this.mapKey], this.mapKey === 'avgRank' ? -1 : 1)));
            }
            const hint = !several ? t('compareOne') : this.scope === 'all' ? t('compareAll') : C.matches ? t('compareCommon', { n: C.matches }) : t('compareNone');
            el.innerHTML = `<div class="stats-head"><div><h2>${esc(t(share ? 'carry' : 'compare'))}</h2><p class="muted">${esc(hint)}</p></div>
                    <div class="pick">${several ? seg('scope', [['common', t('commonMatches')], ['all', t('allMatches')]], this.scope) : ''}${P.length < MAX_PLAYERS && others.length ? `<select id="cmpAdd" aria-label="${esc(t('addPlayer'))}"><option value="">${esc(t('addPlayer'))}</option>${others.map((p) => `<option value="${esc(idOf(p))}">${esc(p.name)} (${num(p.matches)})</option>`).join('')}</select>` : ''}</div></div>
                ${who}<div class="cards">${cards.join('')}</div>`;
            this.placeLines();

            onSeg(el, 'scope', (v) => { this.scope = v; this.draw(); });
            onSeg(el, 'kind', (v) => { this.kind = v; this.draw(); });
            const pick = (id, field) => { if ($(id)) $(id).onchange = (e) => { this[field] = e.target.value; this.draw(); $(id).focus({ preventScroll: true }); }; };
            pick('cmpSeason', 'seasonKey'); pick('cmpMap', 'mapKey');
            if ($('cmpAdd')) $('cmpAdd').onchange = (e) => { const p = others.find((x) => idOf(x) === e.target.value); if (p) { this.players.push({ account_id: p.account_id, name: p.name }); this.render(); } };
            el.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => { this.players.splice(+b.dataset.drop, 1); this.render(); }; });
            el.querySelectorAll('[data-open]').forEach((b) => {
                b.onclick = () => {
                    const recent = T.recent.find((x) => x.match_id === b.dataset.open);
                    T.openMatch({ match_id: b.dataset.open, account_id: P[0].account_id }, recent ? `r-${num(recent.id)}` : `s-${b.dataset.open}-${P[0].account_id}`);
                };
            });
        }
    };
})();
