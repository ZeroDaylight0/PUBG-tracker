// Data sources for PUBG Tracker.
//  - "server": the local Python proxy (app.py) keeps the API key on the machine.
//  - "browser": static hosting (GitHub Pages). The browser talks to api.pubg.com directly
//    with the visitor's own key, which never leaves their browser.
//  - "demo": bundled sample matches, no key needed.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.PubgData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const MAP_NAMES = {
        Baltic_Main: 'Erangel', Erangel_Main: 'Erangel', Desert_Main: 'Miramar', Savage_Main: 'Sanhok',
        Summerland_Main: 'Karakin', Chimera_Main: 'Paramo', Tiger_Main: 'Taego', Kiki_Main: 'Deston',
        Neon_Main: 'Rondo', DihorOtok_Main: 'Vikendi', Heaven_Main: 'Haven', Range_Main: 'Camp Jackal',
    };
    const MAP_ASSETS = {
        Baltic_Main: 'Erangel_Main', Erangel_Main: 'Erangel_Main', Desert_Main: 'Miramar_Main', Savage_Main: 'Sanhok_Main',
        Summerland_Main: 'Karakin_Main', Chimera_Main: 'Paramo_Main', Tiger_Main: 'Taego_Main', Kiki_Main: 'Deston_Main',
        Neon_Main: 'Rondo_Main', DihorOtok_Main: 'Vikendi_Main', Heaven_Main: 'Haven_Main', Range_Main: 'Camp_Jackal_Main',
    };
    const MAP_URLS = {
        low: (n) => `https://raw.githubusercontent.com/pubg/api-assets/master/Assets/Maps/${n}_Low_Res.png`,
        high: (n) => `https://media.githubusercontent.com/media/pubg/api-assets/master/Assets/Maps/${n}_High_Res.png`,
    };
    // Telemetry may only come from the official CDN (or the bundled demo files)
    const TELEMETRY_URL = /^(https:\/\/telemetry-cdn\.pubg\.com\/[^\s]*|demo\/telemetry-\d+\.json)$/;
    const STORE_KEY = 'pubgTrackerSession';
    const KEY_KEY = 'pubgTrackerApiKey';
    const MAX_MATCHES = 20;

    class PubgApiError extends Error {}

    function formatDate(iso) {
        const d = new Date(iso);
        if (isNaN(d)) return iso || '';
        const p = (n) => String(n).padStart(2, '0');
        return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
    }

    const optional = (v) => (v === undefined || v === null ? null : Math.floor(v));

    function participantStats(s) {
        return {
            name: s.name || '',
            account_id: s.playerId || '',
            kills: s.kills || 0,
            knocks: s.DBNOs || 0,
            assists: s.assists || 0,
            headshots: s.headshotKills || 0,
            damage: Math.round(s.damageDealt || 0),
            revives: s.revives || 0,
            longest: Math.round(s.longestKill || 0),
            survived: Math.floor(s.timeSurvived || 0),
            rank: s.winPlace || 0,
            dist: Math.floor((s.walkDistance || 0) + (s.rideDistance || 0) + (s.swimDistance || 0)),
            heals: optional(s.heals), boosts: optional(s.boosts), weapons: optional(s.weaponsAcquired), streak: optional(s.killStreaks),
            roadkills: optional(s.roadKills), vehicles: optional(s.vehicleDestroys),
            walk: optional(s.walkDistance), ride: optional(s.rideDistance), swim: optional(s.swimDistance),
        };
    }

    // Every team of the match, best place first. Same as build_lobby() in app.py
    function buildLobby(participants, rosters, myRosterId) {
        const rosterOf = new Map();
        for (const r of rosters) for (const p of r.relationships.participants.data) rosterOf.set(p.id, r.id);
        const teams = new Map();
        for (const [id, p] of participants) {
            const key = rosterOf.get(id) || id;
            if (!teams.has(key)) teams.set(key, []);
            teams.get(key).push(participantStats(p.attributes.stats));
        }
        const byName = (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());
        return [...teams].map(([key, players]) => ({
            rank: players[0].rank,
            mine: !!myRosterId && key === myRosterId,
            players: players.sort((a, b) => b.kills - a.kills || b.damage - a.damage || byName(a, b)).map((p) => ({
                name: p.name, kills: p.kills, knocks: p.knocks, damage: p.damage, survived: p.survived, bot: p.account_id.startsWith('ai.'),
            })),
        })).sort((a, b) => a.rank - b.rank || byName(a.players[0], b.players[0]));
    }

    // Same as summarize_match() in app.py
    function summarizeMatch(match, playerId, searchedName) {
        const included = match.included || [];
        const participants = new Map(included.filter((i) => i.type === 'participant').map((p) => [p.id, p]));
        const me = [...participants.values()].find((p) => p.attributes.stats.playerId === playerId);
        if (!me) throw new PubgApiError('Player is missing from match roster');
        const roster = included.find((r) => r.type === 'roster'
            && r.relationships.participants.data.some((p) => p.id === me.id));
        const refs = roster ? roster.relationships.participants.data : [{ id: me.id }];
        const team = refs.filter((r) => participants.has(r.id)).map((r) => participantStats(participants.get(r.id).attributes.stats));
        const myName = me.attributes.stats.name || searchedName;
        team.sort((a, b) => (a.name !== myName) - (b.name !== myName) || b.kills - a.kills || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

        const attrs = match.data.attributes;
        const asset = included.find((i) => i.type === 'asset');
        const mine = participantStats(me.attributes.stats);
        return {
            match_id: match.data.id,
            account_id: playerId,
            telemetry: asset ? asset.attributes.URL : null,
            searched_nick: myName,
            team_stats: team,
            map: attrs.mapName,
            map_name: MAP_NAMES[attrs.mapName] || attrs.mapName,
            mode: attrs.gameMode || '',
            duration: attrs.duration || 0,
            created_at: attrs.createdAt || '',
            date: formatDate(attrs.createdAt),
            rank: mine.rank, kills: mine.kills, knocks: mine.knocks, damage: mine.damage,
            survived: mine.survived,
            players: participants.size,
            lobby: buildLobby(participants, included.filter((i) => i.type === 'roster'), roster && roster.id),
        };
    }

    function listItem(m, i) {
        return { id: i + 1, match_id: m.match_id, map: m.map_name, mode: m.mode, created_at: m.created_at || '', date: m.date, rank: m.rank, kills: m.kills, knocks: m.knocks, damage: m.damage, survived: m.survived };
    }

    async function apiGet(url, key, fetchImpl) {
        let res;
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                res = await fetchImpl(url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.api+json' } });
            } catch (e) {
                throw new PubgApiError('Could not reach api.pubg.com (network or browser blocked the request)');
            }
            if (res.status !== 429 || attempt === 2) break;
            await new Promise((r) => setTimeout(r, 5000));
        }
        if (res.status === 401) throw new PubgApiError('PUBG API rejected the key (401). Check your API key.');
        if (res.status === 404) throw new PubgApiError('Not found (404). Check the nickname (it is case-sensitive) and the platform.');
        if (res.status === 429) throw new PubgApiError('PUBG API rate limit reached (429). Wait a minute and try again.');
        if (!res.ok) throw new PubgApiError(`PUBG API error ${res.status}`);
        return res.json();
    }

    // Browser version of load_matches() in app.py
    async function loadMatchesDirect({ key, nickname, platform, count }, fetchImpl) {
        fetchImpl = fetchImpl || fetch.bind(globalThis);
        count = Math.max(1, Math.min(MAX_MATCHES, parseInt(count, 10) || 5));
        const base = `https://api.pubg.com/shards/${encodeURIComponent(platform)}`;
        const r = await apiGet(`${base}/players?filter[playerNames]=${encodeURIComponent(nickname)}`, key, fetchImpl);
        if (!r.data || !r.data.length) throw new PubgApiError('Player not found');
        const player = r.data[0];
        const name = player.attributes.name || nickname;
        const mids = player.relationships.matches.data.slice(0, count).map((m) => m.id);
        if (!mids.length) throw new PubgApiError('No matches in the last 14 days');
        const results = await Promise.all(mids.map((mid) =>
            apiGet(`${base}/matches/${mid}`, key, fetchImpl).then((m) => summarizeMatch(m, player.id, name)).catch(() => null)));
        const matches = results.filter(Boolean);
        if (!matches.length) throw new PubgApiError('Could not load any match');
        return matches;
    }

    const storage = {
        get(kind, k) { try { return JSON.parse(globalThis[kind].getItem(k)); } catch (e) { return null; } },
        set(kind, k, v) { try { globalThis[kind].setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
        del(kind, k) { try { globalThis[kind].removeItem(k); } catch (e) { /* ignore */ } },
    };

    async function getJson(url, what) {
        let res;
        try { res = await fetch(url); } catch (e) {
            throw new Error(`${what}: the download was blocked (network or CORS)`);
        }
        if (!res.ok) {
            // The local server explains what went wrong in { error }
            let reason = '';
            try { reason = (await res.json()).error || ''; } catch (e) { /* not JSON */ }
            throw new Error(reason || `${what} failed (${res.status})`);
        }
        return res.json();
    }

    const query = (params) => Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

    // ref: list index of the latest search (number), or a stored match { match_id, account_id }
    class ServerSource {
        constructor() { this.mode = 'server'; this.stored = true; }
        list() { return getJson('matches_list', 'Match list'); }
        meta(ref) {
            if (ref && typeof ref === 'object') return getJson(`match_meta?${query({ match_id: ref.match_id, account_id: ref.account_id })}`, 'Match');
            return getJson(`match_meta?i=${encodeURIComponent(ref)}`, 'Match');
        }
        telemetry(meta) { return getJson(`fetch_telemetry?${query({ match_id: meta.match_id })}`, 'Telemetry download'); }
        mapUrl(map, q) { return `fetch_image?${query({ map_id: map, q })}`; }
        dictionaries() { return getJson('dictionaries', 'Dictionaries').catch(() => ({})); }
        // Local match database
        history(params) { return getJson(`api/history?${query(params || {})}`, 'Stored matches'); }
        historyFilters() { return getJson('api/history/filters', 'Stored matches'); }
        // One row per stored match of this player, newest first
        playerMatches(player) { return getJson(`api/player_matches?${query({ account_id: player.account_id })}`, 'Statistics'); }
        // Every stored match of this player on the map, aggregated by the server
        heatmapAll(meta, player) {
            return getJson(`api/heatmap?${query({ account_id: player.account_id, map: meta.map })}`, 'Heatmap');
        }
    }

    // Matches are kept in sessionStorage; telemetry and map images are fetched straight from PUBG / GitHub
    class BrowserSource {
        constructor(session) {
            this.session = session; this.mode = session.demo ? 'demo' : 'browser'; this.stored = false;
            this.heatCache = new Map();
        }
        async list() { return this.session.matches.map(listItem); }
        async meta(i) {
            const m = i && typeof i === 'object' ? this.session.matches.find((x) => x.match_id === i.match_id) : this.session.matches[i - 1];
            if (!m) throw new Error('Match not found');
            return m;
        }
        telemetry(meta) {
            if (!TELEMETRY_URL.test(String(meta.telemetry || ''))) return Promise.reject(new Error('Telemetry URL is not allowed'));
            return getJson(meta.telemetry, 'Telemetry download');
        }
        async playerMatches(player) {
            const rows = [];
            for (const m of this.session.matches) {
                const s = m.team_stats.find((t) => (player.account_id && t.account_id ? t.account_id === player.account_id : t.name === player.name));
                if (s) rows.push(Object.assign({}, s, { match_id: m.match_id, map: m.map, map_name: m.map_name, mode: m.mode, created_at: m.created_at || '', date: m.date }));
            }
            return rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        }
        // No database here: aggregate the matches of this session that were played on the same map
        async heatmapAll(meta, player, extract, onProgress) {
            const same = this.session.matches.filter((m) => m.map === meta.map);
            const layers = {};
            let used = 0;
            for (const [i, m] of same.entries()) {
                const key = `${m.match_id}|${player.name}`;
                if (!this.heatCache.has(key)) {
                    if (onProgress) onProgress(i + 1, same.length);
                    try {
                        this.heatCache.set(key, extract(await this.telemetry(m), player));
                    } catch (e) {
                        continue;
                    }
                }
                const pts = this.heatCache.get(key);
                for (const [k, v] of Object.entries(pts)) (layers[k] = layers[k] || []).push(...v);
                used++;
            }
            return { map: meta.map, matches: used, stored_matches: same.length, missing_telemetry: same.length - used, layers };
        }
        mapUrl(map, q) {
            const name = MAP_ASSETS[map];
            return name ? MAP_URLS[q](name) : '';
        }
        dictionaries() {
            return Promise.all(['damageCauserName', 'damageTypeCategory'].map((k) => getJson(`data/${k}.json`, k).catch(() => ({}))))
                .then(([damageCauserName, damageTypeCategory]) => ({ damageCauserName, damageTypeCategory }));
        }
    }

    // Is the local Python server behind this page?
    // /mode of the local server ({ mode, api_key, stored }), or null on static hosting
    async function serverInfo() {
        try {
            const r = await fetch('mode', { cache: 'no-store' });
            if (r.ok) {
                const info = await r.json();
                if (info && info.mode === 'server') return info;
            }
        } catch (e) { /* static hosting */ }
        return null;
    }

    async function detectMode() {
        return (await serverInfo()) ? 'server' : 'browser';
    }

    async function getSource() {
        const session = storage.get('sessionStorage', STORE_KEY);
        if (session && session.matches && session.matches.length) return new BrowserSource(session);
        if ((await detectMode()) === 'server') return new ServerSource();
        return null;
    }

    function saveSession(matches, demo) {
        return storage.set('sessionStorage', STORE_KEY, { matches, demo: !!demo });
    }
    function clearSession() { storage.del('sessionStorage', STORE_KEY); }

    async function loadDemo() {
        const matches = await getJson('demo/matches.json', 'Demo data');
        saveSession(matches, true);
        return matches;
    }

    const apiKey = {
        get() { return storage.get('localStorage', KEY_KEY) || storage.get('sessionStorage', KEY_KEY) || ''; },
        set(key, remember) {
            storage.del('localStorage', KEY_KEY); storage.del('sessionStorage', KEY_KEY);
            storage.set(remember ? 'localStorage' : 'sessionStorage', KEY_KEY, key);
        },
        remembered() { return !!storage.get('localStorage', KEY_KEY); },
    };

    return {
        MAP_NAMES, MAP_ASSETS, TELEMETRY_URL, PubgApiError, summarizeMatch, participantStats, formatDate, loadMatchesDirect,
        ServerSource, BrowserSource, serverInfo, detectMode, getSource, saveSession, clearSession, loadDemo, apiKey, listItem,
    };
});
