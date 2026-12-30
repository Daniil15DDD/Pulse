<p align="center"><img src=".github/status.svg" alt="Status card: how finished Pulse is, how happy I am with it and what is next" width="100%"></p>

# Pulse

Your own dashboard for Oura Ring data. It runs on your computer, needs only Python 3.9 or newer, and keeps your data on your machine.

**[Download the latest version](https://github.com/Daniil15DDD/Pulse/releases/latest)** or [see how to start it](#start-it-with-a-double-click). Works on Windows, Mac and Linux.

<img src="docs/tour.webp" alt="A tour of Pulse: the home page, finding a heart rate at an exact time, the body figure, the gym year and a question to the assistant" width="100%">

Everything on this page is the real app with made-up sample data.

## New in 1.2

- **Body composition** from a Renpho scale, with a figure you can point at
- **Claude or ChatGPT** can read your Pulse data from their desktop apps, with no API key
- **Gym goals** and your training year in squares
- **Your exact sleep need**, typed in hours and minutes
- Walks and chores no longer count as training days

## See what a number means

<table>
<tr>
<td width="46%"><img src="docs/body.webp" alt="The body figure fills with water, then shows fat, muscle, bone, visceral fat and calories at rest" width="100%"></td>
<td>

Point at a number and the body shows it.

| | |
| --- | --- |
| **Water** | rises to your own percentage |
| **Fat** | a layer that covers your share of body fat |
| **Muscle** | lights up from top to bottom |
| **Bone** | the skeleton draws itself |
| **Visceral fat** | a glow that grows with your level |
| **Calories at rest** | a beating heart that warms the body |

Click a number for its graph over time. On a phone, tap once to see it and twice for the graph.

</td>
</tr>
</table>

## The picture follows your day

<img src="docs/day.webp" alt="Ambient mode at 6:40, 12:30, 18:15, 19:05 and 22:45, with a different sky each time" width="100%">

Sunrise, daytime, sunset, dusk and night, timed to the real sun in your time zone. Every picture also has brighter and darker versions that follow your scores. This is ambient mode, made for a second screen.

## How it works

<img src="docs/how-it-works.svg" alt="Oura Ring, openGym and a Renpho scale feed Pulse on your computer. Your browser shows it, and an AI is optional." width="100%">

Pulse only reads from these services and never changes anything in them. Only the Oura connection is needed, the rest is up to you.

## More pages

| Sleep | Gym |
| --- | --- |
| <img src="docs/sleep.webp" alt="Sleep page with stages and sleep debt"> | <img src="docs/gym.webp" alt="Gym page with the training year and goals"> |
| **Assistant** | **Ideal ranges** |
| <img src="docs/assistant.webp" alt="Assistant answering how is my HRV with a chart"> | <img src="docs/ideal-ranges.webp" alt="Ideal ranges for your age"> |

## Everything it does

- **Heart rate at any time.** Type a time and get the closest reading, or zoom from 30 days down to 5 minutes.
- **Home page with widgets** you can drag, remove and add, including a 24 hour heart rate dial.
- **Red and green that are fair.** 85 and up is green, the low 80s only just, and everything below 80 is red, whatever your usual is. Time asleep follows the Sleep Need you copy from the Oura app: half an hour short is the edge of green, an hour short is red. HRV, lowest heart rate and stress have no fixed scale, so they are compared with your usual.
- **Assistant you can type to.** Ask "heart rate at 3 pm yesterday" or "when should I go to bed" and get a short answer with a chart. It also explains today's scores and recaps your week and month. It can also answer through a real AI if you connect one (see below). Without that, it follows fixed rules in `web/ask.js` and `web/coach.js`. Those rules run on your computer and send nothing anywhere.
- **Gym page** if you use [openGym](https://github.com/DuarteSantos8/openGym) on your own server: your plan next to today's readiness, your planned sets, weekly sets for each muscle against your openGym goals, strength over time, a square for every training day of the year (also a widget for the home page), your own goals (workouts, sets or weight lifted each week, a lift to reach, a body weight), personal bests, body weight, the ring's heart rate during each workout, and what sleep does to your lifting.
- **Tags and activities** you add yourself, with one tap for common ones. After 5 nights, Pulse compares how you sleep after a tag with nights without it. They stay in Pulse, because Oura only lets other apps read.
- **Pictures that match your numbers.** Five steps for each score, from clear and bright to dark and rough. The home page follows the time of day too: morning sun, daytime sky, sunset over the mountains, dusk and northern lights at night, timed to the real sunrise and sunset in your time zone. They move gently, and stay still if your device asks for reduced motion.
- **Ambient mode** for a second screen: a full screen picture with the time, your heart rate and today's scores.
- **Sleep debt** over the last two weeks, night by night, against the hours you say you need.
- **Ideal ranges** for your age, with sources and a slider to explore other ages.
- Sleep, readiness, activity, stress, trends, a sortable history table and CSV downloads.

## Try it with sample data

```
python app.py --demo
```

It opens http://localhost:8765. On a Mac, use `python3`.

## Start it with a double-click

On Windows, install Python from https://www.python.org, extract the zip, and open `Start Pulse.pyw`. There is no window: your browser opens by itself. To stop it, open `Stop Pulse.pyw` or press "Stop Pulse" in Settings.

On a Mac, open Terminal in the Pulse folder and run this once:

```
python3 app.py --make-app
```

It puts a Pulse app in Applications, with its own copy of the program. Open it like any other app, and stop it with "Stop Pulse" in Settings. It is built on your Mac and still needs Python to be installed.

## Connect your ring

You need an Oura account. Gen3 and newer rings also need an active Oura Membership for API access.

1. Create an application at https://cloud.ouraring.com/oauth/applications with the redirect URI `http://localhost:8765/callback`. You can use `http://localhost:8765`, `http://localhost:8765/privacy` and `http://localhost:8765/terms` for the other links.
2. Run `python app.py`, paste the Client ID and Client Secret, and press "Save and connect". Never share the secret or put it in this repository.
3. Approve access on Oura's page. Recent days load first, then your older history.

Oura provides heart rate roughly every 5 minutes, more often during activity. New data arrives after the Oura app on your phone has synced.

## Connect openGym

This is optional and needs openGym 1.4.5 or newer on a server this computer can reach.

1. In openGym, open Settings, Integrations, API tokens, and make a token. Set Workouts, Plans & routines and Body weight to "See".
2. In Pulse, open Gym, enter the address where you open openGym and paste the token.

Pulse reads new workouts every 10 minutes and never writes to openGym. The token and your workouts stay in Pulse's private data folder. openGym saves its built-in exercises as numbers, so Pulse downloads the list of names from openGym's public GitHub repository.

Volume leaves out body weight and resistance bands. Pulse is not made by openGym.

Body weight comes from openGym. If your scale's app writes to Apple Health or Health Connect and Oura may read weight there, Pulse also notes your weight each time Oura reports a new one.

## Connect a Renpho scale

Gives you a Body composition page: a figure that shows each number when you point at it (water fills it up to your own level), fat, muscle, bone and water in kilos and percent, what changed over 4 weeks, every measurement over time and all your weigh-ins.

This is optional and unofficial. Renpho has no public API, so it can stop working at any time, and Renpho has not approved it.

1. Make a second Renpho account with an email and a password you use nowhere else.
2. In the Renpho app, add it as a friend of your main account and accept the request.
3. In Pulse, open Settings, Renpho scale, and sign in with the second account.

Renpho allows one sign-in at a time for each account. Your main account works too, but then Pulse and your phone sign each other out. Pulse only reads. It uses the password once and does not save it. The sign-in key and your measurements stay in Pulse's private data folder.

How Renpho's app talks to its server was worked out by [renpho-api](https://github.com/danvaneijck/renpho-api) (MIT) and the projects it builds on.

## Connect an AI

This is optional. In Settings, under AI assistant, choose where the AI runs:

- **On your own computer, free:** Atomic Chat, Ollama or LM Studio. Load a model, start its local server, and give it at least 8,000 tokens of context. Nothing leaves your devices.
- **Online, paid by use:** the Claude, OpenAI or Gemini API, OpenRouter, or any service with the same style of API. Each question is sent there with a summary of your sleep, heart, activity, tags and gym data.

Pulse sends something only when you ask a question, and only to the address you chose. The key stays in Pulse's private data folder. AI can be wrong, so check what matters.

## Use Claude or ChatGPT instead

Pulse is also an MCP server, so Claude's or ChatGPT's desktop app can read your data with the subscription you already have. No API key is needed. Pulse has to be running on the same computer, and the app can only read.

- **Claude desktop app:** in Pulse, open Settings, "Use Claude or ChatGPT", and press "Add to Claude". Quit Claude completely, open it again and start a new chat. Nothing new appears in Claude, you just ask: "Use Pulse to tell me how I slept last night".
- **ChatGPT desktop app:** open its Settings, MCP servers, Add server, choose STDIO, and paste the command and argument that Pulse shows.
- **Claude Code and others:** the same page has the line to copy.

This works in the desktop apps only, not on the web or a phone, because Pulse is not reachable from the internet. What the AI looks up is sent to Anthropic or OpenAI as part of your chat.

## Start with Windows

In Settings, under "Start with Windows", press "Turn on". Pulse then starts hidden when you sign in. It adds one entry to your own Windows account, and "Turn off" removes it.

To give it an icon and its own window, open http://localhost:8765 in Edge or Chrome and choose "Install" from the browser menu.

## Use it on your phone

With Tailscale on both devices, run `tailscale serve --bg 8765` on the computer and open the https address it prints. Anyone allowed into your Tailscale network can open that address, see your data, and add or remove tags and activities.

## Update

Replace this folder with the new one and start it again. On a Mac with the Pulse app, run `python3 app.py --make-app` again. The new copy stops the old one by itself. Your keys and data stay.

## Where your data is kept

Keys and data are stored outside this folder. The files are not encrypted.

- Windows: `%LOCALAPPDATA%\PulseForOura`
- Mac: `~/Library/Application Support/PulseForOura`
- Linux: `~/.local/share/pulse-for-oura`

## Notes

Pulse is a personal project. It is not made or endorsed by Oura, and it is not a medical device. Icons are [Phosphor](https://phosphoricons.com) (MIT licence, see `web/ICON-LICENSE.txt`). The typeface is [Geist](https://github.com/vercel/geist-font) (SIL Open Font License, see `web/FONT-LICENSE.txt`). The figure on the Body composition page is from [react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter) (MIT licence, see `web/FIGURE-LICENSE.txt`). The pictures in `web/art` were rendered for this project.

## License

MIT, see [LICENSE](LICENSE).
