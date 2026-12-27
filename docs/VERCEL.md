<p align="center">
  <a href="https://github.com/Porx312/projectd-pedal-rush"><strong>GitHub</strong></a> ·
  <a href="../README.md">Player guide</a> ·
  <a href="https://projectd-pedal-rush.vercel.app/">Play Pedal Rush</a>
</p>

<p align="center">
  <a href="https://discord.gg/949BwywY9C" title="Join our Discord server">
    <img src="../public/logo/pedal-rush.png" width="140" alt="Join the Pedal Rush Discord server">
  </a>
</p>

# Deploy Pedal Rush on Vercel

Start with browser practice. Add Discord sign-in, shared scores and channel cards as needed.

| Feature | Configuration |
| --- | --- |
| Browser practice and local bests | Static files and the Vercel API without credentials |
| Discord Activity | Discord application ID, client secret and URL mapping |
| Shared daily Top 10 | Discord sign-in and a persistent Redis REST database |
| Channel cards and `/pedalrush` | Bot token, interactions endpoint and server permissions |
| Scheduled recovery | Optional private scheduler and `CRON_SECRET` |

## 1. Prepare the deployment

Use Node.js 24 and run these commands from the repository root.

```sh
npm ci
npm run lint
npm test
npm run build
```

Import the repository into Vercel with the repository root as the project root. [vercel.json](../vercel.json) routes static assets and sends API requests to [server/api.js](../server/api.js). Commit the generated `public/app.js`, `public/app.css` and `public/index.html` together. Include the font, logo, music and legal pages.

**Deploying a fork?** Replace the production origin in [server/discord/bot.js](../server/discord/bot.js), [server/discord/admin-web.js](../server/discord/admin-web.js) and [src/client/main.js](../src/client/main.js) before building. Update the GitHub links and installation URL for your project. With a bot token configured, `/config` can register commands and update the Discord interactions endpoint. Use a separate Discord application for previews to avoid changing production settings.

## 2. Configure server variables

Set these in [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables) for the intended environment. Redeploy after changes. Keep credentials out of the repository, browser bundle, screenshots and issue reports.

| Variable | Value |
| --- | --- |
| `CLIENT_ID` | Application ID from the Discord Developer Portal |
| `CLIENT_SECRET` | OAuth2 client secret for that application |
| `DISCORD_BOT_TOKEN` | Bot token from the same application's Bot settings |
| `UPSTASH_REDIS_REST_URL` | HTTPS REST endpoint from the [Upstash console](https://console.upstash.com/) |
| `UPSTASH_REDIS_REST_TOKEN` | Read/write REST token for that database |
| `CRON_SECRET` | Private bearer secret for scheduled recovery, if enabled |

The server also accepts `KV_REST_API_URL` and `KV_REST_API_TOKEN` as a pair. It uses the first complete pair, preferring Upstash. Use the [REST endpoint and token](https://upstash.com/docs/redis/features/restapi). The database must support Lua scripts, sorted sets, scans and key expiration.

## 3. Connect Discord

Open the [Discord Developer Portal](https://discord.com/developers/applications). For this project, the application ID is `1586153920315658283`. For a fork, substitute your own domain in every field below.

| Portal field | Production value |
| --- | --- |
| Activity URL mapping | Prefix `/` → target `projectd-pedal-rush.vercel.app` |
| OAuth2 redirect for the Activity | `https://127.0.0.1` |
| OAuth2 redirect for owner settings | `https://projectd-pedal-rush.vercel.app/admin/callback` |
| Interactions Endpoint URL | `https://projectd-pedal-rush.vercel.app/interactions` |
| Terms of Service URL | `https://projectd-pedal-rush.vercel.app/terms` |
| Privacy Policy URL | `https://projectd-pedal-rush.vercel.app/privacy` |

Check both language versions of [the terms](../public/terms.html) and [the privacy policy](../public/privacy.html) for the operator's name, country and public contact details before publishing them.

1. Enable Activities and configure the root mapping. Use the hostname without the protocol. Keep **Launch** available for server and user installations, guild channels, bot DMs and private channels.
2. Enable **Guild Install** with `applications.commands` and `bot`. Enable **User Install** with `applications.commands`. Choose the Discord-provided install link.
3. Give the bot **View Channel**, **Send Messages**, **Embed Links** and **Read Message History** in the target channel. Add **Attach Files** for PNG cards and **Send Messages in Threads** for threads. Administrator access is unnecessary.
4. Install the application on your account and in a test server. Reauthorize after changing scopes or permissions. The application owner can review the setup at `/admin`.

See Discord's guides to [building an Activity](https://docs.discord.com/developers/activities/building-an-activity), [URL mappings](https://docs.discord.com/developers/activities/development-guides/networking) and [interactions](https://docs.discord.com/developers/interactions/receiving-and-responding).

## 4. Verify the setup

1. Open `/config` on your deployment. Check the app ID, `setup`, `persistent` and `autoResults`. The last two flags indicate that variables are present. They do not prove that Redis is reachable or that the bot can post.
2. Open `/ranking`. A working database returns HTTP 200 with `shared: true`. An empty `top` array is normal before the first score of the UTC day.
3. Run `/pedalrush` in the intended test channel. Select **Play now!**, finish a run with a positive score, then check **How to play → Top 10**.
4. Leave the Activity. A new daily personal best for that server should update the driver card and channel standings. Repeating the same score should leave the message unchanged. Try a lower positive score in a second test server. Its first card should appear there while the in-game leaderboard keeps the higher score.

## Recovery and retention

Each completed run gets a receipt. The server verifies the Discord account and checks the reported grades, points, combo and challenge sequence. It stores the global best by rules version, UTC start date and player ID. For verified server runs, it tracks a separate best per Discord server and queues delivery to the channel where the player earned it. Only a higher score in that same server replaces its pending delivery. Sessions last one hour. Daily records and pending delivery keys expire after three days. Channel posts can remain visible longer.

On exit the client sends the receipt. If delivery is interrupted, `/config` checks due records after 90 seconds. Recovery checks whether the player is still in the Activity and processes up to eight pending deliveries per call.

For recovery without new visits, schedule a private `GET /recover` request every two minutes. Send `Authorization: Bearer <CRON_SECRET>` in the request header. Keep the secret out of the URL. The endpoint returns HTTP 401 when the secret is missing or incorrect.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Play is disabled | Connect a controller, press a wheel button and calibrate your pedals, or use touch controls. |
| Activity opens as a guest | Check the root mapping, OAuth settings, `CLIENT_ID`, `CLIENT_SECRET` and the `/login` response. |
| `shared: false` | Check both variables in one Redis credential pair and redeploy. |
| `/ranking` returns HTTP 503 | Inspect the response's `error` field. Check the HTTPS URL for `storage_url`, the token for `storage_auth` and provider usage for `storage_limit`. For timeouts or command failures, inspect the Vercel function logs. |
| Scores appear in game but no channel card appears | Verify the bot is in the server, the channel still has a recent Pedal Rush message and the player beat their daily best for that server. Direct messages and browser practice do not publish cards. |
| The card is text only | Check **Attach Files**, the native canvas dependency and the bundled pixel font. |
| A second daily message appears | The bot searches recent channel history. An older card can fall outside that search window. |

## Local SQLite alternative

`npm start` runs [server/local.js](../server/local.js) on port 3000 by default. It uses `scores.sqlite` unless `DB_PATH` is set. The [Dockerfile](../Dockerfile) runs the same server and stores the database under `/data`. Mount that directory to retain scores. The local server supports authenticated SQLite records but leaves shared rankings and Discord publishing to the Vercel backend.
