"""Double-click to stop Pulse. Your data stays, and Start Pulse opens it again."""
import json
import os
import sys
import time
import urllib.request

PORTS = (8765, 8080)  # 8080 is where older versions ran


def say(text):
    if os.name == "nt":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "Pulse", 0x40)
    elif sys.platform == "darwin":
        import subprocess
        subprocess.run(["osascript", "-e", f'display dialog "{text}" with title "Pulse" buttons {{"OK"}} default button 1'], capture_output=True)
    else:
        print(text)


def ask(port, path, data=None):
    q = urllib.request.Request(f"http://127.0.0.1:{port}/api/{path}", data, {"X-Pulse": "1"})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(q, timeout=3) as r:
        return json.loads(r.read())


def running(port):
    """Only Pulse answers like this, so no other program on the same port is touched."""
    try:
        d = ask(port, "status")
        return isinstance(d, dict) and "hr_count" in d
    except (OSError, ValueError):
        return False


found = [p for p in PORTS if running(p)]
for p in found:
    try:
        ask(p, "quit", b"{}")
    except (OSError, ValueError):
        pass  # it can close before it has answered
for _ in range(40):
    left = [p for p in found if running(p)]
    if not left:
        break
    time.sleep(.25)
if not found:
    say("Pulse is not running.")
elif left:
    say("Pulse did not stop. Restart your computer, or end Python in Task Manager.")
else:
    say("Pulse has stopped.")
