<p align="center">
  <a href="https://github.com/Porx312/projectd-pedal-rush"><strong>GitHub</strong></a> ·
  <a href="https://projectd-pedal-rush.vercel.app/">Play in browser</a> ·
  <a href="https://discord.com/oauth2/authorize?client_id=1586153920315658283">Add to Discord</a> ·
  <a href="docs/VERCEL.md">Deployment guide</a>
</p>

<p align="center">
  <a href="https://discord.gg/949BwywY9C" title="Join our Discord server">
    <img src="public/logo/pedal-rush.png" width="228" alt="Join the Pedal Rush Discord server">
  </a>
</p>

# Pedal Rush

**A daily brake and throttle challenge by Project.D.** Match the white line, hold steady through moving targets and beat your best run on a mountain pass. Everyone gets the same sequence of challenges each day, starting at midnight UTC.

[Practise in your browser](https://projectd-pedal-rush.vercel.app/) to keep your results on your device. Launch the Discord Activity to compete on the daily leaderboard. In a server channel with the bot installed, type `/pedalrush` and select **Play now!**

## Your first run

Choose a control method, press **Play**, then release both pedals during the countdown. With a controller or pedals connected, you can also start by holding the throttle above 80% for one second.

| Controls | Brake · left lane | Throttle · right lane |
| --- | --- | --- |
| Sim pedals | Brake pedal | Accelerator pedal |
| Controller | LT / L2 | RT / R2 |
| Touchscreen | Swipe up from the red pedal | Swipe up from the blue pedal |

**Sim pedals.** Press a wheel button to wake the device. Select **Calibrate pedals**, keep the wheel still and follow the brake and throttle prompts. **Touch controls.** Slide down to reduce pressure or lift your finger to release.

The coloured fill shows your pressure. Reach the white line before the timer runs out, stay inside the highlighted band and lift both pedals when **RELEASE BOTH** appears.

| Cue | What to do |
| --- | --- |
| **HIT** | Reach the target quickly and settle on the line without overshooting. |
| **HOLD** | Keep pressure steady for 1.5–4 seconds. |
| **TRAIL** | Ease off the brake as the line falls to zero. |
| **BUILD** | Wait at zero until the line rises, then add throttle. |
| **SWITCH** | Brake, ease off completely and transition to throttle in one continuous exercise. |

## Scoring and feedback

| Grade | Accuracy | Base points |
| --- | ---: | ---: |
| Perfect | 98% or higher | 100 |
| Great | 95% to under 98% | 75 |
| Good | 90% to under 95% | 50 |
| OK | 80% to under 90% | 25 |
| Miss | Below 80% or a failed exercise | 0 |

Each five consecutive successes add one multiplier step, up to **×5**. For example, after five clean targets, a Perfect on the sixth earns 200 points. A miss resets your combo and costs one life. Three misses end the run.

During tracking, you have **0.3 seconds** to get back into the band. Missing the initial target or the release deadline also costs a life. The results screen identifies a recurring mistake and suggests what to practise.

- **Reaction** measures time to your first press of the correct pedal. BUILD starts timing when the line rises. SWITCH measures the initial brake press.
- **Time to band** includes the time spent pressing the pedal until you first reach the target band. BUILD starts at zero and is excluded.
- **Best clean start** is your quickest reaction on a successful exercise. Compare it with your average to see how consistently you start.

## Competing on Discord

Open **How to play → Top 10** to see the shared daily standings. Each player holds one spot. If you finish outside the top ten, your own position appears below the leaders.

The bot keeps a separate **channel Top 10**. Your first positive score of the day in each server counts as a personal best, even if you scored higher elsewhere. When you beat your daily best for that server and leave the Activity, the bot updates the message in the channel where you played. All channels in the same server share your personal best. Your name, avatar, controls and performance may be visible to others. The results grid uses red for braking, blue for throttle and grey for misses.

<details>
  <summary>Preview the leaderboard and Discord results with sample data</summary>
  <p>
    <img src="docs/images/top10-preview.png" width="255" alt="Mobile leaderboard showing player avatars, controls and scores">
    <img src="docs/images/discord-message-preview.png" width="345" alt="Example Discord driver card and channel standings">
  </p>
</details>

## Run locally

Use **Node.js 24** and npm. Browser practice works without Discord credentials or Redis.

```sh
git clone https://github.com/Porx312/projectd-pedal-rush.git
cd projectd-pedal-rush
npm ci
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). On a desktop, connect a controller or pedals to start. For touch testing, use a touch-enabled device or browser emulation.

| Command | Purpose |
| --- | --- |
| `npm start` | Run the local Node server with nodemon. |
| `npm run build` | Bundle the browser code and styles, then update asset versions in `public/index.html`. |
| `npm run lint` | Check JavaScript syntax with Node. |
| `npm test` | Run gameplay, scoring, storage and Discord integration tests with mocked services. |

After editing the client, rebuild and restart the server to reload the assets it holds in memory. Include the generated `public/app.js`, `public/app.css` and `public/index.html` together in deployments.

## Project structure

The browser runs from [src/client](src/client). Shared rules live in [src/game](src/game) and artwork in [src/graphics](src/graphics). The [server](server) directory contains both backends and the [Discord integration](server/discord).

Build scripts live in [scripts](scripts), automated tests in [test](test) and screenshots in [docs/images](docs/images). The game serves music from [public/music](public/music). Archived tracks live in [assets/audio](assets/audio).

| Area | Files |
| --- | --- |
| Game loop, UI and controls | [main.js](src/client/main.js), [controls.js](src/client/controls.js), [style.css](src/client/style.css) |
| Daily sequence and difficulty | [challenge.js](src/game/challenge.js), [balance.js](src/game/balance.js) |
| Pressure sampling, grades and feedback | [exercise.js](src/game/exercise.js), [scoring.js](src/game/scoring.js), [telemetry.js](src/game/telemetry.js) |
| Road, scenery and audio | [stage.js](src/client/stage.js), [scenery.js](src/graphics/scenery.js), [soundtrack.js](src/client/soundtrack.js) |
| Records and validation | [records.js](src/client/records.js), [report.js](src/game/report.js), [server/daily-store.js](server/daily-store.js) |
| Local server and production API | [server/local.js](server/local.js), [server/api.js](server/api.js), [vercel.json](vercel.json) |
| Discord commands and result cards | [server/discord/interactions.js](server/discord/interactions.js), [server/discord/results.js](server/discord/results.js), [server/discord/card.js](server/discord/card.js) |

The scoring engine resamples inputs at 120 Hz. The server replays reported grades against the daily sequence to check points, combos and outcomes. It cannot verify the physical source of each input. When changing rules in a way that makes scores incompatible, update the version in [balance.js](src/game/balance.js).

For hosting, Discord permissions, Redis and troubleshooting, see the [deployment guide](docs/VERCEL.md).

[Privacy Policy](https://projectd-pedal-rush.vercel.app/privacy#en) · [Terms of Use](https://projectd-pedal-rush.vercel.app/terms#en) · [Report an issue](https://github.com/Porx312/projectd-pedal-rush/issues)
