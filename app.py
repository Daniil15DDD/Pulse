"""Pulse: a personal dashboard for your own Oura data.

Run:  python app.py          (real data, http://localhost:8765)
      python app.py --demo   (made-up sample data, no account needed)

Uses only the Python standard library. Python 3.9 or newer.
"""
import argparse, csv, hashlib, http.client, io, json, math, os, random, re, secrets, sqlite3, sys, threading, time, traceback
import urllib.error, urllib.parse, urllib.request, webbrowser
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import ai
import gym
import pulse_mcp
import renpho

PORT = 8765  # must match the redirect URI registered with Oura
OLD_PORT = 8080  # Pulse used this one until December 2026
REDIRECT = f"http://localhost:{PORT}/callback"
AUTH_URL = os.environ.get("OURA_AUTH_URL", "https://cloud.ouraring.com/oauth/authorize")
# Newer apps get tokens from the first address; the second is the older one in Oura's docs.
TOKEN_URLS = os.environ.get("OURA_TOKEN_URLS", "https://moi.ouraring.com/oauth/v2/ext/oauth-token "
                                               "https://api.ouraring.com/oauth/token").split()
API = os.environ.get("OURA_API_URL", "https://api.ouraring.com/v2/usercollection")
SCOPES = "email personal daily heartrate workout session tag spo2 ring_configuration stress heart_health"
WEB = Path(__file__).resolve().parent / "web"

# Daily documents. Heart rate and battery are time series and handled separately.
DOCS = ["sleep", "daily_sleep", "daily_readiness", "daily_activity", "daily_stress",
        "daily_resilience", "daily_spo2", "daily_cardiovascular_age", "vO2_max",
        "workout", "session", "enhanced_tag", "sleep_time", "rest_mode_period"]
SYNC_EVERY = 10 * 60
WINDOWS = os.name == "nt"
RUN_KEY, RUN_NAME = r"Software\Microsoft\Windows\CurrentVersion\Run", "PulseForOura"


def build():
    """A short fingerprint of this version, so a newer copy can take over from an older one."""
    h = hashlib.sha256()
    for f in [Path(__file__).resolve(), Path(gym.__file__).resolve(), Path(ai.__file__).resolve(), Path(renpho.__file__).resolve(), Path(pulse_mcp.__file__).resolve(), *sorted(p for p in WEB.rglob("*") if p.is_file())]:
        h.update(f.name.encode() + f.read_bytes())
    return h.hexdigest()[:12]


def start_command():
    """The hidden way to run this file: pythonw has no window."""
    quiet = Path(sys.executable).with_name("pythonw.exe")
    return f'"{quiet if quiet.exists() else sys.executable}" "{Path(__file__).resolve()}" --startup'


def startup_command():
    """What Windows runs at sign-in for this app, or None."""
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            return winreg.QueryValueEx(key, RUN_NAME)[0]
    except OSError:
        return None


def set_startup(on):
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
        if on:
            winreg.SetValueEx(key, RUN_NAME, 0, winreg.REG_SZ, start_command())
        elif startup_command():
            winreg.DeleteValue(key, RUN_NAME)


def make_mac_app(folder=None):
    """Build Pulse.app on this Mac. It holds its own copy of Pulse, so the downloaded folder is not needed after this.
    An app made here, not downloaded, opens without the unknown developer warning."""
    import plistlib, shlex, shutil, subprocess, tempfile
    me, name = Path(__file__).resolve().parent, "io.github.daniil15ddd.pulse"
    folder = Path(folder) if folder else Path("/Applications") if os.access("/Applications", os.W_OK) else Path.home() / "Applications"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / "Pulse.app"
    if target.exists():
        try:
            ours = plistlib.loads((target / "Contents/Info.plist").read_bytes()).get("CFBundleIdentifier") == name
        except (OSError, ValueError):
            ours = False
        if not ours:
            sys.exit(f"Another app is already called Pulse: {target}\nMove or rename it, then try again.")
    with tempfile.TemporaryDirectory() as t:
        app = Path(t) / "Pulse.app"
        res, run = app / "Contents/Resources", app / "Contents/MacOS/Pulse"
        res.mkdir(parents=True)
        run.parent.mkdir()
        shutil.copytree(WEB, res / "pulse/web")
        for f in ("app.py", "gym.py", "ai.py", "renpho.py", "pulse_mcp.py", "demo.py", "LICENSE"):
            shutil.copy(me / f, res / "pulse" / f)
        (app / "Contents/Info.plist").write_bytes(plistlib.dumps({
            "CFBundleName": "Pulse", "CFBundleDisplayName": "Pulse", "CFBundleIdentifier": name, "CFBundleExecutable": "Pulse",
            "CFBundleIconFile": "Pulse", "CFBundlePackageType": "APPL", "CFBundleShortVersionString": "1.2.0", "CFBundleVersion": "1.2.0",
            "LSMinimumSystemVersion": "11.0", "LSUIElement": True}))
        # The app starts Pulse in the background and ends, so opening it again simply shows the page.
        run.write_text(f"""#!/bin/sh
cd "$(dirname "$0")/../Resources/pulse" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
PY={shlex.quote(sys.executable)}
[ -x "$PY" ] || PY="$(command -v python3)"
mkdir -p "$HOME/Library/Logs"
nohup "$PY" app.py >"$HOME/Library/Logs/Pulse.log" 2>&1 </dev/null &
""")
        run.chmod(0o755)
        try:
            subprocess.run(["sips", "-s", "format", "icns", str(WEB / "icon-512.png"), "--out", str(res / "Pulse.icns")], check=True, capture_output=True)
        except (OSError, subprocess.CalledProcessError):
            print("The icon could not be made, so the app has a plain one.")
        if target.exists():
            shutil.rmtree(target)
        shutil.move(str(app), str(target))
    return target


def data_dir():
    """Kept outside the project folder so secrets never get published with the code."""
    if os.environ.get("PULSE_DATA"):
        d = Path(os.environ["PULSE_DATA"])
    elif os.name == "nt":
        d = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "PulseForOura"
    elif sys.platform == "darwin":
        d = Path.home() / "Library/Application Support/PulseForOura"
    else:
        d = Path.home() / ".local/share/pulse-for-oura"
    d.mkdir(parents=True, exist_ok=True)
    return d


class Settings:
    """Client ID, secret and tokens, saved as one private JSON file."""
    def __init__(self, path):
        self.path, self.lock = path, threading.RLock()
        try:
            self.data = json.loads(path.read_text("utf-8"))
        except (OSError, ValueError):
            self.data = {}

    def get(self, key, default=None):
        with self.lock:
            return self.data.get(key, default)

    def update(self, **values):
        with self.lock:
            self.data.update(values)
            tmp = self.path.with_suffix(".tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(self.data, f)
            os.replace(tmp, self.path)


class Store:
    _need = (0, None)

    def __init__(self, path):
        self.path = str(path)
        with self.open() as db:
            db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS docs(type TEXT, id TEXT, day TEXT, body TEXT, PRIMARY KEY(type,id));
            CREATE INDEX IF NOT EXISTS docs_day ON docs(type, day);
            CREATE TABLE IF NOT EXISTS hr(ts INTEGER PRIMARY KEY, bpm INTEGER, src TEXT) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS battery(ts INTEGER PRIMARY KEY, level INTEGER, charging INTEGER) WITHOUT ROWID;
            """)

    def open(self):
        db = sqlite3.connect(self.path, timeout=30)
        db.row_factory = sqlite3.Row
        return _Closing(db)

    def put_docs(self, kind, items, replace_from=None):
        rows = [(kind, str(d.get("id")), d.get("day") or d.get("start_day"), json.dumps(d)) for d in items]
        with self.open() as db:
            if replace_from and rows:
                # Oura can replace a night after you edit it: drop entries it no longer returns.
                keep = {r[1] for r in rows}
                old = db.execute("SELECT id FROM docs WHERE type=? AND day>?", (kind, replace_from)).fetchall()
                db.executemany("DELETE FROM docs WHERE type=? AND id=?",
                               [(kind, r["id"]) for r in old if r["id"] not in keep])
            db.executemany("INSERT OR REPLACE INTO docs VALUES(?,?,?,?)", rows)

    def put_hr(self, items):
        rows = []
        for r in items:
            if r.get("bpm") is not None:
                rows.append((stamp(r), int(r["bpm"]), r.get("source") or ""))
        with self.open() as db:
            db.executemany("INSERT OR REPLACE INTO hr VALUES(?,?,?)", rows)

    def put_battery(self, items):
        rows = [(stamp(r), r["level"], int(bool(r.get("charging")))) for r in items if r.get("level") is not None]
        with self.open() as db:
            db.executemany("INSERT OR REPLACE INTO battery VALUES(?,?,?)", rows)

    def docs(self, kind, start, end):
        with self.open() as db:
            q = "SELECT body FROM docs WHERE type=? AND day>=? AND day<=? ORDER BY day"
            return [json.loads(r["body"]) for r in db.execute(q, (kind, start, end))]

    def sleep_need(self):
        """An estimate of Oura's Sleep Need, in hours, the way Oura describes it: your typical sleep over 90 days, without unusual nights."""
        at, need = self._need
        if time.time() - at > 600:
            total, end = {}, date.today()
            for n in self.docs("sleep", (end - timedelta(days=90)).isoformat(), (end - timedelta(days=1)).isoformat()):
                if n.get("type") not in ("deleted", "rest") and n.get("total_sleep_duration"):
                    total[n["day"]] = total.get(n["day"], 0) + n["total_sleep_duration"]
            v = sorted(total.values())
            mid = lambda l: (l[(len(l) - 1) // 2] + l[len(l) // 2]) / 2
            if len(v) >= 14:
                m = mid(v)
                off = max(1200, 1.4826 * mid(sorted(abs(x - m) for x in v)))
                kept = [x for x in v if abs(x - m) <= 2 * off]
                need = max(5, min(11, round(sum(kept) / len(kept) / 300) / 12))
            else:
                need = None
            self._need = (time.time(), need)
        return need

    def put_own(self, d):
        """An activity or tag added in Pulse. Kept apart from Oura's, so an update never touches it."""
        with self.open() as db:
            db.execute("DELETE FROM docs WHERE id=? AND type IN ('my_workout','my_tag')", (d["id"],))
        self.put_docs("my_workout" if "activity" in d else "my_tag", [d])

    def drop_own(self, key):
        with self.open() as db:
            return db.execute("DELETE FROM docs WHERE id=? AND type IN ('my_workout','my_tag','my_goal')", (key,)).rowcount

    def weights(self, listed, unit):
        """Body weight from openGym, with the days that only your Renpho scale or Oura knows about filled in."""
        out = {}
        for kind, key in (("my_weight", "kg"), ("my_body", "weight")):
            out.update({d["day"]: {"day": d["day"], "w": round(d[key] * (2.20462 if unit == "lb" else 1), 1)} for d in self.docs(kind, "2000-01-01", "2100-01-01") if d.get(key)})
        out.update({x["day"]: x for x in listed})
        return [out[d] for d in sorted(out)]

    def wipe(self, kind):
        with self.open() as db:
            db.execute("DELETE FROM docs WHERE type=?", (kind,))

    def hr(self, start, end):
        """Every reading for short ranges, averaged buckets for long ones."""
        with self.open() as db:
            if end - start <= 3 * 86400:
                rows = db.execute("SELECT ts,bpm,src FROM hr WHERE ts>=? AND ts<=? ORDER BY ts", (start, end))
                return {"bucket": 0, "rows": [list(r) for r in rows]}
            size = max(300, int((end - start) / 1500 // 300 * 300))
            rows = db.execute("""SELECT ts/?*?+?, ROUND(AVG(bpm),1), MIN(bpm), MAX(bpm), COUNT(*) FROM hr
                                 WHERE ts>=? AND ts<=? GROUP BY ts/? ORDER BY 1""",
                              (size, size, size // 2, start, end, size))
            return {"bucket": size, "rows": [list(r) for r in rows]}

    def span(self):
        with self.open() as db:
            h = db.execute("SELECT MIN(ts) a, MAX(ts) b, COUNT(*) n FROM hr").fetchone()
            d = db.execute("SELECT MIN(day) a, MAX(day) b FROM docs WHERE type LIKE 'daily%'").fetchone()
            b = db.execute("SELECT * FROM battery ORDER BY ts DESC LIMIT 1").fetchone()
        return {"hr_first": h["a"], "hr_last": h["b"], "hr_count": h["n"], "first_day": d["a"],
                "last_day": d["b"], "battery": dict(b) if b else None}


class _Closing:
    """Commit or roll back, then always close (sqlite3's own context manager does not close)."""
    def __init__(self, db): self.db = db
    def __enter__(self): return self.db
    def __exit__(self, kind, *_):
        try:
            self.db.rollback() if kind else self.db.commit()
        finally:
            self.db.close()


def stamp(row):
    if row.get("timestamp_unix"):
        return int(row["timestamp_unix"]) // 1000
    return int(datetime.fromisoformat(row["timestamp"].replace("Z", "+00:00")).timestamp())


class OuraError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


class Oura:
    def __init__(self, settings):
        self.s, self.lock = settings, threading.Lock()

    @staticmethod
    def _send(req):
        req.add_header("User-Agent", "PulseForOura/1.0")
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            text = e.read(2000).decode("utf-8", "replace")
            err = OuraError(e.code, text)
            err.retry = e.headers.get("Retry-After")
            raise err from None
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            raise OuraError(0, f"Could not reach Oura: {getattr(e, 'reason', e)}") from None

    def _token(self, **form):
        form.update(client_id=self.s.get("client_id"), client_secret=self.s.get("client_secret"))
        urls = sorted(TOKEN_URLS, key=lambda u: u != self.s.get("token_url"))
        for i, url in enumerate(urls):
            try:
                t = self._send(urllib.request.Request(url, urllib.parse.urlencode(form).encode()))
                break
            except OuraError as e:
                if e.code not in (400, 401) or i == len(urls) - 1:
                    raise
        self.s.update(token_url=url)
        # Refresh tokens work once, so the new one is saved before anything else happens.
        self.s.update(access_token=t["access_token"],
                      refresh_token=t.get("refresh_token") or self.s.get("refresh_token"),
                      expires=time.time() + float(t.get("expires_in") or 3600))

    def exchange(self, code):
        self._token(grant_type="authorization_code", code=code, redirect_uri=REDIRECT)

    def access(self, stale=None):
        with self.lock:
            token = self.s.get("access_token")
            if not token:
                raise OuraError(401, "Not connected")
            if token == stale or self.s.get("expires", 0) < time.time() + 300:
                if not self.s.get("refresh_token"):
                    raise OuraError(401, "Sign in again")
                self._token(grant_type="refresh_token", refresh_token=self.s.get("refresh_token"))
            return self.s.get("access_token")

    def get(self, path, **params):
        token, retried, waits = self.access(), False, 0
        while True:
            url = f"{API}/{path}" + ("?" + urllib.parse.urlencode(params) if params else "")
            try:
                return self._send(urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"}))
            except OuraError as e:
                if e.code == 401 and not retried:
                    # A missing permission can also answer 401, so only refresh when the token is really dead.
                    if path == "personal_info" or not self.alive(token):
                        token, retried = self.access(stale=token), True
                        continue
                if (e.code == 429 or e.code >= 500 or e.code == 0) and waits < 4:
                    waits += 1
                    try:
                        pause = float(getattr(e, "retry", None) or 2 ** waits)
                    except ValueError:
                        pause = 2 ** waits
                    time.sleep(min(pause, 300))
                    continue
                raise

    def alive(self, token):
        try:
            self._send(urllib.request.Request(f"{API}/personal_info", headers={"Authorization": f"Bearer {token}"}))
            return True
        except OuraError as e:
            return e.code != 401

    def all(self, path, **params):
        out = []
        while True:
            page = self.get(path, **params)
            out += page.get("data") or []
            if not page.get("next_token") or page["next_token"] == params.get("next_token"):
                return out
            params["next_token"] = page["next_token"]


class Syncer(threading.Thread):
    def __init__(self, oura, store, settings):
        super().__init__(daemon=True)
        self.o, self.db, self.s = oura, store, settings
        self.wake, self.busy, self.note, self.error = threading.Event(), False, "", ""
        self.missing = {}

    def run(self):
        while True:
            offline = False
            if self.s.get("access_token"):
                self.busy, self.error = True, ""
                try:
                    self.sync()
                except OuraError as e:
                    offline = e.code == 0  # for example, Wi-Fi not ready yet just after sign-in
                    self.error = ("Oura needs you to connect again." if e.code in (400, 401)
                                  else str(e) if e.code == 0
                                  else f"Oura answered with error {e.code}. Trying again in 10 minutes.")
                except Exception as e:  # keep the sync loop alive whatever happens
                    self.error = f"Sync stopped: {type(e).__name__}: {e}"
                self.busy, self.note = False, ""
            self.wake.wait(60 if offline else SYNC_EVERY)
            self.wake.clear()

    def pull(self, start, end, replace):
        for kind in DOCS:
            try:
                items = self.o.all(kind, start_date=start.isoformat(), end_date=end.isoformat())
            except OuraError as e:
                if e.code in (400, 401, 403, 404, 422) and self.s.get("access_token"):
                    if e.code == 401 and not self.o.alive(self.o.access()):
                        raise
                    self.missing[kind] = e.code  # permission not given, or not available for this ring
                    continue
                raise
            self.missing.pop(kind, None)
            self.db.put_docs(kind, items, start.isoformat() if replace else None)
            yield len(items)

    def pull_series(self, start, end):
        window = dict(start_datetime=f"{start}T00:00:00+00:00", end_datetime=f"{end}T00:00:00+00:00")
        n = 0
        for path, put in (("heartrate", self.db.put_hr), ("ring_battery_level", self.db.put_battery)):
            try:
                items = self.o.all(path, **window)
                put(items)
                n += len(items)
                self.missing.pop(path, None)
            except OuraError as e:
                if e.code not in (400, 401, 403, 404, 422):
                    raise
                self.missing[path] = e.code
        return n

    def sync(self):
        today = date.today()
        self.note = "Getting your latest days"
        last = self.s.get("last_sync")
        away = (today - date.fromtimestamp(last)).days if last else 0
        back = min(max(4, away + 3), 29)
        sum(self.pull(today - timedelta(days=back), today + timedelta(days=2), True))
        self.pull_series(today - timedelta(days=back), today + timedelta(days=1))
        for path, key in (("personal_info", "person"), ("ring_configuration", "rings")):
            try:
                self.s.update(**{key: self.o.get(path)})
            except OuraError as e:
                if e.code not in (401, 403, 404):
                    raise
        # Oura only gives your current weight, so note it down each time it changes. A scale reaches Oura through Apple Health or Health Connect.
        kg, seen = (self.s.get("person") or {}).get("weight"), self.s.get("weight_seen")
        if isinstance(kg, (int, float)) and 20 < kg < 400 and kg != seen:
            if seen is not None:  # the very first one may be years old
                self.db.put_docs("my_weight", [{"id": today.isoformat(), "day": today.isoformat(), "kg": kg}])
            self.s.update(weight_seen=kg)
        self.s.update(last_sync=time.time())
        self.backfill(today)

    def backfill(self, today):
        """Walk back month by month until two empty months in a row. Resumes after a restart."""
        if self.s.get("history_done"):
            return
        end = date.fromisoformat(self.s.get("history_to") or (today + timedelta(days=1)).isoformat())
        empty = self.s.get("history_empty", 0)
        while empty < 2 and end > date(2015, 1, 1):
            start = end - timedelta(days=29)
            self.note = f"Getting your history: {start:%B %Y}"
            n = sum(self.pull(start, end + timedelta(days=1), False)) + self.pull_series(start, end + timedelta(days=1))
            empty = 0 if n else empty + 1
            end = start
            self.s.update(history_to=end.isoformat(), history_empty=empty)
        self.s.update(history_done=True)


def main_night(nights):
    nights = [n for n in nights if n.get("type") not in ("deleted", "rest")]
    long = [n for n in nights if n.get("type") == "long_sleep"]
    return max(long or nights, key=lambda n: n.get("total_sleep_duration") or 0, default=None)


def daily(store, start, end):
    """One flat row per day, for trends and the CSV export."""
    days = {}
    def row(d): return days.setdefault(d["day"], {"day": d["day"]})
    def copy(kind, **fields):
        for d in store.docs(kind, start, end):
            r = row(d)
            for name, key in fields.items():
                if d.get(key) is not None:
                    r[name] = d[key]
    nights = {}
    for n in store.docs("sleep", start, end):
        nights.setdefault(n["day"], []).append(n)
    for day, group in nights.items():
        n = main_night(group)
        if n:
            r = row(n)
            for name, key in dict(total_sleep="total_sleep_duration", deep="deep_sleep_duration", rem="rem_sleep_duration",
                                  light="light_sleep_duration", awake="awake_time", efficiency="efficiency", latency="latency",
                                  hrv="average_hrv", rhr="lowest_heart_rate", sleep_hr="average_heart_rate",
                                  breath="average_breath").items():
                if n.get(key) is not None:
                    r[name] = n[key]
    copy("daily_sleep", sleep_score="score")
    copy("daily_readiness", readiness_score="score", temp="temperature_deviation")
    copy("daily_activity", activity_score="score", steps="steps", active_cal="active_calories", total_cal="total_calories",
         sedentary="sedentary_time", walking="equivalent_walking_distance")
    copy("daily_stress", stress="stress_high", recovery="recovery_high")
    copy("daily_cardiovascular_age", heart_age="vascular_age", pwv="pulse_wave_velocity")
    copy("vO2_max", vo2="vo2_max")
    for d in store.docs("daily_spo2", start, end):
        if (d.get("spo2_percentage") or {}).get("average"):
            row(d)["spo2"] = d["spo2_percentage"]["average"]
        if d.get("breathing_disturbance_index") is not None:
            row(d)["breathing"] = d["breathing_disturbance_index"]
    return [days[k] for k in sorted(days)]


OWN = {"workout": "my_workout", "enhanced_tag": "my_tag"}


def merged(store, kind, start, end, extra=()):
    """Oura's items plus the ones added in Pulse or logged in openGym, in the same shape."""
    out = store.docs(kind, start, end)
    if kind in OWN:
        out += store.docs(OWN[kind], start, end)
        at = lambda d, k: stamp({"timestamp": d[k]}) if d.get(k) else 0
        for g in extra if kind == "workout" else ():
            # The same session is often noticed by the ring as well: keep one, with the name from openGym.
            a, b = at(g, "start_datetime"), at(g, "end_datetime")
            twin = next((d for d in out if d.get("source") not in ("pulse", "opengym") and min(b, at(d, "end_datetime")) - max(a, at(d, "start_datetime")) > (b - a) * .4), None)
            if twin:
                twin["label"] = twin.get("label") or g["label"]
            else:
                out.append(g)
        out.sort(key=lambda d: stamp({"timestamp": d.get("start_datetime") or d["start_time"]})
                 if d.get("start_datetime") or d.get("start_time") else 0)
    return out


class Refused(ValueError):
    """Something typed in a form is wrong. The text is shown to you."""


def own_item(d):
    """Check something typed in Pulse and turn it into the shape Oura uses."""
    def text(key, most):
        return " ".join(str(d.get(key) or "").split())[:most]
    key = str(d.get("id") or "")
    if not re.fullmatch(r"pulse-[0-9a-f]{16}", key):
        key = "pulse-" + secrets.token_hex(8)
    day, start, name = date.fromisoformat(str(d["day"])).isoformat(), int(d["start"]), text("name", 40)
    if not name:
        raise Refused("Give it a name")
    if not 946684800 < start < time.time() + 600:
        raise Refused("That time is in the future or too long ago")
    when = lambda t: datetime.fromtimestamp(t).astimezone().isoformat()
    if d.get("kind") == "workout":
        minutes = int(d["minutes"])
        if not 1 <= minutes <= 1440:
            raise Refused("The length must be between 1 minute and 24 hours")
        effort = d.get("effort") if d.get("effort") in ("easy", "moderate", "hard") else None
        return {"id": key, "day": day, "activity": name, "label": name, "start_datetime": when(start), "end_datetime": when(start + minutes * 60),
                "intensity": effort, "comment": text("note", 300), "source": "pulse"}
    if d.get("kind") == "tag":
        return {"id": key, "start_day": day, "start_time": when(start), "tag_type_code": "custom", "custom_name": name,
                "comment": text("note", 300), "source": "pulse"}
    raise Refused("Unknown kind")


def own_goal(d):
    """Check a gym goal: something to do each week, a weight to lift or a body weight to reach."""
    kind, key = d.get("kind"), str(d.get("id") or "")
    most = {"workouts": 14, "sets": 400, "volume": 1_000_000, "lift": 2000, "weight": 1000}.get(kind)
    if not most:
        raise Refused("Unknown kind of goal")
    v = round(float(d["target"]), 1)
    if not 0 < v <= most:
        raise Refused(f"Enter a number from 1 to {most}")
    out = {"id": key if re.fullmatch(r"goal-[0-9a-f]{16}", key) else "goal-" + secrets.token_hex(8), "kind": kind, "target": v,
           "day": date.fromisoformat(str(d["day"])).isoformat() if d.get("day") else date.today().isoformat(), "by": date.fromisoformat(str(d["by"])).isoformat() if d.get("by") else None}
    if kind == "lift":
        out.update(lift=str(d["lift"])[:120], name=" ".join(str(d["name"]).split())[:80], reps=int(d["reps"]))
        if not 1 <= out["reps"] <= 50:
            raise Refused("Reps must be from 1 to 50")
    if kind in ("lift", "weight") and d.get("start") is not None:
        out["start"] = round(float(d["start"]), 1)
        if not 0 <= out["start"] <= most:
            raise Refused("Check the numbers")
    return out


class App(BaseHTTPRequestHandler):
    settings = store = oura = syncer = None
    demo = False
    build = ""
    states = {}
    protocol_version = "HTTP/1.1"

    def log_message(self, *a): pass

    def reply(self, body, kind="application/json", code=200, **headers):
        if not isinstance(body, bytes):
            body = (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        headers.setdefault("Cache_Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")
        for k, v in headers.items():
            self.send_header(k.replace("_", "-"), v)
        self.end_headers()
        self.wfile.write(body)

    def host(self):
        return (self.headers.get("Host") or "").rsplit(":", 1)[0].lower()

    def local(self):
        # Tailscale's proxy adds a forwarding header, so a phone never counts as this computer.
        return self.host() in ("localhost", "127.0.0.1") and not self.headers.get("X-Forwarded-For")

    def allowed(self):
        """Refuse unknown host names, so other websites cannot reach this server through your browser."""
        if self.host() in ("localhost", "127.0.0.1") or self.host().endswith(".ts.net"):
            return True
        self.reply({"error": "Unknown address"}, code=403)
        return False

    def do_GET(self):
        if not self.allowed():
            return
        url = urllib.parse.urlsplit(self.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
        try:
            self.route(url.path, q)
        except (ValueError, KeyError) as e:
            self.reply({"error": f"Bad request: {e}"}, code=400)
        except (BrokenPipeError, ConnectionError):
            pass
        except Exception as e:
            self.broke(e)

    def broke(self, e):
        """Say what went wrong and note it down, so the page never looks as if Pulse had stopped."""
        text = traceback.format_exc()
        print(text, file=sys.stderr)
        try:
            (data_dir() / "last-error.txt").write_text(f"{datetime.now():%Y-%m-%d %H:%M} {self.command} {urllib.parse.urlsplit(self.path).path}\n{text}", "utf-8")
            self.reply({"error": f"Something went wrong inside Pulse: {type(e).__name__}, line {traceback.extract_tb(e.__traceback__)[-1].lineno}"}, code=500)
        except OSError:
            pass

    def route(self, path, q):
        if path == "/api/status":
            s = self.settings
            rings = [r for r in (s.get("rings") or {}).get("data", [])]
            person = s.get("person") or {}
            return self.reply({"build": self.build, "demo": self.demo, "has_keys": bool(s.get("client_id")), "connected": self.demo or bool(s.get("access_token")),
                               "local": self.local(), "busy": self.syncer.busy, "note": self.syncer.note, "error": self.syncer.error,
                               "missing": self.syncer.missing, "last_sync": s.get("last_sync"), "history_done": self.demo or s.get("history_done", False),
                               "ring": rings[-1] if rings else None, "redirect": REDIRECT, "gym": self.gym.status(), "renpho": self.renpho.status(), "ai": self.ai.status(), "need": self.store.sleep_need(), "my_need": s.get("need"), "mcp": self.mcp() if self.local() else None, "startup": bool(startup_command()) if WINDOWS and self.local() else None, "age": person.get("age"), "sex": person.get("biological_sex"), **self.store.span()})
        if path == "/api/hr":
            return self.reply(self.store.hr(int(float(q["from"])), int(float(q["to"]))))
        if path == "/api/docs":
            a, b = date.fromisoformat(q["from"]).isoformat(), date.fromisoformat(q["to"]).isoformat()
            return self.reply({k: merged(self.store, k, a, b, self.gym.as_activities(a, b) if k == "workout" else ()) for k in q["types"].split(",") if k in DOCS})
        if path == "/api/daily":
            return self.reply(daily(self.store, date.fromisoformat(q["from"]).isoformat(), date.fromisoformat(q["to"]).isoformat()))
        if path == "/api/gym":
            g = self.gym.data() if self.gym.on else {}
            if g:
                g = {**g, "weight": self.store.weights(g["weight"], g["unit"]), "targets": sorted(self.store.docs("my_goal", "2000-01-01", "2100-01-01"), key=lambda x: (x["day"], x["id"]))}
            return self.reply({**self.gym.status(), **g})
        if path == "/api/body":
            lb = self.gym.on and self.gym.data()["unit"] == "lb"
            return self.reply({"unit": "lb" if lb else "kg", "rows": [{**d, "weight": round(d["weight"] * 2.20462, 1)} if lb and d.get("weight") else d for d in self.store.docs("my_body", "2000-01-01", "2100-01-01")]})
        if path == "/api/export":
            return self.export(q)
        if path == "/connect":
            return self.connect()
        if path == "/callback":
            return self.callback(q)
        files = {"/": "index.html", "/privacy": "privacy.html", "/terms": "terms.html"}
        name = files.get(path, path.lstrip("/"))
        kinds = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
                 ".woff2": "font/woff2", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json"}
        f = (WEB / name).resolve()
        if f.parent in (WEB, WEB / "art") and f.suffix in kinds and f.is_file():
            keep = {"Cache_Control": "max-age=86400"} if f.suffix in (".webp", ".woff2") else {}
            return self.reply(f.read_bytes(), kinds[f.suffix], **keep)
        self.reply({"error": "Not found"}, code=404)

    @staticmethod
    def mcp():
        """What the settings page needs to connect Claude or ChatGPT to this Pulse."""
        exe, args = pulse_mcp.command()
        return {"claude": pulse_mcp.in_claude(), "found": bool(pulse_mcp.claude_files()), "command": exe, "args": args}

    def export(self, q):
        out = io.StringIO()
        w = csv.writer(out)
        if q.get("what") == "heart":
            w.writerow(["time", "bpm", "source"])
            with self.store.open() as db:
                for r in db.execute("SELECT * FROM hr WHERE ts>=? AND ts<=? ORDER BY ts",
                                    (int(float(q.get("from", 0))), int(float(q.get("to", 9e10))))):
                    w.writerow([datetime.fromtimestamp(r["ts"]).isoformat(sep=" "), r["bpm"], r["src"]])
        elif q.get("what") == "gym":
            safe = lambda v: "'" + v if v[:1] in "=+-@" else v
            w.writerow(["day", "workout", "exercise", "set", "weight", "reps", "as logged", "warm-up"])
            for g in self.gym.data()["workouts"] if self.gym.on else ():
                for e in g["exercises"]:
                    w.writerows([g["day"], safe(g["name"]), safe(e["name"]), i + 1, x["w"] or "", x["r"] or "", x["t"], "yes" if x.get("warm") else ""] for i, x in enumerate(e["sets"]))
        elif q.get("what") == "body":
            cols = ("day",) + renpho.FIELDS + renpho.MORE
            w.writerow(cols)
            w.writerows([d.get(c, "") for c in cols] for d in self.store.docs("my_body", "2000-01-01", "2100-01-01"))
        elif q.get("what") == "log":
            safe = lambda v: "'" + v if v[:1] in "=+-@" else v  # stops a spreadsheet from running a note as a formula
            w.writerow(["day", "type", "name", "start", "end", "effort", "note", "added in"])
            for kind in OWN:
                for d in merged(self.store, kind, "2000-01-01", "2100-01-01", self.gym.as_activities("2000-01-01", "2100-01-01")):
                    w.writerow([d.get("day") or d.get("start_day"), "activity" if kind == "workout" else "tag",
                                safe(d.get("label") or d.get("activity") or d.get("custom_name") or d.get("tag_type_code") or ""),
                                d.get("start_datetime") or d.get("start_time") or "", d.get("end_datetime") or d.get("end_time") or "",
                                d.get("intensity") or "", safe(d.get("comment") or ""), {"pulse": "Pulse", "opengym": "openGym"}.get(d.get("source"), "Oura")])
        else:
            rows = daily(self.store, "2000-01-01", "2100-01-01")
            cols = ["day"] + sorted({k for r in rows for k in r} - {"day"})
            w.writerow(cols)
            w.writerows([[r.get(c, "") for c in cols] for r in rows])
        name = {"heart": "heart-rate.csv", "log": "activities-and-tags.csv", "gym": "gym-sets.csv", "body": "body-composition.csv"}.get(q.get("what"), "daily.csv")
        self.reply(out.getvalue(), "text/csv; charset=utf-8", Content_Disposition=f'attachment; filename="{name}"')

    def connect(self):
        if not self.local() or not self.settings.get("client_id"):
            return self.go("/#settings")
        state = secrets.token_urlsafe(24)
        now = time.time()
        App.states = {k: t for k, t in App.states.items() if now - t < 900}
        App.states[state] = now
        self.go(AUTH_URL + "?" + urllib.parse.urlencode({"response_type": "code", "client_id": self.settings.get("client_id"),
                "redirect_uri": REDIRECT, "scope": SCOPES, "state": state}, quote_via=urllib.parse.quote))

    def callback(self, q):
        if App.states.pop(q.get("state"), 0) < time.time() - 900:
            return self.go("/?problem=expired#settings")
        if "code" not in q:
            return self.go("/?problem=denied#settings")
        try:
            self.oura.exchange(q["code"])
        except OuraError as e:
            print("Oura refused the sign-in:", e.code, e)
            return self.go("/?problem=keys#settings")
        self.syncer.wake.set()
        self.go("/")

    def go(self, where):
        self.reply(b"", "text/plain", 302, Location=where)

    def do_POST(self):
        if not self.allowed():
            return
        try:
            self.act()
        except (BrokenPipeError, ConnectionError):
            pass
        except Exception as e:
            self.broke(e)

    def ask(self, body):
        """Pass a question on to the AI you connected, and its answer back as it is written."""
        try:
            words = self.ai.ask(ai.clean_messages(json.loads(body)))
            if not self.ai.on:
                raise ai.AIError("No AI is connected")
            first = next(words, "")
        except ai.AIError as e:
            return self.reply({"error": str(e)}, code=400)
        except (ValueError, KeyError, TypeError):
            return self.reply({"error": "Pulse could not read that question"}, code=400)
        except (OSError, http.client.HTTPException):
            return self.reply({"error": "The AI stopped before it answered"}, code=400)
        self.send_response(200)
        for k, v in (("Content-Type", "text/plain; charset=utf-8"), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"), ("X-Accel-Buffering", "no"), ("Connection", "close")):
            self.send_header(k, v)
        self.end_headers()
        self.close_connection = True
        self.wfile.write(first.encode())
        try:
            for w in words:
                self.wfile.write(w.encode())
                self.wfile.flush()
        except (BrokenPipeError, ConnectionError):
            words.close()
        except (ai.AIError, OSError, http.client.HTTPException) as e:
            self.wfile.write(f"\n\n(The answer stopped early{': ' + str(e) if isinstance(e, ai.AIError) else ''}.)".encode())

    def act(self):
        size = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(size) if 0 < size < (400_000 if self.path == "/api/ask" else 10000) else b""
        # Another website cannot send this header without permission, which it never gets.
        if self.headers.get("X-Pulse") != "1":
            return self.reply({"error": "Not allowed"}, code=403)
        if self.path == "/api/sync":
            self.syncer.wake.set()
            self.gym.wake.set()
            self.renpho.wake.set()
            return self.reply({"ok": True})
        if self.path == "/api/ask":
            return self.ask(body)
        if self.path == "/api/ai" and self.local():
            try:
                d = json.loads(body)
                if d.get("off"):
                    self.ai.off()
                    return self.reply({"ok": True})
                if d.get("model"):
                    self.ai.pick(str(d["model"]))
                    return self.reply({"ok": True})
                if d.get("list"):
                    return self.reply({"models": self.ai.models(self.settings.get("ai_url"), self.settings.get("ai_key"))})
                return self.reply({"models": self.ai.connect(str(d["url"]), str(d.get("key") or ""))})
            except ai.AIError as e:
                return self.reply({"error": str(e)}, code=400)
            except (ValueError, KeyError, TypeError, AttributeError):
                return self.reply({"error": "Enter the address"}, code=400)
        if self.path in ("/api/entry", "/api/forget"):
            try:
                d = json.loads(body)
                if self.path == "/api/forget":
                    return self.reply({"ok": bool(self.store.drop_own(str(d["id"])))})
                d = own_item(d)
            except (ValueError, KeyError, TypeError, OverflowError, OSError, AttributeError) as e:
                return self.reply({"error": str(e) if isinstance(e, Refused) else "Check the date, time and length"}, code=400)
            self.store.put_own(d)
            return self.reply(d)
        if self.path == "/api/need":
            # Kept here as well as in the browser, so your phone and the AI use the same number.
            try:
                v = json.loads(body)["need"]
                if v is not None and not 4 <= float(v) <= 12:
                    raise ValueError
            except (ValueError, KeyError, TypeError):
                return self.reply({"error": "Enter 4 to 12 hours"}, code=400)
            self.settings.update(need=None if v is None else float(v))
            return self.reply({"ok": True})
        if self.path == "/api/goal":
            try:
                d = own_goal(json.loads(body))
            except (ValueError, KeyError, TypeError, OverflowError, AttributeError) as e:
                return self.reply({"error": str(e) if isinstance(e, Refused) else "Check the numbers"}, code=400)
            self.store.put_docs("my_goal", [d])
            return self.reply(d)
        if self.path == "/api/quit" and self.local():
            self.reply({"ok": True})
            threading.Thread(target=self.server.shutdown).start()
            return
        if not self.local() or self.demo:
            return self.reply({"error": "Only available on the computer that runs the app"}, code=403)
        if self.path == "/api/keys":
            try:
                d = json.loads(body)
                cid, sec = str(d["client_id"]).strip(), str(d["client_secret"]).strip()
            except (ValueError, KeyError, TypeError):
                cid = sec = ""
            if not cid or not sec:
                return self.reply({"error": "Enter both the Client ID and the Client Secret"}, code=400)
            self.settings.update(client_id=cid, client_secret=sec)
            return self.reply({"ok": True})
        if self.path == "/api/gym":
            try:
                d = json.loads(body)
                if d.get("off"):
                    self.gym.disconnect()
                else:
                    self.gym.connect(str(d["url"]), str(d["token"]))
            except gym.GymError as e:
                return self.reply({"error": str(e)}, code=400)
            except (ValueError, KeyError, TypeError, AttributeError):
                return self.reply({"error": "Enter both the address and the token"}, code=400)
            return self.reply({"ok": True})
        if self.path == "/api/renpho":
            try:
                d, people = json.loads(body), []
                if d.get("off"):
                    self.renpho.disconnect(bool(d.get("wipe")))
                elif d.get("pick"):
                    self.renpho.choose(str(d["pick"]))
                else:
                    people = self.renpho.connect(str(d["email"]), str(d["password"]))
            except renpho.RenphoError as e:
                return self.reply({"error": str(e)}, code=400)
            except (ValueError, KeyError, TypeError, AttributeError):
                return self.reply({"error": "Enter both the email and the password"}, code=400)
            return self.reply({"people": people})
        if self.path == "/api/claude":
            try:
                pulse_mcp.set_claude(b"true" in body)
            except pulse_mcp.Problem as e:
                return self.reply({"error": str(e)}, code=400)
            except OSError as e:
                return self.reply({"error": f"This computer did not allow the change: {e.strerror or e}"}, code=400)
            return self.reply({"ok": True})
        if self.path == "/api/startup" and WINDOWS:
            on = b"true" in body
            if on and "windowsapps" in sys.executable.lower():
                return self.reply({"error": "Python from the Microsoft Store cannot do this. Run: winget install --id Python.Python.3.13 -e, "
                                            "then stop Pulse and start it with: py -3.13 app.py"}, code=400)
            try:
                set_startup(on)
            except OSError as e:
                return self.reply({"error": f"Windows did not allow the change: {e}"}, code=400)
            return self.reply({"ok": True})
        if self.path == "/api/disconnect":
            self.settings.update(access_token=None, refresh_token=None)
            return self.reply({"ok": True})
        self.reply({"error": "Not found"}, code=404)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # on Windows this would let two programs share the port


def running(port=PORT):
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f"http://127.0.0.1:{port}/api/status", timeout=2) as r:
            d = json.loads(r.read())
            return d if "hr_count" in d else None
    except (OSError, ValueError):
        return None


def replace_running(port=PORT):
    """Ask the copy that is running to stop, and wait until it has."""
    ask = urllib.request.Request(f"http://127.0.0.1:{port}/api/quit", b"{}", {"X-Pulse": "1"})
    try:
        urllib.request.build_opener(urllib.request.ProxyHandler({})).open(ask, timeout=3).close()
    except OSError:
        return False
    for _ in range(40):
        if not running(port):
            time.sleep(0.4)
            return True
        time.sleep(0.25)
    return False


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--demo", action="store_true", help="show made-up sample data")
    p.add_argument("--no-browser", action="store_true")
    p.add_argument("--startup", action="store_true", help="started by Windows at sign-in: stay hidden")
    p.add_argument("--make-app", action="store_true", help="on a Mac: put a Pulse app in Applications")
    a = p.parse_args()
    if a.make_app:
        if sys.platform != "darwin":
            sys.exit("This makes a Mac app, so run it on a Mac. On Windows, open Start Pulse.pyw.")
        print(f"Done: {make_mac_app()}\nOpen Pulse from Applications or Spotlight. To stop it, use Stop Pulse in Settings.")
        return
    quiet = a.no_browser or a.startup
    App.build = build()
    if running(OLD_PORT):
        replace_running(OLD_PORT)  # two copies must never share one sign-in
    other = running()
    if other and (other.get("build") == App.build and other.get("demo") == a.demo or not replace_running()):
        # Already started, for example at sign-in: just show it.
        print("Pulse is already running.")
        if not quiet:
            webbrowser.open(f"http://localhost:{PORT}")
        return
    folder = data_dir()
    if a.demo:
        import demo
        for f in folder.glob("demo.db*"):
            f.unlink()
        App.store = Store(folder / "demo.db")
        demo.fill(App.store)
        (folder / "demo-gym.json").write_text(json.dumps(demo.gym()), "utf-8")
        App.settings = Settings(folder / "demo-settings.json")
        App.settings.update(person={"age": 30, "biological_sex": "female"})
    else:
        App.store = Store(folder / "data.db")
        App.settings = Settings(folder / "settings.json")
    App.demo = a.demo
    App.oura = Oura(App.settings)
    App.syncer = Syncer(App.oura, App.store, App.settings)
    App.gym = gym.Gym(App.settings, folder, PORT, a.demo)
    App.ai = ai.AI(App.settings, PORT)
    App.renpho = renpho.Renpho(App.settings, App.store, a.demo)
    try:
        server = Server(("127.0.0.1", PORT), App)
    except OSError:
        sys.exit(f"Port {PORT} is already in use. Close the other copy of this app (or the program using that port) and try again.")
    if not a.demo:
        App.syncer.start()
        App.gym.start()
        App.renpho.start()
    print(f"Pulse is running at http://localhost:{PORT}\nKeep this window open. Press Ctrl+C to stop.")
    if WINDOWS and not a.demo and startup_command() not in (None, start_command()):
        set_startup(True)  # the folder was moved, so point Windows at the new place
    if not quiet:
        threading.Timer(0.6, webbrowser.open, [f"http://localhost:{PORT}"]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
