// Interface texts in English and Russian. The browser language decides, the header switch overrides it.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.I18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const en = {
        matchStats: 'Statistics', map: 'Map', newSearch: 'New search', switchLang: 'Русский',
        demoData: 'Demo data', browserMode: 'Browser mode',
        matches: 'Matches', latest: 'Latest search', stored: 'Stored', allModes: 'All modes',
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
        review: 'Squad review', killsShort: 'K', noRecent: 'No search yet. Stored matches are in the next tab.', autoOn: 'Automatic updates: {n}', autoOff: 'Automatic updates are off', autoHint: 'New matches of the ticked players are stored every {n} h while the tracker is running.', autoDisabled: 'The schedule is switched off (--update-hours 0).', autoNow: 'Update now', autoRunning: 'Updating…', autoLast: 'updated {time}', autoWaiting: 'waiting for the first update', autoSearch: 'Keep storing new matches of this player', autoSearchHint: 'Every few hours while the tracker is running. You can switch it off below the match list.', trend_better: '{name} is playing better', trend_worse: '{name} is playing worse', trend_same: '{name} is playing as before', trendOf: 'All matches: {all}. The small numbers compare the latest {n} with the {n} before them.', trendFew: 'All matches: {all}. With 10 or more, the latest ones are compared with the earlier ones here.', was: 'before {v}', withMates: 'With teammates', records: 'Best matches', seasons: 'Seasons', season: 'Season {n}', normalModes: 'Normal', ranked: 'Ranked', nowSeason: 'current', bestSeason: 'best K/D', winRate: 'Win rate', tier: 'Rank', points: 'Points', bestTier: 'best {v}', seasonsLoading: 'Still loading seasons: {n}. The PUBG API allows few requests a minute.', moreSeasons: 'Show older seasons', retry: 'Try again', noSeasons: 'No season matches.', noRanked: 'No ranked matches in these seasons.', seasonVerdict: '{season}: K/D {kd} against {oldKd}, average damage {damage} against {oldDamage} in the earlier seasons (compared: {n}).', tier_Bronze: 'Bronze', tier_Silver: 'Silver', tier_Gold: 'Gold', tier_Platinum: 'Platinum', tier_Crystal: 'Crystal', tier_Diamond: 'Diamond', tier_Master: 'Master', tier_Survivor: 'Survivor', wholeSquad: 'Whole squad', reviewOf: 'Matches on this map: {n}', landings: 'Landings', deaths: 'Deaths', share: 'Share', avgTime: 'Average time', showPlace: 'Show place {n} on the map', bestLanding: 'Landing {n} works best: average place {rank} (matches: {m}).', worstLanding: 'Landing {n} works worst: average place {rank} (matches: {m}).', topDeath: 'Most deaths are at {n}: {share} of them, {time} into the match on average.', reviewFew: 'Too few matches for conclusions: at least two landing places with 3 matches each are needed.', whenDie: 'When you die', die_early: 'First 5 minutes', die_middle: '5 to 20 minutes', die_late: 'After 20 minutes', landingsHint: 'Landings within 450 m count as one place. The best one has a yellow ring. Kills and damage are per player.', deathsHint: 'Deaths within 450 m count as one place.',
        became: 'now {v}',
        statsTitle: '{name}',
        findPlayer: 'Find a player',
        placeOf: '#{n} of {of}',
    };
    const ru = {
        matchStats: 'Статистика', map: 'Карта', newSearch: 'Новый поиск', switchLang: 'English',
        demoData: 'Демо', browserMode: 'Без сервера',
        matches: 'Матчи', latest: 'Последний поиск', stored: 'Сохранённые', allModes: 'Все режимы',
        prev: 'Назад', next: 'Дальше', pageInfo: '{page} из {pages}', noStored: 'Нет сохранённых матчей с такими фильтрами.',
        player: 'Игрок', mode: 'Режим',
        squad: 'Отряд', log: 'События', details: 'Игрок', noEvents: 'В этом матче не было боёв.',
        kills: 'Убийства', knocks: 'Нокауты', damage: 'Урон', assists: 'Помощь', headshots: 'В голову', longest: 'Дальнее убийство',
        revives: 'Поднял', survived: 'Выживание', distance: 'Пройдено', damageTaken: 'Получено урона', botKills: 'Убито ботов',
        weapons: 'Оружие', weapon: 'Оружие', hits: 'Попадания', headHits: 'В голову', noWeapons: 'В этом матче не было урона из оружия.',
        weaponsNoDamage: 'Матч сохранён до того, как трекер начал учитывать урон, поэтому видны только убийства.',
        KILL: 'Убийство', FINISH: 'Добивание', KNOCK: 'Нокаут', KNOCKED: 'Нокаут от', REVIVE: 'Поднят союзник', REVIVED: 'Помощь от', DEATH: 'Смерть от',
        suicide: 'Самоубийство', eliminated: 'Выбыл', noKillEvent: 'В телеметрии нет события убийства.',
        headshot: 'в голову', teamKill: 'союзник', bot: 'бот',
        layers: 'Слои', heatmap: 'Тепловая карта', planePath: 'Путь самолёта', squadRoutes: 'Маршруты отряда', zones: 'Зоны', others: 'Другие игроки',
        follow: 'Следить за игроком', hdMap: 'Детальная карта', hdHint: '≈ 100\u00a0МБ',
        landing: 'Высадка', legendKill: 'Убийство', legendKnock: 'Нокаут', legendKnocked: 'Сбит с ног', legendDeath: 'Смерть', legendRevive: 'Подъём', crate: 'Аирдроп',
        heatOn: 'Показать тепловую карту', scopeMatch: 'Этот матч', scopeStored: 'Сохранённые матчи карты', scopeLoaded: 'Загруженные матчи карты',
        low: 'мало', high: 'много', heatLoading: 'Загрузка {i} из {n}…', loading: 'Загрузка…', heatEmpty: 'Нет данных для этих слоёв', heatFailed: 'Не удалось построить тепловую карту',
        heatPoints: 'Точек: {p}', heatMatches: 'Матчей: {m}, точек: {p}', heatMissing: 'ещё загружаются: {n}',
        heat_landing: 'Высадка', heat_kills: 'Убийства', heat_knocks: 'Нокауты', heat_deaths: 'Смерти', heat_knocked: 'Сбит с ног', heat_movement: 'Движение',
        play: 'Смотреть повтор', pause: 'Пауза', wholeMatch: 'Весь матч', speed: 'Скорость', timeline: 'Шкала матча', alive: 'В живых', phase: 'Зона {n}',
        zoomIn: 'Приблизить', zoomOut: 'Отдалить', fitMap: 'Показать всю карту',
        noReplay: 'Нет телеметрии, поэтому повтор недоступен.',
        loadingMatch: 'Загрузка матча…', loadingTelemetry: 'Загрузка событий матча…', loadingHd: 'Загрузка детальной карты…', mapMissing: 'Изображение карты недоступно.', matchFailed: 'Не удалось загрузить матч.',
        rank: 'Место', place: '#{n}', wins: 'Победы', top10: 'Топ-10', kd: 'K/D', kdHint: 'Каждый матч без победы считается одной смертью',
        avgDamage: 'Средний урон', avgSurvived: 'Среднее выживание', headshotRate: 'Убийства в голову', avgRank: 'Среднее место', killsPerMatch: 'Убийств за матч',
        perMatch: 'По матчам', byMap: 'По картам', byMode: 'По режимам', oldNew: 'Победа. Слева самые старые, нажмите на столбец, чтобы открыть матч.', noStats: 'Нет матчей в этом режиме.', statsFailed: 'Не удалось загрузить статистику.',
        meters: '{n}\u00a0м', km: '{n}\u00a0км', win: 'победа',
        tagline: 'Пересматривайте свои матчи на карте: маршруты, бои, зоны и статистика.',
        browserNote: 'Запросы идут из браузера прямо в официальный PUBG API с вашим ключом. Ключ остаётся в этом браузере.',
        apiKey: 'Ключ PUBG API', remember: 'Запомнить на этом устройстве', keyHint: 'Бесплатный ключ можно получить на', nickname: 'Ник игрока', nickHint: 'Большие и маленькие буквы различаются.',
        platform: 'Платформа', count: 'Сколько матчей', load: 'Загрузить матчи', loadingData: 'Загрузка матчей…', demo: 'Открыть демо-матчи', browse: 'Сохранённые матчи ({n})',
        errNick: 'Введите ник игрока.', errKey: 'Введите ключ PUBG API или откройте демо-матчи.', errStorage: 'Хранилище браузера отключено, матчи негде сохранить.',
        errServer: 'Нет связи с сервером. app.py ещё запущен?', errLoad: 'Не удалось загрузить матчи.', errDemo: 'Не удалось загрузить демо.',
        recent: 'Недавние запросы',
        lobby: 'Лобби', byPlace: 'По местам', byDamage: 'По урону', teams: 'Команды', players: 'Игроки', bots: 'Боты', duration: 'Длина матча', squadTotal: 'Урон отряда', inLobby: '#{n} из {of}', heals: 'Аптечки', boosts: 'Бустеры', weaponsPicked: 'Поднято оружия', streak: 'Серия убийств', roadkills: 'Сбито машиной', vehicles: 'Уничтожено машин', walk: 'Пешком', ride: 'На транспорте', swim: 'Вплавь', noLobby: 'Для этого матча нет полного списка игроков.',
        review: 'Разбор отряда', killsShort: 'K', noRecent: 'Поиска ещё не было. Сохранённые матчи в соседней вкладке.', autoOn: 'Автообновление: {n}', autoOff: 'Автообновление выключено', autoHint: 'Новые матчи отмеченных игроков сохраняются раз в {n} ч, пока трекер запущен.', autoDisabled: 'Расписание отключено (--update-hours 0).', autoNow: 'Обновить сейчас', autoRunning: 'Обновление…', autoLast: 'обновлено {time}', autoWaiting: 'ждёт первого обновления', autoSearch: 'Дальше сохранять новые матчи этого игрока', autoSearchHint: 'Раз в несколько часов, пока трекер запущен. Выключить можно под списком матчей.', trend_better: '{name}: игра стала лучше', trend_worse: '{name}: игра стала хуже', trend_same: '{name}: игра на прежнем уровне', trendOf: 'Всего матчей: {all}. Мелкие цифры: последние {n} против {n} до них.', trendFew: 'Всего матчей: {all}. С 10 матчей здесь появится сравнение последних с прошлыми.', was: 'было {v}', withMates: 'С кем играете', records: 'Лучшие матчи', seasons: 'Сезоны', season: 'Сезон {n}', normalModes: 'Обычные', ranked: 'Рейтинг', nowSeason: 'текущий', bestSeason: 'лучший K/D', winRate: 'Победы', tier: 'Ранг', points: 'Очки', bestTier: 'лучший {v}', seasonsLoading: 'Ещё загружаются сезоны: {n}. PUBG API разрешает мало запросов в минуту.', moreSeasons: 'Показать более старые сезоны', retry: 'Попробовать снова', noSeasons: 'Нет матчей в сезонах.', noRanked: 'В этих сезонах нет рейтинговых матчей.', seasonVerdict: '{season}: K/D {kd} против {oldKd}, средний урон {damage} против {oldDamage} в прошлых сезонах (для сравнения взято: {n}).', tier_Bronze: 'Бронза', tier_Silver: 'Серебро', tier_Gold: 'Золото', tier_Platinum: 'Платина', tier_Crystal: 'Кристалл', tier_Diamond: 'Алмаз', tier_Master: 'Мастер', tier_Survivor: 'Survivor', wholeSquad: 'Весь отряд', reviewOf: 'Матчей на этой карте: {n}', landings: 'Высадки', deaths: 'Смерти', share: 'Доля', avgTime: 'Среднее время', showPlace: 'Показать место {n} на карте', bestLanding: 'Лучше всего высадка {n}: среднее место {rank} (матчей: {m}).', worstLanding: 'Хуже всего высадка {n}: среднее место {rank} (матчей: {m}).', topDeath: 'Чаще всего умираете в точке {n}: {share} смертей, в среднем через {time} после старта.', reviewFew: 'Для выводов мало матчей: нужны хотя бы два места высадки по 3 матча.', whenDie: 'Когда умираете', die_early: 'Первые 5 минут', die_middle: 'С 5 по 20 минуту', die_late: 'После 20 минут', landingsHint: 'Высадки в пределах 450 м считаются одним местом. Лучшее обведено жёлтым. Убийства и урон в среднем на игрока.', deathsHint: 'Смерти в пределах 450 м считаются одним местом.',
        became: 'стало {v}',
        statsTitle: '{name}',
        findPlayer: 'Найти игрока',
        placeOf: '#{n} из {of}',
    };
    // Messages that come from the server or the PUBG API client
    const ruMessages = [
        [/\(401\)/, 'PUBG API не принял ключ (401). Проверьте ключ.'],
        [/^Not found \(404\)/, 'Игрок не найден (404). Проверьте ник (регистр важен) и платформу.'],
        [/\(429\)/, 'Превышен лимит запросов PUBG API (429). Подождите минуту и попробуйте снова.'],
        [/^Player not found/, 'Игрок не найден.'],
        [/^No matches in the last 14 days/, 'За последние 14 дней матчей нет.'],
        [/^Could not load any match/, 'Не удалось загрузить ни одного матча.'],
        [/^PUBG_API_KEY is not configured/, 'Ключ PUBG_API_KEY не настроен. Добавьте его в файл .env и перезапустите трекер.'],
        [/^Could not load the season/, 'Не удалось загрузить статистику сезонов.'],
        [/^Could not reach/, 'Нет связи с PUBG API. Проверьте интернет.'],
        [/^Invalid nickname/, 'Неверный ник: допустимы буквы, цифры, «-», «_» и «.».'],
        [/^Telemetry download failed/, 'Не удалось скачать события матча.'],
        [/download was blocked/, 'Загрузка заблокирована (сеть или браузер).'],
    ];

    const dicts = { en, ru };
    const KEY = 'pubgTrackerLang';
    let lang = 'en';
    try {
        const saved = localStorage.getItem(KEY);
        lang = dicts[saved] ? saved : (/^(ru|uk|be|kk)\b/i.test(navigator.language || '') ? 'ru' : 'en');
    } catch (e) { /* Node, or storage is disabled */ }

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

    return { t, message, set, apply, dicts, get lang() { return lang; } };
});
