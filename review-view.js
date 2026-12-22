// Squad review: landings and deaths over all matches on the open map
(function () {
    'use strict';
    const { t, $, esc, num, fmtInt, fmtDec, fmtPct, fmtClock, seg, onSeg } = PubgUi;
    const LANDING = '#86c25f', DEATH = '#f0735c';
    const SHOWN = 6; // places in a table and numbers on the map
    const LETTERS = 'ABCDEFGHIJ';

    window.PubgReviewView = class {
        constructor(tracker) {
            this.tracker = tracker;
            this.token = 0;
            this.who = 'squad';
            this.layer = 'landings';
        }

        reset() { this.data = null; if ($('main').dataset.view === 'review') this.render(); }

        async render() {
            const T = this.tracker, meta = T.meta, token = ++this.token;
            if (!meta) return;
            const s = meta.team_stats.find((x) => x.name === T.nick) || meta.team_stats[0];
            this.player = { name: s.name, account_id: s.account_id || '' };
            const key = `${this.player.account_id || this.player.name}|${meta.map}`;
            if (!this.data || this.data.key !== key) {
                this.data = this.result = null;
                const current = () => token === this.token && $('main').dataset.view === 'review';
                $('review').innerHTML = `<p class="empty">${esc(t('loading'))}</p>`;
                T.render();
                try {
                    const [res, rows] = await Promise.all([
                        T.source.review(meta, this.player, PubgHeatmap.extractPoints, PubgReview.fromTelemetry,
                            (i, n) => { if (current()) $('review').innerHTML = `<p class="empty">${esc(t('heatLoading', { i, n }))}</p>`; return current(); }),
                        T.source.playerMatches(this.player),
                    ]);
                    if (!current()) return;
                    this.data = { key, res, rows };
                } catch (e) {
                    if (current()) $('review').innerHTML = `<p class="empty">${esc(I18n.message(e.message))}</p>`;
                    return;
                }
            }
            this.drawPanel();
        }

        drawPanel() {
            const { res, rows } = this.data, T = this.tracker, el = $('review');
            const R = this.result = PubgReview.analyze(res.matches, this.who === 'squad' ? null : this.player);
            const maps = [...new Map(rows.map((r) => [r.map, r.map_name]))];
            const landing = (l) => R.landings.indexOf(l) + 1;
            const says = [];
            if (R.best) says.push(t('bestLanding', { n: landing(R.best), rank: fmtDec(R.best.avgRank, 1), m: R.best.matches }));
            if (R.worst) says.push(t('worstLanding', { n: landing(R.worst), rank: fmtDec(R.worst.avgRank, 1), m: R.worst.matches }));
            if (R.deaths[0] && R.deaths[0].count >= PubgReview.MIN_MATCHES) says.push(t('topDeath', { n: LETTERS[0], share: fmtPct(R.deaths[0].share), time: fmtClock(Math.round(R.deaths[0].survived)) }));
            const table = this.layer === 'landings'
                ? `<table class="board places"><thead><tr><th scope="col"></th><th scope="col">${esc(t('matches'))}</th><th scope="col">${esc(t('avgRank'))}</th><th scope="col">${esc(t('kills'))}</th><th scope="col">${esc(t('damage'))}</th></tr></thead><tbody>${
                    R.landings.slice(0, SHOWN).map((l, i) => `<tr class="${l === R.best ? 'best' : ''}"><td><button type="button" class="spot land" data-spot="${i}" aria-label="${esc(t('showPlace', { n: i + 1 }))}">${i + 1}</button></td><td>${l.matches}</td><td>${fmtDec(l.avgRank, 1)}</td><td>${fmtDec(l.kills, 1)}</td><td>${fmtInt(l.damage)}</td></tr>`).join('')}</tbody></table>`
                : `<table class="board places"><thead><tr><th scope="col"></th><th scope="col">${esc(t('deaths'))}</th><th scope="col">${esc(t('share'))}</th><th scope="col">${esc(t('avgTime'))}</th></tr></thead><tbody>${
                    R.deaths.slice(0, SHOWN).map((d, i) => `<tr><td><button type="button" class="spot dead" data-spot="${i}" aria-label="${esc(t('showPlace', { n: LETTERS[i] }))}">${LETTERS[i]}</button></td><td>${d.count}</td><td>${fmtPct(d.share)}</td><td>${fmtClock(Math.round(d.survived))}</td></tr>`).join('')}</tbody></table>`;
            const empty = this.layer === 'landings' ? !R.landings.length : !R.deaths.length;
            el.innerHTML = `<div class="panel-head">${T.playerSelect('reviewWho')}<select id="reviewMap" aria-label="${esc(t('map'))}">${maps.map(([id, name]) => `<option value="${esc(id)}" ${id === T.meta.map ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></div>
                <div class="scroll details">
                    ${seg('who', [['squad', t('wholeSquad')], ['me', this.player.name]], this.who)}
                    <p class="muted">${esc(t('reviewOf', { n: R.matches }))}${num(res.missing_telemetry) ? `, ${esc(t('heatMissing', { n: num(res.missing_telemetry) }))}` : ''}</p>
                    ${says.length ? `<ul class="says">${says.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(t('reviewFew'))}</p>`}
                    ${R.died ? `<h3>${esc(t('whenDie'))}</h3><dl class="facts">${['early', 'middle', 'late'].map((k) => `<div><dt>${esc(t(`die_${k}`))}</dt><dd>${fmtPct(R.phases[k])}<i class="meter" style="width:${(R.phases[k] * 100).toFixed(1)}%"></i></dd></div>`).join('')}</dl>` : ''}
                    ${seg('layer', [['landings', t('landings')], ['deaths', t('deaths')]], this.layer)}
                    ${empty ? `<p class="muted">${esc(t('heatEmpty'))}</p>` : table}
                    <p class="muted">${esc(t(this.layer === 'landings' ? 'landingsHint' : 'deathsHint'))}</p>
                </div>`;
            onSeg(el, 'who', (v) => { this.who = v; this.drawPanel(); });
            onSeg(el, 'layer', (v) => { this.layer = v; this.drawPanel(); });
            el.querySelectorAll('[data-spot]').forEach((b) => { b.onclick = () => T.focusOn((this.layer === 'landings' ? R.landings : R.deaths)[+b.dataset.spot]); });
            $('reviewWho').onchange = (e) => { T.selectPlayer(e.target.value); this.render(); };
            $('reviewMap').onchange = (e) => {
                const r = rows.find((x) => x.map === e.target.value);
                T.openMatch({ match_id: r.match_id, account_id: this.player.account_id || r.account_id }, `s-${r.match_id}-${this.player.account_id}`);
            };
            T.render();
        }

        // Called while the map is drawn
        draw(ctx) {
            const T = this.tracker, R = this.result;
            if (!R) return;
            const landings = this.layer === 'landings';
            const places = landings ? R.landings : R.deaths, color = landings ? LANDING : DEATH;
            for (const p of places) {
                for (const [x, y] of p.points) {
                    const s = T.screen({ x, y });
                    ctx.beginPath(); ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
                    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#14170f'; ctx.stroke();
                }
            }
            places.slice(0, SHOWN).forEach((p, i) => {
                const s = T.screen(p), r = Math.max(13, T.px(PubgReview.RADIUS) * T.scale);
                ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
                ctx.globalAlpha = 0.28; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
                ctx.lineWidth = p === R.best ? 4 : 2; ctx.strokeStyle = p === R.best ? '#fff' : color; ctx.stroke();
                ctx.beginPath(); ctx.arc(s.x, s.y, 12, 0, Math.PI * 2);
                ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#14170f'; ctx.stroke();
                ctx.fillStyle = '#14170f'; ctx.font = "800 16px 'Sofia Sans Condensed', sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(landings ? String(i + 1) : LETTERS[i], s.x, s.y + 1);
            });
        }
    };
})();
