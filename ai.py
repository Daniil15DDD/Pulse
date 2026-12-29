"""A real AI for the Assistant: any service or program that speaks the common "chat completions" format.

That includes programs on your own computer (Atomic Chat, Ollama, LM Studio) and online services with an API key.
Pulse sends a question only when you ask one, and only to the address you entered.
"""
import json, re
import urllib.error, urllib.parse, urllib.request
import gym


class AIError(Exception):
    pass


class AI:
    def __init__(self, settings, own_port):
        self.s, self.port = settings, own_port

    @property
    def on(self):
        return bool(self.s.get("ai_url") and self.s.get("ai_model"))

    def status(self):
        host = urllib.parse.urlsplit(self.s.get("ai_url") or "").hostname or ""
        return {"on": self.on, "url": self.s.get("ai_url"), "host": host, "model": self.s.get("ai_model"), "private": gym.is_private(host) if host else None}

    def _open(self, url, key, path, body=None, timeout=20):
        host = urllib.parse.urlsplit(url).hostname
        parts = [gym._Stay()] + ([urllib.request.ProxyHandler({})] if gym.is_private(host) else [])
        head = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream", "User-Agent": "Pulse"}
        if key:
            head["Authorization"] = "Bearer " + key
            if host == "api.anthropic.com" and body is None:
                head.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        req = urllib.request.Request(url + path, json.dumps(body).encode() if body is not None else None, head)
        try:
            return urllib.request.build_opener(*parts).open(req, timeout=timeout)
        except urllib.error.HTTPError as e:
            raise AIError(self._why(e, key))
        except (OSError, ValueError) as e:
            if "timed out" in str(e):
                raise AIError("The AI took too long to answer")
            raise AIError("Could not reach the AI. " + ("Check that the program is open, its local server is started and a model is loaded" if gym.is_private(host) else "Check the address and your internet"))

    @staticmethod
    def _why(e, key):
        try:
            d = json.loads(e.read(20000))
            d = d[0] if isinstance(d, list) and d else d
            said = d.get("error", d) if isinstance(d, dict) else ""
            said = said.get("message", "") if isinstance(said, dict) else str(said)
        except (ValueError, OSError):
            said = ""
        said = re.sub(r"\s+", " ", said.replace(key, "...") if key else said).strip()[:240].rstrip(".")
        if 300 <= e.code < 400:
            return "That address sends visitors somewhere else. Enter the final address"
        plain = {401: "The key was not accepted", 403: "This key may not do that", 404: "Nothing answers at that address, or the model is not there", 402: "The account has no credit left", 429: "The service is busy, or your limit is used up"}.get(e.code, f"The AI answered with error {e.code}")
        return plain + (f": {said}" if said else "")

    def models(self, url, key):
        with self._open(url, key, "/models") as r:
            try:
                d = json.loads(r.read(5_000_000))
                found = [str(m["id"]).removeprefix("models/") if hasattr(str, "removeprefix") else re.sub("^models/", "", str(m["id"])) for m in d["data"]]
            except (ValueError, KeyError, TypeError):
                raise AIError("That address answered, but not like an AI service does")
        if not found:
            raise AIError("Connected, but no model is ready. Load one in the program first")
        return found

    def connect(self, url, key):
        text, key = url.strip(), key.strip()
        if not text:
            raise AIError("Enter the address")
        if not key.isascii() or any(c.isspace() for c in key):
            raise AIError("That key has a space or an odd character in it. Copy it again")
        try:
            url = gym.clean_url(text, self.port)
        except gym.GymError as e:
            raise AIError("That is the address of Pulse itself" if "Pulse" in str(e) else str(e).replace("your token", "your key").split(" It should look")[0])
        url = re.sub(r"/(chat/completions|models)$", "", url)
        if not urllib.parse.urlsplit(url).path:
            url += "/v1"
        found = self.models(url, key)
        old = self.s.get("ai_model")
        self.s.update(ai_url=url, ai_key=key, ai_model=old if old in found else None)
        return found

    def pick(self, model):
        self.s.update(ai_model=model[:200])

    def off(self):
        self.s.update(ai_url=None, ai_key=None, ai_model=None)

    def ask(self, messages):
        """Yields the answer piece by piece."""
        body = {"model": self.s.get("ai_model"), "messages": messages, "stream": True}
        # A local model may need a minute to load before its first word.
        with self._open(self.s.get("ai_url"), self.s.get("ai_key"), "/chat/completions", body, 240) as r:
            if "json" in (r.headers.get("Content-Type") or ""):
                try:
                    yield json.loads(r.read(5_000_000))["choices"][0]["message"]["content"] or ""
                except (ValueError, KeyError, IndexError, TypeError):
                    raise AIError("The AI sent an answer Pulse could not read")
                return
            for line in r:
                line = line.strip()
                if not line.startswith(b"data:"):
                    continue
                line = line[5:].strip()
                if line == b"[DONE]":
                    return
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if isinstance(d, dict) and d.get("error"):
                    e = d["error"]
                    raise AIError(str(e.get("message") if isinstance(e, dict) else e)[:240])
                for c in d.get("choices") or [] if isinstance(d, dict) else []:
                    t = (c.get("delta") or {}).get("content")
                    if isinstance(t, str) and t:
                        yield t


def clean_messages(d):
    """Only what the page may send: a few short texts with a known role."""
    out = [{"role": m["role"], "content": m["content"]} for m in d["messages"] if m["role"] in ("system", "user", "assistant") and isinstance(m["content"], str)]
    if not out or len(out) > 20 or out[-1]["role"] != "user":
        raise ValueError
    return out
