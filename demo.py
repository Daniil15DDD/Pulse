"""Made-up sample data for `python app.py --demo`. Nothing here is a real person's data."""
import math, random
from datetime import date, datetime, timedelta


def fill(store, days=180):
    r = random.Random(7)
    today, now = date.today(), datetime.now().astimezone()
    docs = {k: [] for k in ("sleep daily_sleep daily_readiness daily_activity daily_stress daily_resilience daily_spo2 "
                            "daily_cardiovascular_age vO2_max workout enhanced_tag sleep_time session my_tag my_workout").split()}
    hr, battery = {}, []
    clamp = lambda v, a, b: int(max(a, min(b, round(v))))
    for i in range(days, -1, -1):
        d = today - timedelta(days=i)
        day = d.isoformat()
        mid = datetime(d.year, d.month, d.day).astimezone()
        wave = math.sin(i / 9) * 6 + r.gauss(0, 4)
        q = clamp(79 + wave, 48, 97)
        bed = mid - timedelta(minutes=r.randint(15, 95)) + timedelta(minutes=60 if d.weekday() >= 5 else 0)
        blocks = r.randint(82, 102)
        stages = []
        while len(stages) < blocks:
            cyc = len(stages) / 19
            deep = 6 if cyc < 2.6 else 1
            stages += [2] * r.randint(3, 6) + [1] * r.randint(max(0, deep - 2), deep + 1) + [2] * r.randint(3, 5)
            stages += [3] * min(8, r.randint(1, 3) + int(cyc * 1.3)) + [4] * r.choice([0, 0, 1, 1])
        stages = [4, 4] + stages[:blocks - 3] + [4]
        rhr = 50 - wave / 5
        hrs, hrvs = [], []
        for k, s in enumerate(stages):
            hrs.append(round(rhr + 11 * math.exp(-k / 26) + {1: 0, 2: 1.5, 3: 4, 4: 9}[s] + r.gauss(0, 1), 1))
            hrvs.append(clamp(62 + wave + {1: 8, 2: 0, 3: -8, 4: -14}[s] + r.gauss(0, 7), 15, 140))
        wake = bed + timedelta(minutes=5 * len(stages))
        n = lambda s: stages.count(s) * 300
        move = "".join(r.choice("1111111112" if s != 4 else "2334") for s in stages for _ in range(10))
        docs["sleep"].append(dict(id=f"s{day}", day=day, type="long_sleep", bedtime_start=bed.isoformat(), bedtime_end=wake.isoformat(),
            sleep_phase_5_min="".join(map(str, stages)), movement_30_sec=move, time_in_bed=len(stages) * 300,
            total_sleep_duration=n(1) + n(2) + n(3), deep_sleep_duration=n(1), light_sleep_duration=n(2), rem_sleep_duration=n(3),
            awake_time=n(4), latency=r.randint(3, 20) * 60, efficiency=clamp(100 * (1 - stages.count(4) / len(stages)), 60, 99),
            average_hrv=clamp(sum(hrvs) / len(hrvs), 10, 150), lowest_heart_rate=clamp(min(hrs), 38, 80), restless_periods=r.randint(60, 200),
            average_heart_rate=round(sum(hrs) / len(hrs), 1), average_breath=round(14.2 + r.gauss(0, .4), 2),
            heart_rate=dict(interval=300, items=hrs, timestamp=bed.isoformat()), hrv=dict(interval=300, items=hrvs, timestamp=bed.isoformat())))
        c = lambda *names: {x: clamp(q + r.gauss(0, 11), 20, 100) for x in names}
        docs["daily_sleep"].append(dict(id=f"ds{day}", day=day, score=q, contributors=c("deep_sleep", "efficiency", "latency", "rem_sleep", "restfulness", "timing", "total_sleep")))
        temp = round(r.gauss(0, .16), 2)
        docs["daily_readiness"].append(dict(id=f"dr{day}", day=day, score=clamp(q + r.gauss(1, 4), 40, 98), temperature_deviation=temp, temperature_trend_deviation=round(temp / 2, 2),
            contributors=c("activity_balance", "body_temperature", "hrv_balance", "previous_day_activity", "previous_night", "recovery_index", "resting_heart_rate", "sleep_balance", "sleep_regularity")))
        gym = d.weekday() in (0, 2, 4, 5) and (i or now.hour > 18)
        limit = min(now, mid + timedelta(days=1))
        mets, classes, t = [], "", mid
        while t < limit:
            h = (t - mid).total_seconds() / 3600
            asleep = t < wake or h > 23.6
            train = gym and 17 <= h < 18.1
            m = 0.9 if asleep else 6.4 + r.random() * 2 if train else r.choice([1.1, 1.2, 1.3, 1.4, 1.9, 2.6, 3.4])
            mets += [round(m + r.gauss(0, .05), 1) for _ in range(5)]
            classes += "1" if asleep else "5" if m > 5.5 else "4" if m > 3 else "3" if m > 2 else "2"
            if not asleep:
                base = 74 + 6 * math.sin(h / 3) + (m - 1.2) * 6
                src = "workout" if train else "awake"
                if train:
                    base = 128 + 26 * math.sin((h - 17) * 9)
                for k in range(0, 300, 15 if train else 60 if r.random() < .3 else 300):
                    u = t + timedelta(seconds=k + r.randint(0, 9))
                    if u < now and r.random() > .06:
                        hr[int(u.timestamp())] = (clamp(base + r.gauss(0, 3.5), 44, 190), src)
            t += timedelta(minutes=5)
        for k, v in enumerate(hrs):
            u = bed + timedelta(minutes=5 * k)
            if u < now:
                hr[int(u.timestamp())] = (round(v), "sleep")
        part = (limit - mid).total_seconds() / 86400
        docs["daily_activity"].append(dict(id=f"da{day}", day=day, score=clamp(78 + (8 if gym else -3) + r.gauss(0, 6), 40, 99), class_5_min=classes,
            steps=clamp((8800 + (2500 if gym else 0) + r.gauss(0, 1900)) * part, 300, 30000), active_calories=clamp((430 + (260 if gym else 0) + r.gauss(0, 70)) * part, 20, 2000),
            total_calories=clamp((2350 + (260 if gym else 0)) * part, 60, 5000), target_calories=550, equivalent_walking_distance=clamp((8200 + r.gauss(0, 1500)) * part, 100, 30000),
            high_activity_time=int(3900 * gym), medium_activity_time=clamp(2900 * part, 0, 9000), low_activity_time=clamp(15000 * part, 0, 40000),
            sedentary_time=clamp(27000 * part, 0, 60000), resting_time=28000, non_wear_time=600, inactivity_alerts=r.randint(0, 4),
            met=dict(interval=60, items=mets[240:] + ([0.9] * 240 if i else []), timestamp=(mid + timedelta(hours=4)).isoformat()), contributors=c("meet_daily_targets", "move_every_hour", "recovery_time", "stay_active", "training_frequency", "training_volume")))
        if gym:
            docs["workout"].append(dict(id=f"w{day}", day=day, activity="strength_training" if d.weekday() != 5 else "running", start_datetime=(mid + timedelta(hours=17)).isoformat(),
                end_datetime=(mid + timedelta(hours=18, minutes=5)).isoformat(), intensity="hard" if d.weekday() % 4 == 0 else "moderate", calories=r.randint(300, 520), distance=6200 if d.weekday() == 5 else None, source="confirmed"))
        st = clamp(5400 - wave * 320 + r.gauss(0, 1300), 0, 20000) // 900 * 900
        docs["daily_stress"].append(dict(id=f"st{day}", day=day, stress_high=st, recovery_high=clamp(4200 + wave * 300, 0, 16000) // 900 * 900, day_summary="stressful" if st > 7200 else "restored" if st < 3600 else "normal"))
        docs["daily_resilience"].append(dict(id=f"re{day}", day=day, level=["adequate", "solid", "strong"][clamp(1 + wave / 9, 0, 2)], contributors=dict(sleep_recovery=clamp(q, 0, 100), daytime_recovery=clamp(62 + wave, 0, 100), stress=clamp(70 + wave, 0, 100))))
        docs["daily_spo2"].append(dict(id=f"o{day}", day=day, spo2_percentage=dict(average=round(97.3 + r.gauss(0, .45), 1)), breathing_disturbance_index=r.randint(2, 9)))
        docs["daily_cardiovascular_age"].append(dict(id=f"c{day}", day=day, vascular_age=clamp(21 + math.sin(i / 40) * 1.6, 18, 60), pulse_wave_velocity=round(5.6 + math.sin(i / 40) * .15, 2)))
        if i % 7 == 0:
            docs["vO2_max"].append(dict(id=f"v{day}", day=day, vo2_max=clamp(46 - i / 60 + r.gauss(0, .6), 30, 60)))
        if i % 6 == 0:
            docs["enhanced_tag"].append(dict(id=f"t{day}", start_day=day, start_time=(mid + timedelta(hours=15)).isoformat(), tag_type_code="tag_generic_caffeine", comment=None, custom_name=None))
        if i % 5 == 2:
            docs["my_tag"].append(dict(id=f"pulse-{i:016x}", start_day=day, start_time=(mid + timedelta(hours=20)).isoformat(), tag_type_code="custom", custom_name="Late meal", comment="", source="pulse"))
        if i % 9 == 4:
            docs["my_workout"].append(dict(id=f"pulse-{i + 4096:016x}", day=day, activity="Yoga", label="Yoga", start_datetime=(mid + timedelta(hours=7)).isoformat(), end_datetime=(mid + timedelta(hours=7, minutes=30)).isoformat(), intensity="easy", comment="", source="pulse"))
        docs["sleep_time"].append(dict(id=f"z{day}", day=day, status="optimal_found", recommendation="follow_optimal_bedtime", optimal_bedtime=dict(start_offset=-5400, end_offset=-2700, day_tz=0)))
    set_on = (now.date() - timedelta(days=60)).isoformat()
    docs["my_goal"] = [dict(id="goal-" + "0" * 15 + str(n), day=set_on, by=None, **g) for n, g in enumerate((
        dict(kind="workouts", target=3), dict(kind="lift", lift="bench", name="Barbell bench press", target=80, reps=5, start=65), dict(kind="weight", target=74, start=69.9)))]
    docs["my_body"] = []
    for i in range(170, -1, -3):
        fat, d = 19.4 - (170 - i) / 170 * 2.1 + r.gauss(0, .22), (now.date() - timedelta(days=i)).isoformat()
        docs["my_body"].append(dict(id=d, day=d, weight=round(68 + (180 - i) / 60 + r.gauss(0, .3), 1), bodyfat=round(fat, 1), muscle=round((100 - fat) * .947, 1), water=round((100 - fat) * .722, 1), bone=round((100 - fat) * .053, 1), visfat=6, bmr=1590 + (170 - i) // 5, bmi=round((68 + (180 - i) / 60) / 1.78 ** 2, 1)))
    for k, v in docs.items():
        store.put_docs(k, v)
    with store.open() as db:
        db.executemany("INSERT OR REPLACE INTO hr VALUES(?,?,?)", [(t, *v) for t, v in hr.items()])
        db.execute("INSERT OR REPLACE INTO battery VALUES(?,?,0)", (int(now.timestamp()) - 600, 68))


def gym(days=180):
    """A made-up openGym profile: push, pull and legs on the days the sample data has a workout."""
    r, today, now = random.Random(11), date.today(), datetime.now().astimezone()
    lifts = {"bench": ("Barbell bench press", ["chest"], ["triceps", "front delts"], 60), "ohp": ("Overhead press", ["front delts", "side delts"], ["triceps"], 36),
             "dip": ("Weighted dip", ["chest", "triceps"], ["front delts"], 8), "tri": ("Cable triceps pushdown", ["triceps"], [], 24),
             "row": ("Barbell row", ["lats", "upper back"], ["biceps", "rear delts"], 52), "pull": ("Lat pulldown", ["lats"], ["biceps"], 50), "curl": ("Dumbbell curl", ["biceps"], ["forearms"], 12),
             "squat": ("Back squat", ["quads"], ["glutes", "lower back"], 74), "rdl": ("Romanian deadlift", ["hamstrings"], ["glutes", "lower back"], 66), "calf": ("Standing calf raise", ["calves"], [], 60)}
    routines = [dict(id="push", name="Push day", ex=["bench", "ohp", "dip", "tri"]), dict(id="pull", name="Pull day", ex=["row", "pull", "curl"]), dict(id="legs", name="Leg day", ex=["squat", "rdl", "calf"])]
    on, workouts, weight = {0: 0, 2: 1, 4: 2}, [], []
    for i in range(days, -1, -1):
        d = today - timedelta(days=i)
        mid = datetime(d.year, d.month, d.day).astimezone()
        if i % 4 == 0:
            weight.append(dict(d=d.isoformat(), w=round(68 + (days - i) / 60 + r.gauss(0, .35), 1)))
        if d.weekday() not in on or i == 0 and now.hour <= 18 or r.random() < .06:
            continue
        plan, start = routines[on[d.weekday()]], mid + timedelta(hours=17, minutes=2)
        form, entries = 1 + math.sin(i / 9) * .025 + r.gauss(0, .012), []
        for k in plan["ex"]:
            base = lifts[k][3] * (1 + (days - i) / days * .24) * form
            step = 1 if base < 20 else 2.5
            w = round(base / step) * step
            sets = [dict(w=round(w * .5 / 2.5) * 2.5, r=8, done=True, phase="warmup")] if base > 40 else []
            sets += [dict(w=w, r=max(4, 9 - n + r.choice([-1, 0, 0, 1])), done=True) for n in range(4 if k in ("bench", "row", "squat") else 3)]
            entries.append(dict(id=k, sets=sets))
        workouts.append(dict(id=f"g{i}", d=d.isoformat(), name=plan["name"], routineIds=[plan["id"]], start=start.timestamp() * 1000, end=(start + timedelta(minutes=r.randint(52, 64))).timestamp() * 1000, entries=entries))
    return dict(unit="kg", weekStart=1, muscleTargets={"chest": [12, 18], "calves": [6, 12]}, workouts=workouts, bodyweight=weight, targetW=74, week={"1": ["push"], "3": ["pull"], "5": ["legs"]},
                routines=[dict(p, ex=[dict(id=k, sets=3, reps=8) for k in p["ex"]]) for p in routines],
                customEx=[dict(id=k, n=n, primaries=a, secondaries=b, mv=2) for k, (n, a, b, _) in lifts.items()])
