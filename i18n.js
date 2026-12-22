// Interface texts in English and Russian. The browser language decides, the header switch overrides it.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.I18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const en = {
        matchStats: 'Statistics', map: 'Map', newSearch: 'New search', switchLang: 'Русский',
        demoData: 'Demo data', browserMode: 'Browser mode',
        matches: 'Matches', latest: 'Latest', stored: 'Stored', allModes: 'All modes',
        prev: 'Back', next: 'Next', pageInfo: '{page} of {pages}', noStored: 'No stored matches fit these filters.',
        player: 'Player', mode: 'Mode',
        squad: 'Squad', log: 'Events', details: 'Player', noEvents: 'No fights in this match.',
        kills: 'Kills', knocks: 'Knocks', damage: 'Damage', assists: 'Assists', headshots: 'Headshots', longest: 'Longest kill',
        revives: 'Revives', survived: 'Survived', distance: 'Distance', damageTaken: 'Damage taken', botKills: 'Bot kills',
        weapons: 'Weapons', weapon: 'Weapon', hits: 'Hits', headHits: 'Head hits', noWeapons: 'No weapon damage in this match.',
        weaponsNoDamage: 'This match was stored before damage was tracked, so only kills are shown.',
        KILL: 'Killed', FINISH: 'Finished', KNOCK: 'Knocked', KNOCKED: 'Knocked by', REVIVE: 'Revived', REVIVED: 'Revived by', DEATH: 'Killed by',
        suicide: 'Killed themselves', eliminated: 'Eliminated', noKillEvent: 'The kill event is missing in the telemetry.',
        headshot: 'headshot', teamKill: 'teammate', bot: 'bot',
        layers: 'Layers', heatmap: 'Heatmap', planePath: 'Plane path', squadRoutes: 'Squad routes', zones: 'Zones', others: 'Other players',
        follow: 'Follow player', hdMap: 'Detailed map', hdHint: '≈ 100\u00a0MB',
        landing: 'Landing', legendKill: 'Kill', legendKnock: 'Knock', legendKnocked: 'Knocked down', legendDeath: 'Death', legendRevive: 'Revive', crate: 'Care package',
        heatOn: 'Show heatmap', scopeMatch: 'This match', scopeStored: 'Stored matches on map', scopeLoaded: 'Loaded matches on map',
        low: 'low', high: 'high', heatLoading: 'Loading {i} of {n}…', loading: 'Loading…', heatEmpty: 'No data for these layers', heatFailed: 'Could not build the heatmap',
        heatPoints: 'Points: {p}', heatMatches: 'Matches: {m}, points: {p}', heatMissing: 'still downloading: {n}',
        heat_landing: 'Landing', heat_kills: 'Kills', heat_knocks: 'Knocks', heat_deaths: 'Deaths', heat_knocked: 'Knocked down', heat_movement: 'Movement',
        play: 'Play replay', pause: 'Pause', wholeMatch: 'Whole match', speed: 'Speed', timeline: 'Match timeline', alive: 'Alive', phase: 'Zone {n}',
        zoomIn: 'Zoom in', zoomOut: 'Zoom out', fitMap: 'Show whole map',
        noReplay: 'No telemetry, so there is no replay for this match.',
        loadingMatch: 'Loading match…', loadingTelemetry: 'Loading match events…', loadingHd: 'Loading detailed map…', mapMissing: 'The map image is unavailable.', matchFailed: 'Could not load the match.',
        rank: 'Place', place: '#{n}', wins: 'Wins', top10: 'Top 10', kd: 'K/D', kdHint: 'Every match without a win counts as one death',
        avgDamage: 'Average damage', avgSurvived: 'Average survival', headshotRate: 'Headshot kills', avgRank: 'Average place', killsPerMatch: 'Kills per match',
        perMatch: 'Match by match', byMap: 'By map', byMode: 'By mode', oldNew: 'Won match. Oldest on the left, select a bar to open the match.', noStats: 'No matches for this mode.', statsFailed: 'Could not load the statistics.',
        meters: '{n}\u00a0m', km: '{n}\u00a0km', win: 'win',
        tagline: 'Replay your matches on the map: routes, fights, zones and statistics.',
        browserNote: 'Requests go from your browser straight to the official PUBG API with your own key. The key stays in this browser.',
        apiKey: 'PUBG API key', remember: 'Remember on this device', keyHint: 'Get a free key at', nickname: 'Player nickname', nickHint: 'Upper and lower case matter.',
        platform: 'Platform', count: 'Number of matches', load: 'Load matches', loadingData: 'Loading matches…', demo: 'Open demo matches', browse: 'Browse stored matches ({n})',
        errNick: 'Enter a player nickname.', errKey: 'Enter your PUBG API key or open the demo matches.', errStorage: 'Browser storage is disabled, so matches cannot be kept.',
        errServer: 'Could not connect to the server. Is app.py still running?', errLoad: 'Could not load the matches.', errDemo: 'Could not load the demo.',
        recent: 'Recent searches',
        lobby: 'Lobby', byPlace: 'By place', byDamage: 'By damage', teams: 'Teams', players: 'Players', bots: 'Bots', duration: 'Match length', squadTotal: 'Squad damage', inLobby: '#{n} of {of}', heals: 'Heals used', boosts: 'Boosts used', weaponsPicked: 'Weapons picked up', streak: 'Kill streak', roadkills: 'Roadkills', vehicles: 'Vehicles destroyed', walk: 'On foot', ride: 'In vehicles', swim: 'Swimming', noLobby: 'The full player list is not available for this match.',
        review: 'Review', killsShort: 'K', noRecent: 'No search yet. Stored matches are in the next tab.', autoOn: 'Automatic updates: {n}', autoOff: 'Automatic updates are off', autoHint: 'New matches of the ticked players are stored every {n} h while the tracker is running.', autoDisabled: 'The schedule is switched off (--update-hours 0).', autoNow: 'Update now', autoRunning: 'Updating…', autoLast: 'updated {time}', autoWaiting: 'waiting for the first update', autoSearch: 'Keep storing new matches of this player', autoSearchHint: 'Every few hours while the tracker is running. You can switch it off below the match list.', trend_better: '{name} is on form', trend_worse: '{name} is in a slump', trend_same: '{name} is holding steady', trendOf: 'All matches: {all}. The small numbers compare the latest {n} with the {n} before them.', trendFew: 'All matches: {all}. With 10 or more, the latest ones are compared with the earlier ones here.', was: 'before {v}', withMates: 'With teammates', records: 'Best matches', seasons: 'Seasons', season: 'Season {n}', normalModes: 'Normal', ranked: 'Ranked', nowSeason: 'current', bestSeason: 'best K/D', winRate: 'Win rate', tier: 'Rank', points: 'Points', bestTier: 'best {v}', seasonsLoading: 'Still loading seasons: {n}. The PUBG API allows few requests a minute.', moreSeasons: 'Show older seasons', retry: 'Try again', noSeasons: 'No season matches.', noRanked: 'No ranked matches in these seasons.', seasonVerdict: '{season}: K/D {kd} against {oldKd}, average damage {damage} against {oldDamage} in the earlier seasons (compared: {n}).', tier_Bronze: 'Bronze', tier_Silver: 'Silver', tier_Gold: 'Gold', tier_Platinum: 'Platinum', tier_Crystal: 'Crystal', tier_Diamond: 'Diamond', tier_Master: 'Master', tier_Survivor: 'Survivor', wholeSquad: 'Whole squad', reviewOf: 'Matches on this map: {n}', landings: 'Landings', deaths: 'Deaths', share: 'Share', avgTime: 'Average time', showPlace: 'Show place {n} on the map', bestLanding: 'Landing {n} works best: average place {rank} (matches: {m}).', worstLanding: 'Landing {n} works worst: average place {rank} (matches: {m}).', topDeath: 'Most deaths are at {n}: {share} of them, {time} into the match on average.', reviewFew: 'Too few matches for conclusions: at least two landing places with 3 matches each are needed.', whenDie: 'When you die', die_early: 'First 5 minutes', die_middle: '5 to 20 minutes', die_late: 'After 20 minutes', landingsHint: 'Landings within 450 m count as one place. The best one has a white ring. Kills and damage are per player.', deathsHint: 'Deaths within 450 m count as one place.',
        became: 'now {v}',
        statsTitle: '{name}',
        findPlayer: 'Find a player',
        placeOf: '#{n} of {of}',
        compare: 'Compare',
        moreInfo: 'Events and details',
        close: 'Close',
        filters: 'Filters and automatic updates',
        killsDamage: 'kills / dmg',
        clockOf: 'of {time}',
        byNumbers: 'By the numbers',
        equalAll: 'The same for everyone',
        ofDamage: 'of damage',
        ofKills: '{n} of kills',
        firstIn: 'top damage in {n} of {of}',
        seasonsBy: 'By season',
        nobody: 'no matches',
        savePicture: 'Save picture',
        saveFailed: 'This map image cannot be saved from the browser. Run the tracker on your computer to save pictures.',
        state_down: 'knocked',
        state_dead: 'dead',
        aliveNow: 'alive',
        zoneCloses: 'Zone {n} closes for {time}',
        zoneWaits: 'Zone {n} closes in {time}',
        zoneNone: 'No zone yet',
        byHour: 'By time of day',
        hours: '{from}:00 to {to}:00',
        commonMatches: 'Together',
        allMatches: 'All matches',
        addPlayer: 'Add a player',
        removePlayer: 'Remove {name}',
        compareCommon: 'Matches together: {n}',
        compareAll: 'Every stored match of each player',
        compareNone: 'These players have no common matches. Switch to all matches.',
        compareOne: 'Add a player to compare with.',
        carry: 'Who carries the squad',
        noSeasonData: 'No season statistics for these players yet.',
        latestCommon: 'Damage in the latest matches',
    };
    const ru = {
        matchStats: 'Стата', map: 'Карта', newSearch: 'Новый поиск', switchLang: 'English',
        demoData: 'Демо', browserMode: 'Без сервера',
        matches: 'Катки', latest: 'Последние', stored: 'Сохранённые', allModes: 'Все режимы',
        prev: 'Назад', next: 'Дальше', pageInfo: '{page} из {pages}', noStored: 'Таких каток нет. Поменяй фильтры.',
        player: 'Игрок', mode: 'Режим',
        squad: 'Сквад', log: 'События', details: 'Игрок', noEvents: 'Ни одной стычки за катку.',
        kills: 'Фраги', knocks: 'Ноки', damage: 'Урон', assists: 'Ассисты', headshots: 'Хедшоты', longest: 'Самый дальний фраг',
        revives: 'Поднято тиммейтов', survived: 'Выживание', distance: 'Пройдено', damageTaken: 'Впитано урона', botKills: 'Фраги на ботах',
        weapons: 'Пушки', weapon: 'Пушка', hits: 'Попаданий', headHits: 'В голову', noWeapons: 'Ни одного попадания за катку.',
        weaponsNoDamage: 'Катка сохранена до того, как трекер начал считать урон, поэтому тут только фраги.',
        KILL: 'Фраг', FINISH: 'Добит', KNOCK: 'Нок', KNOCKED: 'Нок от', REVIVE: 'Поднят', REVIVED: 'Помощь от', DEATH: 'Смерть от',
        suicide: 'Самоубийство', eliminated: 'Вылет', noKillEvent: 'PUBG не записал, как это случилось.',
        headshot: 'хедшот', teamKill: 'тиммейт', bot: 'бот',
        layers: 'Слои', heatmap: 'Тепловая карта', planePath: 'Полёт самолёта', squadRoutes: 'Маршруты сквада', zones: 'Зоны', others: 'Другие игроки',
        follow: 'Камера за игроком', hdMap: 'Чёткая карта', hdHint: '≈ 100\u00a0МБ',
        landing: 'Высадка', legendKill: 'Фраг', legendKnock: 'Нок', legendKnocked: 'Нокнули', legendDeath: 'Смерть', legendRevive: 'Подняли', crate: 'Аирдроп',
        heatOn: 'Включить тепловую карту', scopeMatch: 'Эта катка', scopeStored: 'Все сохранённые катки на карте', scopeLoaded: 'Все загруженные катки на карте',
        low: 'мало', high: 'много', heatLoading: 'Загрузка {i} из {n}…', loading: 'Загрузка…', heatEmpty: 'По этим слоям пусто', heatFailed: 'Тепловая карта не собралась',
        heatPoints: 'Точек: {p}', heatMatches: 'Каток: {m}, точек: {p}', heatMissing: 'ещё загружаются: {n}',
        heat_landing: 'Высадка', heat_kills: 'Фраги', heat_knocks: 'Ноки', heat_deaths: 'Смерти', heat_knocked: 'Нокнули', heat_movement: 'Движение',
        play: 'Запустить реплей', pause: 'Пауза', wholeMatch: 'Вся катка', speed: 'Скорость', timeline: 'Таймлайн катки', alive: 'В живых', phase: 'Зона {n}',
        zoomIn: 'Приблизить', zoomOut: 'Отдалить', fitMap: 'Показать всю карту',
        noReplay: 'PUBG не отдал запись катки, реплея не будет.',
        loadingMatch: 'Грузим катку…', loadingTelemetry: 'Грузим движ…', loadingHd: 'Грузим чёткую карту…', mapMissing: 'Картинка карты не загрузилась.', matchFailed: 'Катка не загрузилась.',
        rank: 'Место', place: '#{n}', wins: 'Топ-1', top10: 'Топ-10', kd: 'K/D', kdHint: 'Каждая катка без топ-1 считается за одну смерть',
        avgDamage: 'Средний урон', avgSurvived: 'Среднее выживание', headshotRate: 'Хедшоты', avgRank: 'Среднее место', killsPerMatch: 'Фрагов за катку',
        perMatch: 'Катка за каткой', byMap: 'По картам', byMode: 'По режимам', oldNew: 'Топ-1. Слева самые старые. Нажми на столбец, и катка откроется.', noStats: 'В этом режиме каток нет.', statsFailed: 'Стата не загрузилась.',
        meters: '{n}\u00a0м', km: '{n}\u00a0км', win: 'победа',
        tagline: 'Реплей твоих каток на карте: кто куда бежал, кого убил и где вас накрыла зона.',
        browserNote: 'Трекер берёт катки прямо у PUBG по твоему ключу. Ключ остаётся в этом браузере.',
        apiKey: 'Ключ PUBG API', remember: 'Запомнить на этом устройстве', keyHint: 'Ключ бесплатный, взять его можно на', nickname: 'Ник', nickHint: 'Большие и маленькие буквы важны.',
        platform: 'Платформа', count: 'Сколько каток', load: 'Загрузить катки', loadingData: 'Грузим катки…', demo: 'Глянуть демо', browse: 'Сохранённые катки ({n})',
        errNick: 'Впиши ник.', errKey: 'Вставь ключ PUBG API или глянь демо.', errStorage: 'Браузер не даёт ничего сохранять, катки негде держать.',
        errServer: 'Нет связи с трекером. app.py ещё запущен?', errLoad: 'Катки не загрузились.', errDemo: 'Демо не загрузилось.',
        recent: 'Недавно искали',
        lobby: 'Лобби', byPlace: 'По местам', byDamage: 'По урону', teams: 'Команды', players: 'Игроки', bots: 'Боты', duration: 'Катка длилась', squadTotal: 'Урон сквада', inLobby: '#{n} из {of}', heals: 'Хилки', boosts: 'Бусты', weaponsPicked: 'Подобрано пушек', streak: 'Фрагов подряд', roadkills: 'Сбито машиной', vehicles: 'Взорвано машин', walk: 'Пешком', ride: 'На колёсах', swim: 'Вплавь', noLobby: 'Списка игроков для этой катки нет.',
        review: 'Разбор', killsShort: 'K', noRecent: 'Поиска ещё не было. Сохранённые катки в соседней вкладке.', autoOn: 'Автообновление: {n}', autoOff: 'Автообновление выключено', autoHint: 'Новые катки отмеченных игроков подтягиваются раз в {n} ч, пока трекер запущен.', autoDisabled: 'Расписание отключено (--update-hours 0).', autoNow: 'Обновить сейчас', autoRunning: 'Обновление…', autoLast: 'обновлено {time}', autoWaiting: 'ждёт первого обновления', autoSearch: 'Дальше подтягивать новые катки сами', autoSearchHint: 'Раз в несколько часов, пока трекер запущен. Выключить можно рядом со списком каток.', trend_better: '{name} в форме', trend_worse: '{name} сейчас не в форме', trend_same: '{name} играет стабильно', trendOf: 'Каток: {all}. Мелким: последние {n} против {n} до них.', trendFew: 'Каток: {all}. Набери 10, и тут будет видно, растёшь ты или нет.', was: 'было {v}', withMates: 'С кем играешь', records: 'Рекорды', seasons: 'Сезоны', season: 'Сезон {n}', normalModes: 'Обычные', ranked: 'Ранкед', nowSeason: 'текущий', bestSeason: 'лучший K/D', winRate: 'Винрейт', tier: 'Ранг', points: 'Очки', bestTier: 'лучший {v}', seasonsLoading: 'Догружаем сезоны: {n}. PUBG отдаёт их медленно.', moreSeasons: 'Показать более старые сезоны', retry: 'Попробовать снова', noSeasons: 'В этих сезонах каток нет.', noRanked: 'В этих сезонах ранкеда не было.', seasonVerdict: '{season}: K/D {kd} против {oldKd}, урон {damage} против {oldDamage} в прошлых сезонах (сезонов в сравнении: {n}).', tier_Bronze: 'Бронза', tier_Silver: 'Серебро', tier_Gold: 'Золото', tier_Platinum: 'Платина', tier_Crystal: 'Кристалл', tier_Diamond: 'Алмаз', tier_Master: 'Мастер', tier_Survivor: 'Survivor', wholeSquad: 'Весь сквад', reviewOf: 'Каток на этой карте: {n}', landings: 'Высадки', deaths: 'Смерти', share: 'Доля', avgTime: 'Среднее время', showPlace: 'Показать место {n} на карте', bestLanding: 'Лучше всего заходит высадка {n}: в среднем {rank} место (каток: {m}).', worstLanding: 'Хуже всего высадка {n}: в среднем {rank} место (каток: {m}).', topDeath: 'Чаще всего вас убивают в точке {n}: {share} смертей, в среднем на {time}.', reviewFew: 'Каток пока мало. Нужны хотя бы два места высадки по 3 катки.', whenDie: 'Когда вас убивают', die_early: 'Первые 5 минут', die_middle: 'С 5 по 20 минуту', die_late: 'После 20 минут', landingsHint: 'Высадки ближе 450 м считаются одним местом. Лучшее обведено белым. Фраги и урон в среднем на игрока.', deathsHint: 'Смерти ближе 450 м считаются одним местом.',
        became: 'стало {v}',
        statsTitle: '{name}',
        findPlayer: 'Найти игрока',
        placeOf: '#{n} из {of}',
        compare: 'Сравнение',
        moreInfo: 'События и подробности',
        close: 'Закрыть',
        filters: 'Фильтры и автообновление',
        killsDamage: 'фраги / урон',
        clockOf: 'из {time}',
        byNumbers: 'По цифрам',
        equalAll: 'Одинаково у всех',
        ofDamage: 'урона',
        ofKills: '{n} фрагов',
        firstIn: 'топ по урону в {n} из {of}',
        seasonsBy: 'По сезонам',
        nobody: 'каток нет',
        savePicture: 'Скачать картинку',
        saveFailed: 'Браузер не даёт сохранить эту карту. На компьютере с запущенным трекером всё сработает.',
        state_down: 'в ноке',
        state_dead: 'вне игры',
        aliveNow: 'в живых',
        zoneCloses: 'Зона {n} сужается, ещё {time}',
        zoneWaits: 'Зона {n} пойдёт через {time}',
        zoneNone: 'Зоны ещё нет',
        byHour: 'Когда лучше идёт игра',
        hours: '{from}:00–{to}:00',
        commonMatches: 'Вместе',
        allMatches: 'Все катки',
        addPlayer: 'Добавить игрока',
        removePlayer: 'Убрать {name}',
        compareCommon: 'Каток вместе: {n}',
        compareAll: 'Все сохранённые катки каждого',
        compareNone: 'Вместе вы ещё не играли. Переключи на все катки.',
        compareOne: 'Добавь кого-нибудь, с кем сравнить.',
        carry: 'Кто тащит сквад',
        noSeasonData: 'По сезонам пока пусто.',
        latestCommon: 'Урон в последних катках',
    };
    // Messages that come from the server or the PUBG API client
    const ruMessages = [
        [/\(401\)/, 'PUBG API не принял ключ (401). Проверь ключ.'],
        [/^Not found \(404\)/, 'Игрок не найден (404). Проверь ник (регистр важен) и платформу.'],
        [/\(429\)/, 'Превышен лимит запросов PUBG API (429). Подожди минуту и попробуй снова.'],
        [/^Player not found/, 'Игрок не найден.'],
        [/^No matches in the last 14 days/, 'За последние 14 дней каток нет.'],
        [/^Could not load any match/, 'Не удалось загрузить ни одной катки.'],
        [/^PUBG_API_KEY is not configured/, 'Ключ PUBG_API_KEY не настроен. Добавь его в файл .env и перезапусти трекер.'],
        [/^Could not load the season/, 'Не удалось загрузить статистику сезонов.'],
        [/^Could not reach/, 'Нет связи с PUBG API. Проверь интернет.'],
        [/^Invalid nickname/, 'Неверный ник: допустимы буквы, цифры, «-», «_» и «.».'],
        [/^Telemetry download failed/, 'Не удалось скачать запись катки.'],
        [/download was blocked/, 'Загрузка заблокирована (сеть или браузер).'],
    ];

    // Causes of damage from the telemetry; weapon names stay as in the game
    const ruCauses = { 'Blue zone': 'Зона', 'Red zone': 'Красная зона', 'Black zone': 'Чёрная зона', 'Bleed out': 'Кровотечение', Drowning: 'Вода', 'Fall damage': 'Падение', Unknown: 'Неизвестно' };

    const dicts = { en, ru };
    const KEY = 'pubgTrackerLang';
    let lang = 'en';
    try {
        const saved = localStorage.getItem(KEY);
        lang = dicts[saved] ? saved : (/^(ru|uk|be|kk)\b/i.test(navigator.language || '') ? 'ru' : 'en');
    } catch (e) { /* Node, or storage is disabled */ }

    const cause = (name) => (lang === 'ru' && Object.prototype.hasOwnProperty.call(ruCauses, name) ? ruCauses[name] : name || '');

    function t(key, vars) {
        const s = dicts[lang][key] !== undefined ? dicts[lang][key] : (en[key] !== undefined ? en[key] : key);
        return s.replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
    }

    function message(text) {
        if (lang !== 'ru') return text;
        const hit = ruMessages.find(([re]) => re.test(text || ''));
        return hit ? hit[1] : text;
    }

    function set(next) {
        lang = dicts[next] ? next : 'en';
        try { localStorage.setItem(KEY, lang); } catch (e) { /* ignore */ }
    }

    // data-i18n-placeholder="key" sets the hint inside a field,
    // data-i18n="key" sets the text, data-i18n-label="key" the tooltip and accessible name
    function apply(rootEl) {
        document.documentElement.lang = lang;
        (rootEl || document).querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
        (rootEl || document).querySelectorAll('[data-i18n-label]').forEach((el) => {
            const s = t(el.dataset.i18nLabel);
            el.title = s; el.setAttribute('aria-label', s);
        });
        (rootEl || document).querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    }

    return { cause, t, message, set, apply, dicts, get lang() { return lang; } };
});
