<p align="center"><img src=".github/status.svg" alt="Status card: how finished Pulse is, how happy I am with it and what is next" width="100%"></p>

# Pulse

A personal dashboard for your own Oura Ring data. It runs on your computer, needs only Python 3.9 or newer, and keeps your data on your machine.

![Home page](docs/home.png)

All pictures show made-up sample data.

## What it does

- **Heart rate at any time.** Type a time and get the closest reading, or zoom from 30 days down to 5 minutes.
- **Home page with widgets** you can drag, remove and add, including a 24 hour heart rate dial.
- **Red and green that are fair.** 85 and up is green, the low 80s only just, and everything below 80 is red, whatever your usual is. Time asleep follows the Sleep Need you copy from the Oura app: half an hour short is the edge of green, an hour short is red. HRV, lowest heart rate and stress have no fixed scale, so they are compared with your usual.
- **Assistant you can type to.** Ask "heart rate at 3 pm yesterday" or "when should I go to bed" and get a short answer with a chart. It also explains today's scores and recaps your week and month. It follows fixed rules in `web/ask.js` and `web/coach.js`. It is not an AI service and sends nothing anywhere.
- **Gym page** if you use [openGym](https://github.com/DuarteSantos8/openGym) on your own server: your plan next to today's readiness, sets for each muscle, strength over time, personal bests, body weight, the ring's heart rate during each workout, and what sleep does to your lifting.
- **Tags and activities** you add yourself, with one tap for common ones. After 5 nights, Pulse compares how you sleep after a tag with nights without it. They stay in Pulse, because Oura only lets other apps read.
- **Pictures that match your numbers.** Five steps for each score, from clear and bright to dark and rough. The home page follows the time of day too: morning sun, daytime sky, evening mountains and northern lights at night. They move gently, and stay still if your device asks for reduced motion.
- **Ambient mode** for a second screen: a full screen picture with the time, your heart rate and today's scores.
- **Sleep debt** over the last two weeks, night by night, against the hours you say you need.
- **Ideal ranges** for your age, with sources and a slider to explore other ages.
- Sleep, readiness, activity, stress, trends, a sortable history table and CSV downloads.

| Assistant | Gym | Log | Heart rate | Ideal ranges |
| --- | --- | --- | --- | --- |
| ![Assistant](docs/assistant.png) | ![Gym](docs/gym.png) | ![Log](docs/log.png) | ![Heart rate](docs/heart-rate.png) | ![Ideal ranges](docs/ideal-ranges.png) |

## Try it with sample data

```
python app.py --demo
```

It opens http://localhost:8080. On a Mac, use `python3`.

## Start it with a double-click

On Windows, install Python from https://www.python.org, extract the zip, and open `Start Pulse.pyw`. There is no window: your browser opens by itself. To stop it, press "Stop Pulse" in Settings.

On a Mac, open Terminal in the Pulse folder and run this once:

```
python3 app.py --make-app
```

It puts a Pulse app in Applications, with its own copy of the program. Open it like any other app, and stop it with "Stop Pulse" in Settings. It is built on your Mac and still needs Python to be installed.

## Connect your ring

You need an Oura account. Gen3 and newer rings also need an active Oura Membership for API access.

1. Create an application at https://cloud.ouraring.com/oauth/applications with the redirect URI `http://localhost:8080/callback`. You can use `http://localhost:8080`, `http://localhost:8080/privacy` and `http://localhost:8080/terms` for the other links.
2. Run `python app.py`, paste the Client ID and Client Secret, and press "Save and connect". Never share the secret or put it in this repository.
3. Approve access on Oura's page. Recent days load first, then your older history.

Oura provides heart rate roughly every 5 minutes, more often during activity. New data arrives after the Oura app on your phone has synced.

## Connect openGym

This is optional and needs openGym 1.4.5 or newer on a server this computer can reach.

1. In openGym, open Settings, Integrations, API tokens, and make a token. Set Workouts, Plans & routines and Body weight to "See".
2. In Pulse, open Gym, enter the address where you open openGym and paste the token.

Pulse reads new workouts every 10 minutes and never writes to openGym. The token and your workouts stay in Pulse's private data folder. openGym saves its built-in exercises as numbers, so Pulse downloads the list of names from openGym's public GitHub repository. If openGym runs on this computer too, give it a port other than 8080, because Pulse needs that one.

Volume leaves out body weight and resistance bands. Pulse is not made by openGym.

## Start with Windows

In Settings, under "Start with Windows", press "Turn on". Pulse then starts hidden when you sign in. It adds one entry to your own Windows account, and "Turn off" removes it.

To give it an icon and its own window, open http://localhost:8080 in Edge or Chrome and choose "Install" from the browser menu.

## Use it on your phone

With Tailscale on both devices, run `tailscale serve --bg 8080` on the computer and open the https address it prints. Anyone allowed into your Tailscale network can open that address, see your data, and add or remove tags and activities.

## Update

Replace this folder with the new one and start it again. On a Mac with the Pulse app, run `python3 app.py --make-app` again. The new copy stops the old one by itself. Your keys and data stay.

## Where your data is kept

Keys and data are stored outside this folder. The files are not encrypted.

- Windows: `%LOCALAPPDATA%\PulseForOura`
- Mac: `~/Library/Application Support/PulseForOura`
- Linux: `~/.local/share/pulse-for-oura`

## Notes

Pulse is a personal project. It is not made or endorsed by Oura, and it is not a medical device. Icons are [Phosphor](https://phosphoricons.com) (MIT licence, see `web/ICON-LICENSE.txt`). The typeface is [Geist](https://github.com/vercel/geist-font) (SIL Open Font License, see `web/FONT-LICENSE.txt`). The pictures in `web/art` were rendered for this project.

## License

MIT, see [LICENSE](LICENSE).
