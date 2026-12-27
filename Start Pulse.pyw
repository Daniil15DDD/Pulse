"""Double-click to start Pulse. There is no window: your browser opens by itself.
To stop it, open Settings in Pulse and press Stop Pulse."""
import os
import sys


def say(text):
    if os.name == "nt":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, "Pulse", 0x40)
    else:
        print(text)


here = os.path.dirname(os.path.abspath(__file__))
# There is no console here, so ordinary messages have nowhere to go.
sys.stdout = sys.stdout or open(os.devnull, "w")
sys.stderr = sys.stderr or open(os.devnull, "w")
if sys.version_info < (3, 9):
    say("Pulse needs Python 3.9 or newer. You have " + sys.version.split()[0] + ".")
elif not os.path.exists(os.path.join(here, "app.py")):
    say("Extract the whole zip first, then open Start Pulse from the extracted folder.")
else:
    os.chdir(here)
    sys.path.insert(0, here)
    try:
        import app
        app.main()
    except SystemExit as stop:
        if isinstance(stop.code, str):
            say(stop.code)
    except Exception as problem:
        say("Pulse could not start.\n\n" + type(problem).__name__ + ": " + str(problem))
