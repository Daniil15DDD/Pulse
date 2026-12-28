"""openGym in Pulse: reads your training from your own openGym server (https://github.com/DuarteSantos8/openGym).

It uses openGym's API tokens (v1.4.5 or newer) and only ever asks to read. Everything stays in Pulse's data folder.
"""
import ipaddress, json, os, re, threading, time
import urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timedelta

# openGym saves only a number for its built-in exercises. Their names and muscles are in its public code.
NAMES = os.environ.get("OPENGYM_NAMES", "https://raw.githubusercontent.com/DuarteSantos8/openGym/main/frontend/src/lib/exercises-data.js "
                       "https://raw.githubusercontent.com/DuarteSantos8/openGym/v1.4.7/frontend/src/lib/exercises-data.js").split()
EVERY = 10 * 60
GROUPS = {  # openGym's words for muscles, in the groups Pulse shows
    "Chest": "chest, pectorals, upper chest",
    "Back": "back, lats, upper back, latissimus dorsi, rhomboids, traps, trapezius, levator scapulae",
    "Shoulders": "shoulders, delts, deltoids, front delts, side delts, rear delts, rear deltoids, rotator cuff",
    "Biceps": "biceps, brachialis", "Triceps": "triceps",
    "Forearms": "forearm, forearms, wrists, wrist flexors, wrist extensors, grip muscles",
    "Core": "abs, core, abdominals, lower abs, obliques, serratus, serratus anterior",
    "Lower back": "lower back, spine", "Glutes": "glutes, gluteal, abductors",
    "Quads": "quads, quadriceps", "Hamstrings": "hamstrings, hamstring",
    "Calves": "calves, soleus, tibialis, shins"}
GROUP = {w: g for g, l in GROUPS.items() for w in l.split(", ")}
BODY = {"chest": {"Chest": 1}, "back": {"Back": 1}, "shoulders": {"Shoulders": 1}, "upper arms": {"Biceps": .5, "Triceps": .5},
        "lower arms": {"Forearms": 1}, "waist": {"Core": 1}, "lower legs": {"Calves": 1}, "upper legs": {"Quads": .5, "Hamstrings": .5, "Glutes": .5}}
HELPER = .4  # openGym counts a helping muscle as 0.4 of a set, so Pulse does too
FORMULA = {"brzycki": lambda w, r: w * 36 / (37 - r), "lombardi": lambda w, r: w * r ** .1, "oconner": lambda w, r: w * (1 + r / 40),
           "mayhew": lambda w, r: 100 * w / (52.2 + 41.9 * 2.718281828 ** (-.055 * r)),
           "wathan": lambda w, r: 100 * w / (48.8 + 53.8 * 2.718281828 ** (-.075 * r)), "lander": lambda w, r: 100 * w / (101.3 - 2.67123 * r)}


class GymError(Exception):
    pass


class _Stay(urllib.request.HTTPRedirectHandler):
    """Never follow a redirect, because the key would travel along to the new address."""
    def redirect_request(self, *a): return None


def is_private(host):
    if host == "localhost" or "." not in host and ":" not in host or host.endswith((".local", ".lan", ".home", ".internal", ".ts.net", ".home.arpa")):
        return True
    try:
        ip = ipaddress.ip_address(host)
        return ip.is_private or ip in ipaddress.ip_network("100.64.0.0/10")  # the second one is Tailscale
    except ValueError:
        return False


def clean_url(text, own_port=None):
    text = text.strip()
    if not text:
        raise GymError("Enter the address you use to open openGym")
    if "://" not in text:
        host = urllib.parse.urlsplit("//" + text).hostname or ""
        text = ("http://" if is_private(host) and not host.endswith(".ts.net") else "https://") + text
    try:
        u = urllib.parse.urlsplit(text)
        port = u.port
    except ValueError:
        raise GymError("That address does not look right")
    if u.scheme not in ("http", "https") or not u.hostname or u.username:
        raise GymError("That address does not look right. It should look like https://gym.example.com")
    if u.scheme == "http" and not is_private(u.hostname):
        raise GymError("Use the https address. Over http, other people could read your token on the way")
    if u.hostname in ("localhost", "127.0.0.1") and (port or 80) == own_port:
        raise GymError("That is the address of Pulse. Enter the one where you open openGym, for example http://localhost:8080")
    path = re.sub(r"/(api(/.*)?|index\.html)?$", "", u.path)
    return f"{u.scheme}://{u.netloc}{path}"


def ask(url, token, path, timeout=20):
    host = urllib.parse.urlsplit(url).hostname
    parts = [_Stay()] + ([urllib.request.ProxyHandler({})] if is_private(host) else [])
    req = urllib.request.Request(url + "/api/token/" + path, headers={"Authorization": "Bearer " + token, "Accept": "application/json", "User-Agent": "Pulse"})
    try:
        with urllib.request.build_opener(*parts).open(req, timeout=timeout) as r:
            body = r.read(200_000_000)
    except urllib.error.HTTPError as e:
        try:
            ours = isinstance(json.loads(e.read(5000)), dict)
        except ValueError:
            ours = False
        if 300 <= e.code < 400:
            raise GymError(f"That address sends visitors on to {urllib.parse.urljoin(url, e.headers.get('Location') or '')}. Enter that one, or let Pulse past the sign-in page in front of it")
        if e.code == 401 and ours:
            raise GymError("openGym did not accept the token. It may have ended or been removed. Make a new one in openGym")
        if e.code == 404:
            raise GymError("This openGym has no API tokens. Update it to version 1.4.5 or newer, and check that API_TOKENS is not off")
        if e.code == 429:
            raise GymError("openGym asked Pulse to slow down. Trying again in 10 minutes")
        raise GymError(f"The server answered with error {e.code}")
    except (OSError, ValueError) as e:
        why = str(getattr(e, "reason", e))
        raise GymError("The server's https certificate is not trusted by this computer" if "CERTIFICATE" in why else
                       "Could not reach your openGym server. Check that it is on, and that this computer can open the address")
    try:
        d = json.loads(body)
        if not isinstance(d, dict):
            raise ValueError
        return d
    except ValueError:
        raise GymError("That address answered, but not like openGym does. Use the address where you open the app")


def read_names(text):
    """The exercise list out of openGym's file: JSON inside a JavaScript string."""
    def part(name):
        m = re.search(name + r"\s*=\s*JSON\.parse\('((?:[^'\\]|\\.)*)'\)", text, re.S)
        return json.loads(re.sub(r"\\(['\\])", r"\1", m.group(1))) if m else None
    out = {e["id"]: {k: e.get(k) for k in ("n", "bp", "eq", "tg", "mg", "sm")} for e in part("EXDB") or []}
    for old, new in (part("EXALIAS") or {}).items():
        if new in out:
            out.setdefault(old, out[new])
    if not out:
        raise ValueError("no exercises")
    return out


# ---------- from openGym's document to what Pulse shows ----------

num = lambda v: float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) or isinstance(v, str) and re.fullmatch(r"\s*-?\d+(\.\d+)?\s*", v) else 0.0
items = lambda v: [x for x in v if isinstance(x, dict) and isinstance(x.get("id"), (str, int, type(None)))] if isinstance(v, list) else []
table = lambda v: v if isinstance(v, dict) else {}
DAY = re.compile(r"\d{4}-\d\d-\d\d")
trim = lambda v: int(v) if v == int(v) else round(v, 2)


def warmup(s):
    return s.get("phase") == "warmup" if s.get("phase") else s.get("warmup") is True


def limbs(s):
    """The parts of a set that were done: one, or left and right when they were logged apart."""
    sides = table(s.get("sides"))
    if isinstance(sides.get("L"), dict) and isinstance(sides.get("R"), dict):
        return [x for x in (sides["L"], sides["R"]) if x.get("done")]
    return [s] if s.get("done") else []


def lifted(s):
    return sum(num(x.get("w")) * num(x.get("r")) + (sum(num(d.get("w")) * num(d.get("r")) for d in items(x.get("drops"))) if x.get("type") == "dropset" else 0) for x in limbs(s))


def straight_reps(x):
    """Reps in one go. Rest-pause and cluster sets are written down as one total."""
    total, parts = num(x.get("r")), [num(c.get("r")) for c in items(x.get("clusters"))] if x.get("type") == "restpause" else []
    if not parts:
        return total
    if x.get("cluster"):
        return min(total, max(parts)) or total
    return total - sum(parts) if total > sum(parts) else min(total, max(parts)) or total


def one_rep_max(w, r, formula):
    if w <= 0 or r < 1 or r > 12:
        return None
    r = round(r)
    return int((w if r == 1 else FORMULA.get(formula, lambda w, r: w * (1 + r / 30))(w, r)) * 10 + .5) / 10


def muscles(ex):
    """{group: share of a set}"""
    out = {}
    def add(word, share):
        g = GROUP.get(str(word or "").lower().replace("-", " "))
        if g:
            out[g] = max(out.get(g, 0), share)
    if isinstance(ex.get("muscleWeights"), dict):
        for k, v in ex["muscleWeights"].items():
            if 0 < num(v) <= 1:
                add(k, num(v))
    listed = lambda k: ex[k] if isinstance(ex.get(k), list) else [ex[k]] if ex.get(k) else []
    if not out:
        for m in listed("primaries") or listed("muscleGroups") or listed("tg"):
            add(m, 1)
        for m in listed("secondaries") or listed("sm") + listed("mg"):
            add(m, HELPER)
    return out or BODY.get(ex.get("bp"), {})


def set_text(s, unit, cardio):
    x, w = s, num(s.get("w"))
    load = f"{trim(w)} {unit}" if w else ""
    if num(s.get("km")) or num(s.get("min")) or cardio and num(s.get("sec")):
        mins = num(s.get("min")) or num(s.get("sec")) / 60
        return ", ".join(t for t in (f"{trim(num(s.get('km')))} km" if num(s.get("km")) else "", f"{trim(round(mins, 1))} min" if mins else "", f"{trim(num(s.get('speed')))} km/h" if num(s.get("speed")) else "") if t)
    if num(s.get("sec")) and not num(s.get("r")):
        return f"{trim(num(s['sec']))} s" + (f" with {load}" if load else "")
    if num(s.get("m")) and not num(s.get("r")):
        return f"{trim(num(s['m']))} m" + (f" with {load}" if load else "")
    done = limbs(x)
    if len(done) == 2:
        a, b = (f"{trim(num(d.get('w')))} {unit} x {trim(num(d.get('r')))}" if num(d.get("w")) else f"{trim(num(d.get('r')))} reps" for d in done)
        return f"{a} each side" if a == b else f"L {a}, R {b}"
    if done:
        w, r = num(done[0].get("w")), num(done[0].get("r"))
        return f"{trim(w)} {unit} x {trim(r)}" if w else f"{trim(r)} reps"
    return ""


def plan_for(S, day, today):
    """Routine ids planned for a day: a change made for that day first, then the next one in line, then the weekday."""
    known = {r.get("id") for r in items(S.get("routines"))}
    pick = table(S.get("dayPlan")).get(day)
    if pick == "rest":
        return []
    pick = pick if isinstance(pick, str) else None
    q = table(S.get("queue"))
    line = [i for i in dict.fromkeys(x for x in q.get("ids") or [] if isinstance(x, str)) if i in known] if isinstance(q.get("ids"), list) else []
    since = num(q.get("since"))
    starts = q.get("startsOn") if isinstance(q.get("startsOn"), str) else datetime.fromtimestamp(since / 1000).date().isoformat() if since else None
    if not starts:
        line = []
    names = {r.get("id"): r.get("name") for r in items(S.get("routines"))}
    def finished(i, only=None):
        for w in items(S.get("workouts")):
            ids = w.get("routineIds") if isinstance(w.get("routineIds"), list) else [w.get("routineId")]
            d = str(w.get("d") or "")
            if i in ids and (only is None or d == only) and (since > 0 and num(w.get("start")) >= since or not q.get("strict") and starts <= d <= today and names.get(i) in str(w.get("name") or "").split(" + ")):
                return True
        return False
    many = table(S.get("dayPlanIds")).get(day)
    if isinstance(many, list) and len(many) > 1 and many[0] == pick:
        left = [i for i in many if i in known and not (i in line and finished(i))]
        if left:
            return left
    if pick in known and pick not in line:
        return [pick]
    weekday = str((date.fromisoformat(day).weekday() + 1) % 7)
    own = table(S.get("week")).get(weekday) or []
    own = [i for i in (own if isinstance(own, list) else [own]) if isinstance(i, str) and i in known]
    rot = table(S.get("rotation"))
    if rot.get("id") and isinstance(rot.get("sequence"), list) and (q.get("rotationId") == rot["id"] if line else S.get("scheduleMode") == "rotation"):
        own = [i for i in own if i not in rot["sequence"]]
    if not line:
        return own
    if pick in line and day >= today:
        # Picked for this day: it stays unless that routine was already done in the same week.
        d = date.fromisoformat(day)
        first = (d - timedelta(days=(d.weekday() + (S.get("weekStart") == 0)) % 7)).isoformat()
        over = any(pick in (w.get("routineIds") or [w.get("routineId")]) and first <= str(w.get("d") or "") <= min(day, today) for w in items(S.get("workouts"))) if finished(pick) else False
        if over:
            pick = None
    if pick in line and day >= today:
        return [pick] + [i for i in own if i not in line]
    pinned = {v for d, v in table(S.get("dayPlan")).items() if isinstance(v, str) and d >= today and d != day}
    if day == max(today, starts):
        nxt = next((i for i in line if i not in pinned and not finished(i)), None)
        return ([nxt] if nxt else []) + [i for i in own if i not in line]
    return own


def summary(S, names, today=None):
    """Everything the Gym page needs, in one plain shape."""
    today = today or date.today().isoformat()
    unit, formula = "lb" if S.get("unit") == "lb" else "kg", str(S.get("oneRmFormula"))
    known = {**names, **{e["id"]: e for e in items(S.get("customEx")) if e.get("id")}}
    unknown, best, out = set(), {}, []
    def about(e):
        ex = known.get(e.get("id"))
        saved = e.get("exercise") if isinstance(e.get("exercise"), dict) else e
        if ex is None:
            ex = saved if saved.get("n") else {}
            if not ex:
                unknown.add(str(e.get("id")))
        return {**ex, "n": str(ex.get("n") or f"Exercise {e.get('id')}")}
    title = lambda n: n[:1].upper() + n[1:]
    def day_of(w):
        d = str(w.get("d") or "")
        return d if DAY.fullmatch(d) else datetime.fromtimestamp(num(w.get("start")) / 1000).date().isoformat() if num(w.get("start")) else ""
    done = sorted((w for w in items(S.get("workouts")) if day_of(w) and day_of(w) <= today), key=lambda w: (day_of(w), num(w.get("start"))))
    for w in done:
        load, total, sets, exs, prs = {}, 0, 0, [], []
        for e in items(w.get("entries")):
            ex = about(e)
            target = table(e.get("target"))
            helped = bool(target.get("assisted")) or bool(re.search(r"\bassisted\b", ex["n"], re.I)) and ex.get("eq") == "leverage machine"
            one = bool(target.get("side")) and ex.get("bp") not in ("upper legs", "lower legs") or re.search(r"\b(one|single)[- ]?(arm|hand|handed)\b|\bgoblet\b", ex["n"], re.I)
            bells = 2 if target.get("dbLoad") == "each" and not one else 1  # "20 each" is 40 in volume
            rows, amount, count, top = [], 0, 0, None
            for s in items(e.get("sets")):
                got = limbs(s)
                if not got:
                    continue
                warm = warmup(s)
                if not warm or S.get("volumeWarmups") is True:
                    amount += lifted(s) * bells
                text = set_text(s, unit, ex.get("bp") == "cardio")
                if text:
                    rows.append({"t": text, "w": trim(num(s.get("w"))), "r": trim(num(s.get("r"))), **({"warm": True} if warm else {})})
                if warm:
                    continue
                apart = isinstance(s.get("sides"), dict)
                count += len(got) / 2 if apart or s.get("side") in ("L", "R") and num(s.get("sec")) and not num(s.get("r")) else 1
                for x in got if not helped else ():
                    m = one_rep_max(num(x.get("w")), straight_reps(x), formula)
                    if m and (not top or m > top["max"]):
                        top = {"max": m, "w": trim(num(x.get("w"))), "r": trim(straight_reps(x))}
            if not rows:
                continue
            for g, share in muscles(ex).items():
                load[g] = load.get(g, 0) + share * count
            total, sets = total + amount, sets + count
            key = str(e.get("id"))
            if top:
                old = best.get(key)
                if old and top["max"] > old["max"]:
                    prs.append(title(ex["n"]))
                if not old or top["max"] > old["max"]:
                    best[key] = {"id": key, "name": title(ex["n"]), **top, "day": day_of(w)}
            exs.append({"id": key, "name": title(ex["n"]), "sets": rows, "volume": round(amount), "note": str(e.get("note") or "")[:300], **({"top": top} if top else {})})
        a, b = num(w.get("start")), num(w.get("end"))
        out.append({"id": str(w.get("id") or f"{day_of(w)}-{len(out)}"), "day": day_of(w), "name": str(w.get("name") or "Workout")[:80],
                    "start": a / 1000 if a else None, "end": b / 1000 if b > a > 0 and b - a < 12 * 3600e3 else None, "volume": round(total),
                    "sets": trim(sets), "muscles": {k: round(v, 1) for k, v in load.items()}, "prs": prs, "exercises": exs, "note": str(w.get("note") or "")[:500]})
    weight = {}
    for b in items(S.get("bodyweight")):
        if DAY.fullmatch(str(b.get("d") or "")) and num(b.get("w")) > 0:
            weight.setdefault(b["d"], []).append(num(b["w"]))
    routines, week, trained = {r.get("id"): r for r in items(S.get("routines"))}, [], {w["day"] for w in out}
    for i in range(7):
        d = (date.fromisoformat(today) + timedelta(days=i)).isoformat()
        week.append({"day": d, "routines": [{"name": str(routines[r].get("name") or "Workout"), "exercises": len(items(routines[r].get("ex")))} for r in plan_for(S, d, today)]})
    goal = S.get("targetW")
    return {"unit": unit, "workouts": out, "weight": [{"day": d, "w": round(sum(v) / len(v), 1)} for d, v in sorted(weight.items())],
            "goal": num(goal.get("w") if isinstance(goal, dict) else goal) or None, "plan": week, "planned": any(x["routines"] for x in week), "trained": today in trained,
            "best": sorted(best.values(), key=lambda b: b["day"], reverse=True), "monday": S.get("weekStart") != 0, "unknown": sorted(unknown)}


class Gym(threading.Thread):
    def __init__(self, settings, folder, own_port, demo=False):
        super().__init__(daemon=True)
        self.s, self.port, self.demo = settings, own_port, demo
        self.file, self.names_file = folder / ("demo-gym.json" if demo else "gym.json"), folder / "gym-exercises.json"
        self.wake, self.lock, self.error, self.made = threading.Event(), threading.RLock(), "", None
        self.state, self.names, self.asked = self._load(self.file), {} if demo else self._load(self.names_file), 0

    @staticmethod
    def _load(path):
        try:
            d = json.loads(path.read_text("utf-8"))
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    @staticmethod
    def _save(path, d):
        tmp = path.with_suffix(".tmp")
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
            json.dump(d, f)
        os.replace(tmp, path)

    @property
    def on(self):
        return self.demo or bool(self.s.get("gym_token"))

    def status(self):
        return {"on": self.on, "error": self.error, "url": self.s.get("gym_url"), "synced": self.s.get("gym_synced"), "ends": self.s.get("gym_ends"),
                "writes": bool(self.s.get("gym_writes")), "hidden": self.s.get("gym_hidden") or []}

    def connect(self, url, token):
        url, token = clean_url(url, self.port), token.strip()
        if not re.fullmatch(r"ogt_[A-Za-z0-9_-]{20,200}", token):
            raise GymError("The token should start with ogt_. Copy it from openGym again")
        me = ask(url, token, "me")
        if not isinstance(me.get("token"), dict):
            raise GymError("That address answered, but not like openGym does. Use the address where you open the app")
        if table(me["token"].get("scopes")).get("workouts", "off") == "off":
            raise GymError("This token may not see your workouts. Make one with Workouts set to See")
        self._about(me)
        with self.lock:
            self.s.update(gym_url=url, gym_token=token, gym_rev=None, gym_synced=None)
            self.state, self.made = {}, None
        self.sync()

    def _about(self, me):
        t, scopes = me["token"], table(me["token"].get("scopes"))
        self.s.update(gym_ends=num(t.get("exp")) / 1000 or None, gym_writes="apply" in scopes.values(),
                      gym_hidden=[n for k, n in (("plans", "your plan"), ("bodyweight", "your body weight")) if scopes.get(k, "off") == "off"])

    def disconnect(self):
        with self.lock:
            self.s.update(gym_url=None, gym_token=None, gym_rev=None, gym_synced=None, gym_ends=None, gym_writes=None, gym_hidden=None)
            self.state, self.made, self.error = {}, None, ""
            self.file.unlink(missing_ok=True)

    def sync(self):
        url, token = self.s.get("gym_url"), self.s.get("gym_token")
        rev = ask(url, token, "data/rev")
        mark = [rev.get("rev"), rev.get("wid")]
        if mark != self.s.get("gym_rev") or not self.state:
            d = ask(url, token, "data", 60)
            with self.lock:
                if self.s.get("gym_token") != token:
                    return  # disconnected in the meantime
                self.state, self.made = table(d.get("state")), None
                self._save(self.file, self.state)
                self.s.update(gym_rev=[d.get("rev"), d.get("wid")])
        self._about(ask(url, token, "me"))
        self.s.update(gym_synced=time.time())
        self.error = ""
        if summary(self.state, self.names)["unknown"]:
            self.get_names()

    def get_names(self):
        if self.demo or time.time() - self.asked < 6 * 3600:
            return
        self.asked = time.time()
        for url in NAMES:
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Pulse"}), timeout=30) as r:
                    names = read_names(r.read(20_000_000).decode("utf-8"))
            except (OSError, ValueError):
                continue
            with self.lock:
                self.names, self.made = names, None
                self._save(self.names_file, names)
            return
        self.asked = time.time() - 6 * 3600 + EVERY - 5  # no internet: try again at the next check

    def run(self):
        while True:
            if self.s.get("gym_token"):
                try:
                    self.sync()
                except GymError as e:
                    self.error = str(e)
                except Exception as e:  # keep checking whatever happens
                    self.error = f"Reading openGym stopped: {type(e).__name__}"
            self.wake.wait(EVERY)
            self.wake.clear()

    def data(self):
        today = date.today().isoformat()
        with self.lock:
            if not self.made or self.made[0] != today:
                self.made = (today, summary(self.state, self.names, today))
            return self.made[1]

    def as_activities(self, start, end):
        """Workouts in the shape of Oura's, so the rest of Pulse knows you trained."""
        if not self.on:
            return []
        iso = lambda t: datetime.fromtimestamp(t).astimezone().isoformat()
        return [{"id": "gym-" + w["id"], "day": w["day"], "activity": "strength_training", "label": w["name"], "start_datetime": iso(w["start"]), "end_datetime": iso(w["end"]),
                 "intensity": None, "source": "opengym"} for w in self.data()["workouts"] if w["start"] and w["end"] and start <= w["day"] <= end]
