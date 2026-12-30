"""Renpho in Pulse: reads your own scale measurements from Renpho's cloud. Optional and unofficial.

Renpho has no public API. How its app talks to the server was worked out by the makers of renpho-api
(https://github.com/danvaneijck/renpho-api, MIT). This is a small version of its reading half: it never changes anything at Renpho.
Your password is used once to sign in and is not saved. The sign-in key stays in Pulse's data folder.
"""
import base64, json, os, re, threading, time
import http.client, urllib.error, urllib.request
from datetime import date, datetime, timedelta

HOME = os.environ.get("RENPHO_URL", "https://cloud.renpho.com")
KEY, VERSION = b"ed*wijdi$h6fe3ew", "6.6.0"  # the same in every copy of that app version, so this is no secret
EVERY = 3 * 3600
FIELDS = ("weight", "bodyfat", "muscle", "water", "bone", "visfat", "bmr", "bmi")
MORE = ("subfat", "protein")  # only in your own account, not through a friend
FINE = {0, 101, 200, 20000}
DEVICES = ("00001 00002 00003 00006 00007 00008 00009 00010 00011 00012 00015 00016 00024 00025 00026 00027 00029 00032 00033 00034 00035 00036 00051 00054 "
           "00038 00044 00046 00048 00023 00042 00043 00057 00045 00047 00049 00050 00053 00055 00059 00052 00058 00061 00062 00063 00064 00065 00067 00060 "
           "00076 00070 00072 00073 00071").split()


class RenphoError(Exception):
    pass


class Ended(RenphoError):
    """Renpho closed this sign-in."""


# ---- AES-128-ECB, which Python does not include ----
def _tables():
    double = lambda a: (a << 1 ^ (0x1b if a & 128 else 0)) & 255
    def times(a, b):
        r = 0
        while b:
            r, a, b = r ^ (a if b & 1 else 0), double(a), b >> 1
        return r
    p = q = 1
    box = [0x63] * 256
    while True:
        p ^= double(p)
        q ^= q << 1
        q ^= q << 2
        q ^= q << 4
        q &= 255
        q ^= 0x09 if q & 128 else 0
        x = q
        for n in range(1, 5):
            x ^= (q << n | q >> 8 - n) & 255
        box[p] = x ^ 0x63
        if p == 1:
            break
    back = [0] * 256
    for i, v in enumerate(box):
        back[v] = i
    return box, back, {n: [times(i, n) for i in range(256)] for n in (2, 3, 9, 11, 13, 14)}


BOX, BACK, TIMES = _tables()


def _round_keys(key):
    w, r = [list(key[i:i + 4]) for i in range(0, 16, 4)], 1
    for i in range(4, 44):
        t = w[-1]
        if i % 4 == 0:
            t = [BOX[t[1]] ^ r, BOX[t[2]], BOX[t[3]], BOX[t[0]]]
            r = TIMES[2][r]
        w.append([a ^ b for a, b in zip(w[-4], t)])
    return [sum(w[i:i + 4], []) for i in range(0, 44, 4)]


KEYS = _round_keys(KEY)
AHEAD, BEHIND = [(i + 4 * (i % 4)) % 16 for i in range(16)], [(i - 4 * (i % 4)) % 16 for i in range(16)]


def lock(data):
    n = 16 - len(data) % 16
    data, out, t2, t3 = data + bytes([n]) * n, bytearray(), TIMES[2], TIMES[3]
    for at in range(0, len(data), 16):
        s = [a ^ b for a, b in zip(data[at:at + 16], KEYS[0])]
        for k in KEYS[1:]:
            s = [BOX[s[i]] for i in AHEAD]
            if k is not KEYS[10]:
                m = []
                for c in range(0, 16, 4):
                    a, b, d, e = s[c:c + 4]
                    m += (t2[a] ^ t3[b] ^ d ^ e, a ^ t2[b] ^ t3[d] ^ e, a ^ b ^ t2[d] ^ t3[e], t3[a] ^ b ^ d ^ t2[e])
                s = m
            s = [a ^ b for a, b in zip(s, k)]
        out += bytes(s)
    return bytes(out)


def unlock(data):
    if not data or len(data) % 16:
        raise ValueError("not whole blocks")
    out, t9, tb, td, te = bytearray(), TIMES[9], TIMES[11], TIMES[13], TIMES[14]
    for at in range(0, len(data), 16):
        s = [a ^ b for a, b in zip(data[at:at + 16], KEYS[10])]
        for k in KEYS[9::-1]:
            s = [BACK[s[i]] ^ x for i, x in zip(BEHIND, k)]
            if k is not KEYS[0]:
                m = []
                for c in range(0, 16, 4):
                    a, b, d, e = s[c:c + 4]
                    m += (te[a] ^ tb[b] ^ td[d] ^ t9[e], t9[a] ^ te[b] ^ tb[d] ^ td[e], td[a] ^ t9[b] ^ te[d] ^ tb[e], tb[a] ^ td[b] ^ t9[d] ^ te[e])
                s = m
        out += bytes(s)
    n = out[-1]
    if not 1 <= n <= 16 or out[-n:] != bytes([n]) * n:
        raise ValueError("wrong key")
    return bytes(out[:-n])


class _Stay(urllib.request.HTTPRedirectHandler):
    """Never follow a redirect, because the sign-in key would travel along."""
    def redirect_request(self, *a): return None


def ask(path, body, who=None, zone=None):
    """One question to Renpho. Everything goes over https, inside Renpho's own wrapping."""
    head = {"Content-Type": "application/json", "User-Agent": "Pulse", "appVersion": VERSION, "platform": "android"}
    if who:
        head.update(token=who[0], userId=str(who[1]))
    if zone is not None:
        head["timeZone"] = f"{zone:+d}"
    data = json.dumps({"encryptData": base64.b64encode(lock(json.dumps(body, separators=(",", ":")).encode())).decode()}).encode()
    try:
        with urllib.request.build_opener(_Stay).open(urllib.request.Request(f"{HOME}/{path}", data, head), timeout=30) as r:
            d = json.loads(r.read(30_000_000))
    except urllib.error.HTTPError as e:
        if who and e.code in (401, 403):
            raise Ended("Renpho ended this sign-in") from None
        raise RenphoError("Renpho asks to slow down. Pulse tries again later" if e.code == 429 else f"Renpho answered with error {e.code}") from None
    except (OSError, http.client.HTTPException):
        raise RenphoError("Could not reach Renpho") from None
    except ValueError:
        raise RenphoError("Renpho sent an answer Pulse cannot read") from None
    if not isinstance(d, dict):
        raise RenphoError("Renpho sent an answer Pulse cannot read")
    code, said = str(d.get("code")), str(d.get("msg") or d.get("message") or "")
    if said.lower() != "success" and code not in {str(c) for c in FINE}:
        if who and code in ("401", "403"):
            raise Ended("Renpho ended this sign-in")
        if code in ("104", "106", "20001"):
            raise RenphoError("Renpho did not accept that email and password. An account made with Google or Apple sign-in has no password to use here")
        if code == "429":
            raise RenphoError("Renpho asks to slow down. Pulse tries again later")
        if code == "-114":
            raise RenphoError("Renpho no longer accepts this way of connecting. Pulse needs an update")
        raise RenphoError(f"Renpho refused: {said[:120] or 'code ' + code}")
    if not d.get("data"):
        return None
    try:
        return json.loads(unlock(base64.b64decode(d["data"])))
    except (ValueError, TypeError):
        raise RenphoError("Renpho sent an answer Pulse cannot read") from None


def rows_in(d):
    if isinstance(d, dict):
        d = next((d[k] for k in ("list", "data", "records", "measurements") if isinstance(d.get(k), list)), [])
    return [x for x in d if isinstance(x, dict)] if isinstance(d, list) else []


def number(v):
    try:
        v = float(v)
        return v if 0 < v < 100000 else None
    except (TypeError, ValueError):
        return None


def seconds(v):
    v = number_any(v)
    return v / 1000 if v > 1e11 else v


def number_any(v):
    try:
        v = float(v)
        return v if 0 < v < 1e14 else 0
    except (TypeError, ValueError):
        return 0


def offset():
    return int(datetime.now().astimezone().utcoffset().total_seconds() // 3600)


def day_of(t):
    return datetime.fromtimestamp(t).date().isoformat()


class Renpho(threading.Thread):
    def __init__(self, settings, store, demo=False):
        super().__init__(daemon=True)
        self.s, self.store, self.demo = settings, store, demo
        self.wake, self.error, self.busy, self.guard, self.last = threading.Event(), "", False, threading.RLock(), 0
        self.hid = None

    @property
    def me(self):
        return self.s.get("renpho_token"), self.s.get("renpho_id")

    def status(self):
        return {"on": self.demo or bool(self.s.get("renpho_token")), "error": self.error, "busy": self.busy, "ended": bool(self.s.get("renpho_ended")), "who": self.s.get("renpho_who"),
                "friend": bool(self.s.get("renpho_friend")), "synced": self.s.get("renpho_synced"), "days": len(self.store.docs("my_body", "2000-01-01", "2100-01-01"))}

    def connect(self, email, password, pick=None):
        """Sign in and find out whose measurements this account can see. Returns the choices when there is more than one."""
        email = email.strip()
        if "@" not in email or not password:
            raise RenphoError("Enter the email and password of a Renpho account")
        d = ask("renpho-aggregation/user/login", {"questionnaire": {}, "login": {"password": password, "areaCode": "US", "appRevision": VERSION, "cellphoneType": "Pulse", "systemType": "11", "email": email, "platform": "android"},
                                                  "bindingList": {"deviceTypes": DEVICES}})
        me = d.get("login") if isinstance(d, dict) else None
        if not isinstance(me, dict) or not me.get("token") or not me.get("id"):
            raise RenphoError("Renpho did not sign you in")
        who, self.hid = (str(me["token"]), str(me["id"])), None
        people = [{"id": str(f["userId"]), "name": str(f.get("accountName") or f.get("email") or "Friend")[:60]} for f in rows_in(self.quiet(ask, "RenphoHealth/app/friend/friendsList", {"userId": who[1], "pageNum": 1, "pageSize": 50}, who, offset())) if f.get("userId")]
        if self.tables(who, first=True):
            people.insert(0, {"id": "own", "name": "This account"})
        if not people:
            if self.hid:
                raise self.hid
            raise RenphoError("Signed in, but this account has no measurements and no friend who shares theirs. Accept the friend request in the Renpho app first")
        with self.guard:
            self.s.update(renpho_token=who[0], renpho_id=who[1], renpho_ended=None, renpho_friend=None, renpho_who=None, renpho_full=None, renpho_synced=None, renpho_people=people)
        if len(people) == 1:
            self.choose(people[0]["id"])
            return []
        return people

    def quiet(self, f, *a):
        """For questions that not every account can answer. The reason is kept, in case nothing else answers either."""
        try:
            return f(*a)
        except Ended:
            raise
        except RenphoError as e:
            self.hid = e
            return None

    def choose(self, key):
        p = next((p for p in self.s.get("renpho_people") or [] if p["id"] == key), None)
        if not p or not self.s.get("renpho_token"):
            raise RenphoError("Sign in to Renpho again")
        owner = self.s.get("renpho_id") if key == "own" else key
        with self.guard:
            if self.s.get("renpho_owner") not in (None, owner):
                self.store.wipe("my_body")  # never mix two people
            self.s.update(renpho_friend=None if key == "own" else key, renpho_who=p["name"], renpho_owner=owner, renpho_full=None, renpho_people=None)
        self.error, self.last = "", 0
        self.wake.set()

    def disconnect(self, wipe=False):
        with self.guard:
            self.s.update(**{f"renpho_{k}": None for k in "token id friend who full synced people ended".split()})
            self.error = ""
            if wipe:
                self.store.wipe("my_body")

    # ---- your own account ----
    def tables(self, who, first=False):
        """Where your measurements are: (question, table) pairs, or the first rows found when only checking."""
        d = self.quiet(ask, "renpho-aggregation/device/countV2", {"names": ["scale", "compositionScale"]}, who)
        d, out = d if isinstance(d, dict) else {}, []
        mine = lambda t: who[1] in [str(u) for u in (t.get("userIds") if isinstance(t.get("userIds"), list) else [t.get("userIds")])]
        names = [t["tableName"] for k in ("compositionScale", "scale") for t in d.get(k) or [] if isinstance(t, dict) and t.get("tableName") and mine(t)]
        if who[1].isdigit():
            names.append(f"measurements_info_{int(who[1]) % 24}")
        for name in dict.fromkeys(names):
            for path in ("RenphoHealth/scale/queryBodyCompositionMeasureData", "RenphoHealth/scale/queryAllMeasureDataList"):
                if rows_in(self.quiet(ask, path, {"pageNum": 1, "pageSize": 1, "userIds": [who[1]], "tableName": name}, who)):
                    out.append((path, name))
                    if first:
                        return out
        return out

    def own(self, who):
        found, seen, self.hid = {}, set(), None
        places = self.tables(who)
        if not places and self.hid:
            raise self.hid
        for path, name in places:
            for page in range(1, 400):
                rows = rows_in(ask(path, {"pageNum": page, "pageSize": 50, "userIds": [who[1]], "tableName": name}, who))
                new = [r for r in rows if (path, name, str(r.get("id") or r.get("timeStamp"))) not in seen]
                seen.update((path, name, str(r.get("id") or r.get("timeStamp"))) for r in new)
                for r in new:
                    t = seconds(r.get("timeStamp"))
                    v = {k: number(r.get(k)) for k in FIELDS + MORE}
                    if t and v["weight"]:
                        found.setdefault(day_of(t), []).append((t, {k: x for k, x in v.items() if x}))
                if not new or len(rows) < 50:
                    break
                time.sleep(.2)
        # The last weigh-in of a day counts, with anything it did not measure filled in from earlier that day.
        return {d: {k: v for _, r in sorted(l, key=lambda x: x[0]) for k, v in r.items()} for d, l in found.items()}

    # ---- a friend who shares with this account ----
    def friend(self, who, key, since):
        found, zone = {}, offset()
        for name in FIELDS:
            end = 0
            for _ in range(60):
                rows = rows_in(ask("RenphoHealth/app/friend/measure/trendV2", {"rhFriendId": str(key), "timeZone": zone, "param": name, "sourceDataType": "", "timeType": "MONTH", "endTime": end}, who, zone))
                at = [t for t in (seconds(r.get("timeStamp")) for r in rows) if t and (not end or t <= end)]
                for r in rows:
                    t, v = seconds(r.get("timeStamp")), number(r.get("value"))
                    day = r["groupDay"] if re.fullmatch(r"\d{4}-\d\d-\d\d", str(r.get("groupDay"))) else day_of(t) if t else None
                    if day and v:
                        found.setdefault(day, {})[name] = v
                if not at or min(at) <= since:
                    break
                end = int(min(at)) - 1
                time.sleep(.2)
        return found

    def sync(self):
        who, key = self.me, self.s.get("renpho_friend")
        full = self.s.get("renpho_full")
        got = self.friend(who, key, time.time() - (10 if full else 730) * 86400) if key else self.own(who)
        with self.guard:
            if self.me != who or self.s.get("renpho_friend") != key:
                return  # disconnected or changed in the meantime
            old, now = {d["day"]: d for d in self.store.docs("my_body", "2000-01-01", "2100-01-01")}, (date.today() + timedelta(days=1)).isoformat()
            self.store.put_docs("my_body", [{**old.get(d, {}), **v, "id": d, "day": d} for d, v in got.items() if "2010" < d <= now])
            self.s.update(renpho_synced=time.time(), renpho_full=True)
            self.error = ""

    def run(self):
        while True:
            if self.s.get("renpho_token") and self.s.get("renpho_who") and time.time() - self.last > 60:
                self.last, self.busy = time.time(), True
                try:
                    self.sync()
                except Ended:
                    self.s.update(renpho_token=None, renpho_ended=True)
                    self.error = ""
                except RenphoError as e:
                    self.error = str(e)
                except Exception as e:  # keep checking whatever happens
                    self.error = f"Reading Renpho stopped: {type(e).__name__}"
                self.busy = False
            self.wake.wait(EVERY)
            self.wake.clear()
