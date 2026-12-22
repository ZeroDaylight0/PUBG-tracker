// Small helpers shared by the views of index.html
(function () {
    'use strict';
    const { t } = I18n;
    const MODE_NAMES = { 'squad-fpp': 'Squad FPP', squad: 'Squad TPP', 'duo-fpp': 'Duo FPP', duo: 'Duo TPP', 'solo-fpp': 'Solo FPP', solo: 'Solo TPP' };

    const $ = (id) => document.getElementById(id);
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
    const fmtDay = (m, month = 'short') => { const d = new Date(m.created_at || NaN); return isNaN(d) ? String(m.date || '').split(' ')[0] : d.toLocaleDateString(I18n.lang, { day: 'numeric', month }); };
    const press = (buttons, on) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(on(b))));
    // Segmented switch: options are [value, text]
    const seg = (attr, options, active) => `<div class="seg" role="group">${options.map(([v, text]) => `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${v === active}">${esc(text)}</button>`).join('')}</div>`;
    // Redrawing replaces the pressed button, so the focus goes to its copy
    function onSeg(el, attr, change) {
        el.querySelectorAll(`[data-${attr}]`).forEach((b) => {
            b.onclick = () => { const v = b.getAttribute(`data-${attr}`); change(v); const next = el.querySelector(`[data-${attr}="${v}"]`); if (next) next.focus({ preventScroll: true }); };
        });
    }

    // Players of the squad, in the order of the numbers 1-4 in the game
    const COLORS = ['#ffc531', '#ff7a4d', '#55a8ff', '#5fd47a'];
    const FONT = "Rubik, sans-serif"; // for canvases

    window.PubgUi = { COLORS, FONT, t, $, esc, num, clamp, fmtInt, fmtDec, fmtPct, fmtClock, fmtMode, fmtDate, fmtDay, press, seg, onSeg };
})();
