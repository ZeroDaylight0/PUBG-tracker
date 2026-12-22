"""Generate the sample matches used by the live demo (demo/*.json).

The data is synthetic but has the same shape as real PUBG API responses and
telemetry, so the demo runs through exactly the same code as real matches.

    python tools/make_demo.py
"""
import json
import math
import random
import sys
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Everybody outside the squad gets a sparse track, enough for the match replay
OTHERS_STEP = 30
BOT_SHARE = 0.25

OUT = Path(__file__).resolve().parent.parent / "demo"

MATCHES = [
    {
        "map": "Baltic_Main", "units": 816000, "mode": "squad-fpp", "seed": 7,
        "created": datetime(2026, 10, 31, 19, 42, tzinfo=timezone.utc), "rank": 3, "players": 96,
        "plane": ((60000, 120000), (760000, 700000)), "drop": (352000, 455000),  # Pochinki
        "final": (420000, 395000), "duration": 1680,
        "squad": ["DemoPlayer", "Kotik_Pro", "MedicMax", "Sn1per_Wolf"],
        # (t, attacker, victim, weapon, category, kind, dist_m, headshot)
        "fights": [
            (205, "DemoPlayer", "VolkovSV", "WeapHK416_C", "Damage_Gun", "knock", 34, True),
            (214, "Kotik_Pro", "VolkovSV", "WeapBerylM762_C", "Damage_Gun", "finish_for:DemoPlayer", 12, False),
            (240, "Sn1per_Wolf", "ProGamer_UA", "WeapKar98k_C", "Damage_Gun", "knock", 188, True),
            (262, "Sn1per_Wolf", "ProGamer_UA", "WeapKar98k_C", "Damage_Gun", "kill", 190, False),
            (610, "DemoPlayer", "lucky_noob", "ProjGrenade_C", "Damage_Explosion_Grenade", "kill", 22, False),
            (845, "Shadow_x", "MedicMax", "WeapMini14_C", "Damage_Gun", "knock", 96, False),
            (861, "Kotik_Pro", "MedicMax", None, None, "revive", 0, False),
            (870, "DemoPlayer", "Shadow_x", "WeapHK416_C", "Damage_Gun", "knock", 61, False),
            (884, "DemoPlayer", "Shadow_x", "WeapHK416_C", "Damage_Gun", "kill", 58, True),
            (1105, "MedicMax", "Rusher228", "WeapUMP_C", "Damage_Gun", "knock", 18, False),
            (1112, "MedicMax", "Rusher228", "WeapUMP_C", "Damage_Gun", "kill", 9, False),
            (1390, "TTV_Hunter", "Sn1per_Wolf", "WeapMk14_C", "Damage_Gun", "knock", 143, True),
            (1415, "TTV_Hunter", "Sn1per_Wolf", "WeapMk14_C", "Damage_Gun", "death", 140, False),
            (1452, "DemoPlayer", "TTV_Hunter", "WeapHK416_C", "Damage_Gun", "knock", 74, False),
            (1470, "Kotik_Pro", "TTV_Hunter", "WeapBerylM762_C", "Damage_Gun", "kill", 40, False),
            (1588, "Arctic_Fox", "Kotik_Pro", "WeapACE32_C", "Damage_Gun", "knock", 55, False),
            (1601, "Arctic_Fox", "Kotik_Pro", "WeapACE32_C", "Damage_Gun", "death", 50, True),
            (1622, "Arctic_Fox", "MedicMax", "WeapACE32_C", "Damage_Gun", "knock", 47, False),
            (1640, None, "MedicMax", "BattleRoyaleModeController_Def_C", "Damage_Groggy", "death", 0, False),
            (1665, "Arctic_Fox", "DemoPlayer", "WeapACE32_C", "Damage_Gun", "knock", 31, False),
            (1680, "Arctic_Fox", "DemoPlayer", "WeapACE32_C", "Damage_Gun", "death", 28, False),
        ],
    },
    {
        "map": "Desert_Main", "units": 816000, "mode": "squad-fpp", "seed": 11,
        "created": datetime(2026, 10, 30, 17, 5, tzinfo=timezone.utc), "rank": 1, "players": 94,
        "plane": ((780000, 90000), (90000, 760000)), "drop": (420000, 460000),  # Pecado
        "final": (470000, 520000), "duration": 1850,
        "squad": ["DemoPlayer", "Kotik_Pro", "MedicMax", "Sn1per_Wolf"],
        "fights": [
            (180, "DemoPlayer", "Bandito_7", "WeapSaiga12_C", "Damage_Gun", "knock", 6, False),
            (186, "DemoPlayer", "Bandito_7", "WeapSaiga12_C", "Damage_Gun", "kill", 5, False),
            (300, "Sn1per_Wolf", "Cactus_Jack", "WeapMk12_C", "Damage_Gun", "knock", 212, True),
            (322, "Sn1per_Wolf", "Cactus_Jack", "WeapMk12_C", "Damage_Gun", "kill", 215, False),
            (720, "Dune_Rider", "DemoPlayer", "Dacia_A_01_v2_C", "Damage_VehicleHit", "knock", 0, False),
            (735, "MedicMax", "DemoPlayer", None, None, "revive", 0, False),
            (742, "Kotik_Pro", "Dune_Rider", "WeapAK47_C", "Damage_Gun", "knock", 63, True),
            (755, "DemoPlayer", "Dune_Rider", "WeapAK47_C", "Damage_Gun", "finish_for:Kotik_Pro", 21, False),
            (1210, "DemoPlayer", "Mirage_Q", "WeapSCAR-L_C", "Damage_Gun", "knock", 88, True),
            (1224, "DemoPlayer", "Mirage_Q", "WeapSCAR-L_C", "Damage_Gun", "kill", 85, True),
            (1500, "Scorpion_Z", "Sn1per_Wolf", "WeapAWM_C", "Damage_Gun", "death", 410, True),
            (1580, "MedicMax", "Scorpion_Z", "ProjMolotov_C", "Damage_Molotov", "kill", 30, False),
            (1795, "DemoPlayer", "Last_Circle", "WeapSCAR-L_C", "Damage_Gun", "knock", 44, False),
            (1810, "Kotik_Pro", "Last_Circle", "WeapAK47_C", "Damage_Gun", "kill", 39, False),
        ],
    },
    {
        "map": "Tiger_Main", "units": 816000, "mode": "squad-fpp", "seed": 23,
        "created": datetime(2026, 10, 29, 20, 18, tzinfo=timezone.utc), "rank": 14, "players": 98,
        "plane": ((40000, 520000), (780000, 300000)), "drop": (395000, 420000),  # Terminal
        "final": (450000, 350000), "duration": 1010,
        "squad": ["DemoPlayer", "Kotik_Pro", "MedicMax"],
        "fights": [
            (170, "Kotik_Pro", "Han_River", "WeapVector_C", "Damage_Gun", "knock", 14, False),
            (178, "Kotik_Pro", "Han_River", "WeapVector_C", "Damage_Gun", "kill", 8, True),
            (415, "DemoPlayer", "ai:Park_Bot", "WeapHK416_C", "Damage_Gun", "kill", 52, False),
            (640, "Gimbap77", "Kotik_Pro", "WeapK2_C", "Damage_Gun", "knock", 77, False),
            (655, "Gimbap77", "Kotik_Pro", "WeapK2_C", "Damage_Gun", "death", 70, False),
            (930, "Gimbap77", "MedicMax", "WeapK2_C", "Damage_Gun", "knock", 36, True),
            (948, "DemoPlayer", "Gimbap77", "WeapHK416_C", "Damage_Gun", "knock", 41, True),
            (975, "Seoul_Mate", "DemoPlayer", "WeapDragunov_C", "Damage_Gun", "knock", 120, False),
            (992, "Seoul_Mate", "MedicMax", "WeapDragunov_C", "Damage_Gun", "death", 118, False),
            (1010, "Seoul_Mate", "DemoPlayer", "ProjGrenade_C", "Damage_Explosion_Grenade", "death", 25, False),
        ],
    },
    {
        "map": "Baltic_Main", "units": 816000, "mode": "duo-fpp", "seed": 31,
        "created": datetime(2026, 10, 28, 18, 51, tzinfo=timezone.utc), "rank": 2, "players": 91,
        "plane": ((120000, 780000), (700000, 40000)), "drop": (268000, 330000),  # Rozhok side
        "final": (330000, 300000), "duration": 1740,
        "squad": ["DemoPlayer", "Sn1per_Wolf"],
        "fights": [
            (190, "DemoPlayer", "ai:Ivan_K", "WeapUMP_C", "Damage_Gun", "kill", 11, False),
            (236, "DemoPlayer", "Rozhok_King", "WeapUMP_C", "Damage_Gun", "knock", 17, True),
            (249, "DemoPlayer", "Rozhok_King", "WeapUMP_C", "Damage_Gun", "kill", 9, False),
            (702, "Sn1per_Wolf", "Bridge_Camper", "WeapKar98k_C", "Damage_Gun", "kill", 305, True),
            (1040, "DemoPlayer", "UAZ_Racer", "WeapHK416_C", "Damage_Gun", "knock", 92, False),
            (1052, "DemoPlayer", "UAZ_Racer", "WeapHK416_C", "Damage_Gun", "kill", 95, False),
            (1385, "DemoPlayer", "Ghillie_G", "WeapHK416_C", "Damage_Gun", "knock", 133, True),
            (1400, "DemoPlayer", "Ghillie_G", "WeapHK416_C", "Damage_Gun", "kill", 130, True),
            (1690, "Final_Boss", "Sn1per_Wolf", "WeapAWM_C", "Damage_Gun", "death", 164, True),
            (1740, "Final_Boss", "DemoPlayer", "WeapAWM_C", "Damage_Gun", "death", 88, False),
        ],
    },
    {
        "map": "Savage_Main", "units": 408000, "mode": "squad-fpp", "seed": 43,
        "created": datetime(2026, 10, 27, 21, 30, tzinfo=timezone.utc), "rank": 7, "players": 93,
        "plane": ((20000, 300000), (390000, 120000)), "drop": (205000, 185000),  # Bootcamp
        "final": (240000, 230000), "duration": 1190,
        "squad": ["DemoPlayer", "Kotik_Pro", "MedicMax", "Sn1per_Wolf"],
        "fights": [
            (150, "DemoPlayer", "Jungle_J", "WeapQBZ95_C", "Damage_Gun", "knock", 19, False),
            (158, "MedicMax", "Jungle_J", "WeapMP5K_C", "Damage_Gun", "finish_for:DemoPlayer", 13, False),
            (205, "Boot_Boss", "MedicMax", "WeapBizonPP19_C", "Damage_Gun", "knock", 24, False),
            (212, "DemoPlayer", "Boot_Boss", "WeapQBZ95_C", "Damage_Gun", "knock", 28, True),
            (220, "DemoPlayer", "Boot_Boss", "WeapQBZ95_C", "Damage_Gun", "kill", 26, False),
            (231, "Sn1per_Wolf", "MedicMax", None, None, "revive", 0, False),
            (590, "Sn1per_Wolf", "River_Rat", "WeapSKS_C", "Damage_Gun", "kill", 147, False),
            (868, "Kotik_Pro", "ai:Somchai", "WeapAK47_C", "Damage_Gun", "kill", 33, False),
            (1105, "Paradise_P", "Sn1per_Wolf", "WeapMk12_C", "Damage_Gun", "death", 89, True),
            (1132, "Paradise_P", "Kotik_Pro", "WeapMk12_C", "Damage_Gun", "death", 74, False),
            (1160, None, "MedicMax", "BattleRoyaleModeController_Def_C", "Damage_BlueZone", "death", 0, False),
            (1190, "Paradise_P", "DemoPlayer", "WeapMk12_C", "Damage_Gun", "death", 51, False),
        ],
    },
]
NAME_A = ["Dark", "Lucky", "Silent", "Red", "Iron", "Mad", "Fast", "Cold", "Old", "Wild", "Tiny", "Big"]
NAME_B = ["Fox", "Panda", "Hawk", "Duck", "Rider", "Potato", "Medic", "Ghost", "Tiger", "Bear", "Crow", "Pilot"]
GUNS = ["WeapHK416_C", "WeapAK47_C", "WeapBerylM762_C", "WeapSCAR-L_C", "WeapKar98k_C", "WeapMini14_C", "WeapUMP_C", "WeapSaiga12_C"]

# Usual landing places of the demo squad: (map id, map size, [(place, share of matches, luck)]).
# Luck moves the final place, so that the squad review has something to find.
PLACES = [
    ("Baltic_Main", 816000, [((352000, 455000), 5, -9), ((268000, 330000), 3, 9), ((545000, 520000), 3, 1), ((470000, 250000), 1, 4)]),
    ("Desert_Main", 816000, [((420000, 460000), 4, -4), ((610000, 330000), 3, 7), ((250000, 590000), 1, 0)]),
    ("Tiger_Main", 816000, [((395000, 420000), 3, -2), ((560000, 560000), 3, 5)]),
    ("Savage_Main", 408000, [((205000, 185000), 3, -5), ((280000, 250000), 3, 6)]),
]
ENEMY_A = ["Volk", "Sokol", "Rapid", "Nord", "Zefir", "Echo", "Vega", "Orion", "Taiga", "Kedr", "Bars", "Lynx", "Mango", "Pixel", "Turbo", "Quiet"]
ENEMY_B = ["_ua", "Pro", "_x", "TV", "77", "Aim", "_gg", "Zero", "Lab", "Wave"]
LOADOUTS = {
    "DemoPlayer": ["WeapHK416_C", "WeapBerylM762_C", "WeapSCAR-L_C", "WeapACE32_C"],
    "Kotik_Pro": ["WeapBerylM762_C", "WeapAK47_C", "WeapVector_C"],
    "MedicMax": ["WeapUMP_C", "WeapHK416_C", "WeapMP5K_C"],
    "Sn1per_Wolf": ["WeapKar98k_C", "WeapMk12_C", "WeapSKS_C", "WeapMini14_C"],
}
LONG_RANGE = {"WeapKar98k_C": 260, "WeapMk12_C": 190, "WeapSKS_C": 160, "WeapMini14_C": 180}


def random_match(seed, created, form=0.0, where=None):
    """A match config like the hand-written ones above.

    form: 0 is an average day, 1 a very good one. where: (index in PLACES, index of the landing place) or None.
    """
    rnd = random.Random(seed)
    map_id, units, places = rnd.choices(PLACES, weights=(6, 3, 2, 2))[0]
    drop, _, luck = rnd.choices(places, weights=[p[1] for p in places])[0]
    if where:
        map_id, units, places = PLACES[where[0]]
        drop, _, luck = places[where[1]]
    drop = tuple(c + rnd.randint(-12000, 12000) for c in drop)
    squad = ["DemoPlayer", *rnd.sample(["Kotik_Pro", "MedicMax", "Sn1per_Wolf"], rnd.choices((3, 2, 1), weights=(6, 2, 2))[0])]
    mode = "duo-fpp" if len(squad) == 2 else "squad-fpp"
    teams = 45 if mode == "duo-fpp" else 25
    rank = round(min(teams, max(1, rnd.gauss(12 - form * 6 - luck * 0.8, 6))))
    full = rnd.randint(1690, 1880)
    dur = full if rank <= 3 else max(400, int(full * (1 - (rank - 2) / teams) ** 1.15) + rnd.randint(-40, 40))
    angle, half = rnd.uniform(0, math.tau), units * 0.56
    middle = (units / 2 + rnd.uniform(-0.12, 0.12) * units, units / 2 + rnd.uniform(-0.12, 0.12) * units)
    plane = tuple((round(middle[0] + s * math.cos(angle) * half), round(middle[1] + s * math.sin(angle) * half)) for s in (-1, 1))
    final = tuple(round(min(units * 0.72, max(units * 0.28, c + rnd.uniform(-0.17, 0.17) * units))) for c in drop)

    names = rnd.sample([a + b for a in ENEMY_A for b in ENEMY_B], 40)
    guns = {n: rnd.choice(LOADOUTS[n]) for n in squad}
    # Who falls when: everybody unless the match is won, the last one ends it
    death = {}
    if rank > 1:
        order = rnd.sample(squad, len(squad))
        t = dur
        for n in reversed(order):
            death[n] = t
            t -= rnd.randint(12, 60) if rnd.random() < 0.6 else rnd.randint(80, 330)
        death = {n: max(300 + i * 14, d) for i, (n, d) in enumerate(sorted(death.items(), key=lambda x: x[1]))}
        dur = max(death.values())
    fights = []
    t = rnd.randint(165, 215)
    while t < dur - 30:
        alive = [n for n in squad if death.get(n, 10 ** 6) > t + 45]
        if not alive:
            break
        me = "DemoPlayer" if "DemoPlayer" in alive and rnd.random() < 0.45 + form * 0.12 else rnd.choice(alive)
        foe, gun = names.pop(), guns[me] if rnd.random() < 0.9 else "ProjGrenade_C"
        kind = "Damage_Explosion_Grenade" if gun == "ProjGrenade_C" else "Damage_Gun"
        dist = rnd.randint(8, 34) if gun == "ProjGrenade_C" else round(rnd.uniform(0.15, 1.3) * LONG_RANGE.get(gun, 62)) + 4
        roll = rnd.random()
        if roll < 0.16 and len(alive) > 1:  # a teammate goes down and is helped up
            friend = rnd.choice([n for n in alive if n != me])
            fights += [(t, foe, friend, rnd.choice(GUNS), "Damage_Gun", "knock", dist, rnd.random() < 0.3),
                       (t + 14, me, friend, None, None, "revive", 0, False)]
        elif roll < 0.42:
            bot = "ai:" if rnd.random() < 0.6 else ""
            fights.append((t, me, bot + foe, gun, kind, "kill", dist, rnd.random() < 0.2))
        else:
            helper = rnd.choice(alive)
            fights.append((t, me, foe, gun, kind, "knock", dist, rnd.random() < 0.3))
            if helper != me and rnd.random() < 0.5:
                fights.append((t + 9, helper, foe, guns[helper], "Damage_Gun", f"finish_for:{me}", max(4, dist - 9), False))
            else:
                fights.append((t + 9, me, foe, guns[me], "Damage_Gun", "kill", max(4, dist - 6), rnd.random() < 0.3))
        t += int(rnd.expovariate(1 / (260 - form * 60))) + 25
    killer = names.pop()
    for n, at in death.items():
        if rnd.random() < 0.06:
            fights.append((at, None, n, "BattleRoyaleModeController_Def_C", "Damage_BlueZone", "death", 0, False))
            continue
        if rnd.random() < 0.35:
            killer = names.pop()
        gun, dist = rnd.choice(GUNS), rnd.randint(12, 170)
        if n != max(death, key=death.get):
            fights.append((at - 11, killer, n, gun, "Damage_Gun", "knock", dist, rnd.random() < 0.3))
        fights.append((at, killer, n, gun, "Damage_Gun", "death", dist, rnd.random() < 0.3))
    return {"map": map_id, "units": units, "mode": mode, "seed": seed, "created": created, "rank": rank,
            "players": rnd.randint(88, 100), "plane": plane, "drop": drop, "final": final, "duration": dur,
            "squad": squad, "fights": sorted(fights, key=lambda f: f[0])}


# Ordinary days before the hand-written matches: (seed, day, hour, form, where)
for _seed, _day, _hour, _form, _where in (
        (101, 26, 19, 0.5, (0, 0)), (105, 25, 20, 0.3, (0, 1)), (104, 24, 18, 0, (1, 1)), (118, 23, 21, 0, (0, 0)),
        (133, 22, 19, -0.3, (0, 1)), (112, 21, 17, 0, (2, 0)), (127, 20, 20, -0.4, (3, 1))):
    MATCHES.append(random_match(_seed, datetime(2026, 10, _day, _hour, _seed % 60, tzinfo=timezone.utc), _form, _where))

# "ai:Name" in a script is a bot called Name
BOTS = {f[2][3:] for cfg in MATCHES for f in cfg["fights"] if f[2].startswith("ai:")}
for _cfg in MATCHES:
    _cfg["fights"] = [(f[0], f[1], f[2].removeprefix("ai:"), *f[3:]) for f in _cfg["fights"]]


# Seed, skill in the first season, change per season
SEASON_FORMS = {"DemoPlayer": (5, 0.85, 0.09), "Kotik_Pro": (11, 1.0, 0.02), "MedicMax": (12, 0.7, 0.05), "Sn1per_Wolf": (13, 1.3, -0.03)}


def season_stats(seed=5, base=0.85, step=0.09):
    """Official season stats of one demo player, as the local server returns them."""
    rnd, seasons, tiers = random.Random(seed), [], ["Silver", "Gold", "Gold", "Platinum", "Platinum", "Diamond"]
    for i, tier in enumerate(tiers):
        def played(rounds, skill):
            wins, kills = round(rounds * rnd.uniform(0.04, 0.07) * skill), round(rounds * rnd.uniform(1.2, 1.5) * skill)
            return {"roundsPlayed": rounds, "wins": wins, "losses": rounds - wins, "top10s": round(rounds * 0.3 * skill), "kills": kills,
                    "damageDealt": round(rounds * rnd.uniform(185, 215) * skill, 1), "headshotKills": round(kills * rnd.uniform(0.17, 0.27)),
                    "longestKill": round(rnd.uniform(240, 480), 1)}
        skill, short = base + i * step, 0.35 if i == len(tiers) - 1 else 1
        normal = {"squad-fpp": played(round(rnd.randint(140, 260) * short), skill), "duo-fpp": played(round(rnd.randint(30, 70) * short), skill)}
        r = played(round(rnd.randint(45, 110) * short), skill * 0.9)
        points = 1500 + i * 420 + rnd.randint(0, 180)
        best = {"tier": tiers[min(i + (i == 3), 5)], "subTier": "2"}
        ranked = {"squad-fpp": {"roundsPlayed": r["roundsPlayed"], "wins": r["wins"], "kills": r["kills"], "deaths": r["losses"],
                                "damageDealt": r["damageDealt"], "top10Ratio": round(0.33 * skill, 3), "avgRank": round(8.5 / skill, 2),
                                "currentRankPoint": points, "bestRankPoint": points + 90,
                                "currentTier": {"tier": tier, "subTier": str(4 - i % 3)}, "bestTier": best}}
        seasons.append({"number": 33 + i, "current": i == len(tiers) - 1, "stats": {"normal": normal, "ranked": ranked}})
    return {"seasons": seasons[::-1], "total": len(seasons), "pending": 0, "error": None}


def iso(base, t):
    return (base + timedelta(seconds=t)).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def account_id(name):
    return f"ai.{zlib.crc32(name.encode())}" if name in BOTS else f"account.demo.{name.lower()}"


def zone_circles(cfg, rnd):
    """[(announced at, (x, y), radius)]: every white circle lies inside the previous one."""
    units = cfg["units"]
    fx, fy = cfg["final"]
    radii = [units * r for r in (0.29, 0.17, 0.095, 0.052, 0.027, 0.013, 0.006)]
    times = [100, 0.26, 0.43, 0.58, 0.71, 0.82, 0.92]
    center, prev_r, zones = (units / 2, units / 2), units * 0.42, []
    for i, r in enumerate(radii):
        dx, dy = fx - center[0], fy - center[1]
        gap = math.hypot(dx, dy) or 1
        k = min(1, (prev_r - r) * rnd.uniform(0.75, 0.95) / gap)
        center, prev_r = (center[0] + dx * k, center[1] + dy * k), r
        zones.append((times[0] if i == 0 else int(cfg["full"] * times[i] / 10) * 10, center, r))
    return zones


def others(cfg, rnd, zones, taken):
    """Sparse tracks and kills for the rest of the lobby."""
    ax, ay = cfg["plane"][0]
    bx, by = cfg["plane"][1]
    units, dur, full = cfg["units"], cfg["duration"], cfg["full"]
    count = cfg["players"] - len(cfg["squad"]) - len(taken)
    alive_at_end = 3 if cfg["rank"] > 1 else 0
    if dur < full:
        alive_at_end = min(count - 1, (cfg["rank"] - 1) * len(cfg["squad"]))
    names = rnd.sample([f"{a}{sep}{b}{n}" for a in NAME_A for b in NAME_B for sep, n in (("_", ""), ("", "7"))], count)
    # Most players die early, a few make it to the end
    deaths = sorted(170 + (dur - 190) * rnd.random() ** 1.5 for _ in range(count - alive_at_end)) + [None] * alive_at_end
    ev, players = [], []
    for i, (name, death) in enumerate(zip(names, deaths)):
        if rnd.random() < BOT_SHARE:
            BOTS.add(name)
        k = rnd.uniform(0.12, 0.88)
        spread = units * 0.17
        x = min(max(ax + (bx - ax) * k + rnd.uniform(-spread, spread), units * 0.18), units * 0.82)
        y = min(max(ay + (by - ay) * k + rnd.uniform(-spread, spread), units * 0.18), units * 0.82)
        team, land_t = 40 + i // 4, int(40 + k * 80) + 65
        ang, rad = rnd.uniform(0, math.tau), math.sqrt(rnd.random()) * 0.85
        track = {land_t: (x, y)}
        for t in range(land_t + OTHERS_STEP, int(death or dur) + 1, OTHERS_STEP):
            _, c, r = [z for z in zones if z[0] <= t][-1]
            tx, ty = c[0] + math.cos(ang) * r * rad, c[1] + math.sin(ang) * r * rad
            far = math.hypot(tx - x, ty - y)
            step = 0 if t < land_t + 200 else min(far, (1500 if far > units * 0.09 else 420) * OTHERS_STEP)
            x += (tx - x) / (far or 1) * step + rnd.uniform(-1500, 1500)
            y += (ty - y) / (far or 1) * step + rnd.uniform(-1500, 1500)
            track[t] = (x, y)
        players.append({"name": name, "team": team, "death": death, "track": track})

    def small(p, t):
        loc = p["track"][max((tt for tt in p["track"] if tt <= t), default=min(p["track"]))]
        return {"name": p["name"], "teamId": p["team"], "accountId": account_id(p["name"]), "location": {"x": round(loc[0]), "y": round(loc[1]), "z": 1500}}

    for p in players:
        first = min(p["track"])
        for t in p["track"]:
            ev.append({"_T": "LogParachuteLanding" if t == first else "LogPlayerPosition", "_D": iso(cfg["created"], t), "character": small(p, t)})
    for p in players:
        t = p["death"]
        if t is None:
            continue
        rivals = [q for q in players if q["team"] != p["team"] and (q["death"] is None or q["death"] > t) and min(q["track"]) <= t]
        v = small(p, t)
        near = sorted(rivals, key=lambda q: math.dist(*[(c["location"]["x"], c["location"]["y"]) for c in (small(q, t), v)]))[:3]
        blue = not near or rnd.random() < 0.08
        killer = None if blue else small(rnd.choice(near), t)
        info = {"damageReason": "HeadShot" if rnd.random() < 0.25 else "TorsoShot", "distance": 0,
                "damageTypeCategory": "Damage_BlueZone" if blue else "Damage_Gun",
                "damageCauserName": "BattleRoyaleModeController_Def_C" if blue else rnd.choice(GUNS)}
        ev.append({"_T": "LogPlayerKillV2", "_D": iso(cfg["created"], t), "victim": v, "killer": killer, "finisher": killer,
                   "dBNOMaker": None, "killerDamageInfo": info, "finishDamageInfo": info, "isSuicide": False})
    return ev


def damage_events(cfg, rnd, char):
    """Hits that led to every knock and kill of the script."""
    ev = []
    for (t, a, v, w, c, kind, d, hs) in cfg["fights"]:
        if a is None or w is None:
            continue
        knocked = any(f[5] == "knock" and f[2] == v and 0 < t - f[0] < 60 for f in cfg["fights"])
        left, hits = (40 if knocked else 100), []
        while left > 0:
            hit = min(left, 100 if "Explosion" in c or w in ("WeapKar98k_C", "WeapAWM_C") else rnd.uniform(18, 42))
            hits.append(hit)
            left -= hit
        for i, hit in enumerate(hits):
            last = i == len(hits) - 1
            ev.append({"_T": "LogPlayerTakeDamage", "_D": iso(cfg["created"], t - (len(hits) - 1 - i) * 0.4), "attacker": char(a), "victim": char(v),
                       "damage": round(hit, 1), "damageReason": "HeadShot" if last and hs else "TorsoShot",
                       "damageTypeCategory": c, "damageCauserName": w})
            for side in ("attacker", "victim"):
                ev[-1][side] = {k: ev[-1][side][k] for k in ("name", "teamId", "accountId")}
    return ev


def lobby_stats(cfg, rnd, events, squad):
    """Match stats of everybody outside the squad, derived from the telemetry."""
    seen, death, kills = {}, {}, {}
    for e in events:
        t = (datetime.fromisoformat(e["_D"]) - cfg["created"]).total_seconds()
        for side in ("character", "attacker", "victim", "killer", "finisher"):
            c = e.get(side)
            if c and c["name"] and c["name"] not in squad and not c["name"].startswith("Jumper"):
                seen.setdefault(c["name"], c["teamId"])
        if e["_T"] == "LogPlayerKillV2":
            death[e["victim"]["name"]] = int(t)
            killer = (e.get("killer") or {}).get("name")
            if killer:
                kills.setdefault(killer, []).append(e["killerDamageInfo"])
    last = {}
    for n, team in seen.items():
        last[team] = max(last.get(team, 0), death.get(n, 10 ** 6))
    places = [p for p in range(1, len(last) + 2) if p != cfg["rank"]]
    place = dict(zip(sorted(last, key=lambda team: -last[team]), places))
    out = {}
    for n, team in seen.items():
        k = kills.get(n, [])
        out[n] = {"name": n, "teamId": team, "playerId": account_id(n), "kills": len(k), "DBNOs": max(0, len(k) - rnd.randint(0, 1)),
                  "assists": rnd.randint(0, 1), "headshotKills": sum(i["damageReason"] == "HeadShot" for i in k),
                  "damageDealt": len(k) * 95 + rnd.uniform(0, 110), "revives": rnd.randint(0, 1), "longestKill": 0.0,
                  "timeSurvived": death.get(n, cfg["full"]), "winPlace": place[team],
                  "walkDistance": rnd.uniform(200, 3000), "rideDistance": rnd.uniform(0, 3000), "swimDistance": 0.0}
    return out


def character(name, team, loc):
    return {"name": name, "teamId": team, "health": 100, "location": {"x": round(loc[0], 1), "y": round(loc[1], 1), "z": 1500.0},
            "accountId": account_id(name)}


def build(cfg, idx):
    rnd = random.Random(cfg["seed"])
    base, units, dur = cfg["created"], cfg["units"], cfg["duration"]
    squad, fights = cfg["squad"], cfg["fights"]
    ev = [{"_T": "LogMatchStart", "_D": iso(base, 0), "mapName": cfg["map"], "teamSize": 4, "isCustomGame": False}]

    # What the match would have lasted if the squad had not been eliminated earlier
    cfg["full"] = dur if cfg["rank"] <= 3 else 1800
    zones = zone_circles(cfg, rnd)
    crowd = others(cfg, rnd, zones, {n for f in fights for n in (f[1], f[2]) if n and n not in squad})
    ev += crowd
    crowd_deaths = [e["_D"] for e in crowd if e["_T"] == "LogPlayerKillV2"]
    first_blue = ((units / 2, units / 2), units * 0.72)
    for t in range(0, dur + 1, 10):
        i = sum(z[0] <= t for z in zones) - 1
        blue, white = first_blue, None
        if i >= 0:
            start, center, r = zones[i]
            nxt = zones[i + 1][0] if i + 1 < len(zones) else cfg["full"]
            old_c, old_r = zones[i - 1][1:] if i else first_blue
            # The blue circle waits, then closes until the next white circle is announced
            wait = start + (nxt - start) * 0.45
            f = min(1, max(0, (t - wait) / (nxt - wait)))
            blue = (tuple(o + (c - o) * f for o, c in zip(old_c, center)), old_r + (r - old_r) * f)
            white = (center, r)
        dead = sum(d <= iso(base, t) for d in crowd_deaths) + sum(f[0] <= t and f[5] not in ("knock", "revive") for f in fights)
        # safetyZone is the blue circle, poisonGasWarning the white one (see telemetry.js)
        ev.append({"_T": "LogGameStatePeriodic", "_D": iso(base, t), "gameState": {
            "elapsedTime": t, "numAliveTeams": max(1, (cfg["players"] - dead + 2) // 3), "numAlivePlayers": cfg["players"] - dead,
            "safetyZonePosition": {"x": round(blue[0][0]), "y": round(blue[0][1]), "z": 0}, "safetyZoneRadius": round(blue[1]),
            "poisonGasWarningPosition": {"x": round(white[0][0]) if white else 0, "y": round(white[0][1]) if white else 0, "z": 0},
            "poisonGasWarningRadius": round(white[1]) if white else 0,
            "redZonePosition": {"x": 0, "y": 0, "z": 0}, "redZoneRadius": 0}})
    for t in range(330, dur, 260):
        _, c, r = [z for z in zones if z[0] <= t][-1]
        ang, rad = rnd.uniform(0, math.tau), rnd.random() * r * 0.8
        ev.append({"_T": "LogCarePackageLand", "_D": iso(base, t), "itemPackage": {
            "itemPackageId": "Carapackage_RedBox_C", "location": {"x": round(c[0] + math.cos(ang) * rad), "y": round(c[1] + math.sin(ang) * rad), "z": 0}, "items": []}})

    def white_at(t):
        return [z for z in zones if z[0] <= t][-1][1] if t >= zones[0][0] else (units / 2, units / 2)

    # Plane and jumps (squad + some other players along the line)
    (ax, ay), (bx, by) = cfg["plane"]
    dx, dy = cfg["drop"]
    # point on the plane line closest to the drop
    vx, vy = bx - ax, by - ay
    k = ((dx - ax) * vx + (dy - ay) * vy) / (vx * vx + vy * vy)
    for j, kk in enumerate([0.15, 0.3, 0.45, 0.6, 0.75, 0.9]):
        ev.append({"_T": "LogVehicleLeave", "_D": iso(base, 40 + j * 15), "character": character(f"Jumper{j}", 50 + j, (ax + vx * kk, ay + vy * kk)),
                   "vehicle": {"vehicleType": "TransportAircraft", "vehicleId": "DummyTransportAircraft_C"}, "rideDistance": 0, "seatIndex": 0})

    death_t = {}
    for (t, a, v, w, c, kind, d, hs) in fights:
        if kind == "death" and v in squad:
            death_t[v] = t
    if cfg["rank"] != 1:
        for n in squad:
            death_t.setdefault(n, dur)

    positions = {}
    for si, name in enumerate(squad):
        jump_t = 60 + int(k * 60)
        jump = (ax + vx * k + si * 900, ay + vy * k + si * 900)
        land = (dx + rnd.uniform(-2500, 2500) + si * 1800, dy + rnd.uniform(-2500, 2500) - si * 1200)
        ev.append({"_T": "LogVehicleLeave", "_D": iso(base, jump_t), "character": character(name, 1, jump),
                   "vehicle": {"vehicleType": "TransportAircraft", "vehicleId": "DummyTransportAircraft_C"}, "rideDistance": 0, "seatIndex": si})
        land_t = jump_t + 70
        ev.append({"_T": "LogParachuteLanding", "_D": iso(base, land_t), "character": character(name, 1, land), "distance": 0})
        x, y = land
        end = death_t.get(name, dur)
        pos = {}
        heading = rnd.uniform(0, math.tau)
        for t in range(land_t + 10, end + 1, 10):
            tx, ty = white_at(t)
            # loot around the drop for a while, then rotate to the zone (faster when far away)
            to_zone = math.atan2(ty - y, tx - x)
            far = math.hypot(tx - x, ty - y)
            heading = to_zone + rnd.uniform(-0.5, 0.5) if t > land_t + 240 else heading + rnd.uniform(-1.2, 1.2)
            speed = 0 if far < 3000 and t > land_t + 240 else (1600 if far > units * 0.09 and t > land_t + 240 else 450)
            x += math.cos(heading) * speed * 10 + rnd.uniform(-300, 300)
            y += math.sin(heading) * speed * 10 + rnd.uniform(-300, 300)
            pos[t] = (x, y)
            ev.append({"_T": "LogPlayerPosition", "_D": iso(base, t), "character": character(name, 1, (x, y))})
        positions[name] = pos

    def pos_of(name, t):
        pos = positions.get(name)
        if not pos:
            return None
        key = min(pos, key=lambda tt: abs(tt - t))
        return pos[key]

    enemy_pos, enemy_team, attack = {}, {}, 1000
    for (t, a, v, w, c, kind, d, hs) in fights:
        attack += 1
        squad_side = a if a in squad else v
        ref = pos_of(squad_side, t) or cfg["drop"]
        other = v if a in squad else a
        if other and other not in squad and other not in enemy_pos:
            ang = rnd.uniform(0, math.tau)
            enemy_pos[other] = (ref[0] + math.cos(ang) * d * 100, ref[1] + math.sin(ang) * d * 100)
            enemy_team[other] = 10 + len(enemy_team)

        def char(n):
            if n is None:
                return {"name": "", "teamId": 0, "location": {"x": 0, "y": 0, "z": 0}, "accountId": ""}
            if n in squad:
                return character(n, 1, pos_of(n, t) or ref)
            return character(n, enemy_team[n], enemy_pos[n])

        info = {"damageReason": "HeadShot" if hs else "TorsoShot", "damageTypeCategory": c, "damageCauserName": w,
                "additionalInfo": [], "distance": d * 100, "isThroughPenetrableWall": False} if w else None
        if kind == "knock":
            ev.append({"_T": "LogPlayerMakeGroggy", "_D": iso(base, t), "attackId": attack, "attacker": char(a), "victim": char(v),
                       "damageReason": info["damageReason"], "damageTypeCategory": c, "damageCauserName": w,
                       "damageCauserAdditionalInfo": [], "victimWeapon": "", "victimWeaponAdditionalInfo": [],
                       "distance": d * 100, "isAttackerInVehicle": c == "Damage_VehicleHit", "dBNOId": attack})
        elif kind == "revive":
            ev.append({"_T": "LogPlayerRevive", "_D": iso(base, t), "reviver": char(a), "victim": char(v), "dBNOId": attack})
        else:  # kill / death / finish_for:<credited player>
            killer = kind.split(":", 1)[1] if kind.startswith("finish_for:") else a
            # The credited player's damage info is the one from their knock, not the finishing shot
            knock = next((f for f in fights if f[5] == "knock" and f[2] == v and f[0] < t), None)
            credit_info = info
            if killer != a and knock and knock[1] == killer and knock[3]:
                credit_info = {"damageReason": "HeadShot" if knock[7] else "TorsoShot", "damageTypeCategory": knock[4],
                               "damageCauserName": knock[3], "additionalInfo": [], "distance": knock[6] * 100,
                               "isThroughPenetrableWall": False}
            ev.append({"_T": "LogPlayerKillV2", "_D": iso(base, t), "attackId": attack, "dBNOId": attack,
                       "victimGameResult": {"rank": 0}, "victim": char(v), "victimWeapon": "", "victimWeaponAdditionalInfo": [],
                       "dBNOMaker": char(killer) if killer else None, "dBNODamageInfo": credit_info,
                       "finisher": char(a) if a else None, "finishDamageInfo": info,
                       "killer": char(killer) if killer else char(None), "killerDamageInfo": credit_info,
                       "assists_AccountId": [], "teamKillers_AccountId": [], "isSuicide": False})

    ref_of = {}
    for f in fights:
        ref_of[f[2]] = ref_of[f[1]] = f[0]

    def any_char(n):
        return character(n, 1, pos_of(n, ref_of[n]) or cfg["drop"]) if n in squad else character(n, enemy_team[n], enemy_pos[n])

    ev += damage_events(cfg, rnd, any_char)
    ev.sort(key=lambda e: e["_D"])

    # Official-style match summary computed from the same script
    stats = {}
    for n in squad:
        kills = sum(1 for f in fights if f[5] in ("kill",) and f[1] == n) + \
            sum(1 for f in fights if f[5].startswith("finish_for:") and f[5].split(":")[1] == n)
        knocks = sum(1 for f in fights if f[5] == "knock" and f[1] == n)
        hs = sum(1 for f in fights if f[5] == "kill" and f[1] == n and f[7])
        longest = max([f[6] for f in fights if f[5] == "kill" and f[1] == n] + [0])
        revives = sum(1 for f in fights if f[5] == "revive" and f[1] == n)
        pos = positions[n]
        walk = sum(math.dist(pos[a], pos[b]) for a, b in zip(sorted(pos), sorted(pos)[1:])) / 100
        survived = death_t.get(n, dur)
        stats[n] = {"name": n, "playerId": account_id(n), "kills": kills, "DBNOs": knocks,
                    "assists": rnd.randint(0, 2), "headshotKills": hs, "damageDealt": knocks * 100 + kills * 40 + rnd.uniform(20, 160),
                    "revives": revives, "longestKill": float(longest), "timeSurvived": survived, "winPlace": cfg["rank"],
                    "walkDistance": walk * 0.7, "rideDistance": walk * 0.3, "swimDistance": 0.0,
                    "heals": rnd.randint(1, 7), "boosts": rnd.randint(0, 6), "weaponsAcquired": rnd.randint(3, 8),
                    "killStreaks": min(kills, 2), "roadKills": 0, "vehicleDestroys": 0}
    rosters = {1: list(squad)}
    for n, s in lobby_stats(cfg, rnd, ev, set(squad)).items():
        rosters.setdefault(s.pop("teamId"), []).append(n)
        stats[n] = s
    ids = {n: f"p{i}" for i, n in enumerate(stats)}
    match = {
        "data": {"type": "match", "id": f"demo-{idx}", "attributes": {
            "mapName": cfg["map"], "gameMode": cfg["mode"], "duration": dur,
            "createdAt": cfg["created"].strftime("%Y-%m-%dT%H:%M:%SZ")}},
        "included": [{"type": "participant", "id": f"p{i}", "attributes": {"stats": s}} for i, s in enumerate(stats.values())]
        + [{"type": "roster", "id": f"r{team}", "relationships": {"participants": {"data": [{"id": ids[n]} for n in names]}}}
           for team, names in rosters.items()]
        + [{"type": "asset", "id": "a1", "attributes": {"URL": f"demo/telemetry-{idx}.json"}}],
    }
    return match, ev


def main():
    sys.path.insert(0, str(OUT.parent))
    import app  # summarize exactly like real matches

    OUT.mkdir(exist_ok=True)
    summaries = []
    for i, cfg in enumerate(MATCHES, start=1):
        match, events = build(cfg, i)
        (OUT / f"telemetry-{i}.json").write_text(json.dumps(events, separators=(",", ":")), encoding="utf-8")
        summary = app.summarize_match(match, f"account.demo.{cfg['squad'][0].lower()}", cfg["squad"][0])
        summaries.append(summary)
    (OUT / "seasons.json").write_text(json.dumps({account_id(name): season_stats(*form) for name, form in SEASON_FORMS.items()}, separators=(",", ":")), encoding="utf-8")
    (OUT / "matches.json").write_text(json.dumps(summaries, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(summaries)} demo matches to {OUT}")


if __name__ == "__main__":
    main()
