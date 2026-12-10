# pumpfun-telegram-alerts

A Telegram bot that posts new pump.fun and PumpSwap coins that pass your filters: market cap, holders, top 10 share, dev, snipers and bundles. Base new pairs are optional.

Built on the [Monolith API](https://ketos-theta.vercel.app/docs.html). No dependencies, Node 20 or newer.

**[Get a free Monolith key](https://ketos-theta.vercel.app/monolith.html)** (works on Free; `DEEP_CHECK=1` needs Builder)

## Setup

```sh
git clone https://github.com/fatassmachine-cell/pumpfun-telegram-alerts && cd pumpfun-telegram-alerts
cp .env.example .env        # paste MONOLITH_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
node index.js               # or: node index.js --dry-run  to print alerts instead of sending
```

To get the Telegram values: create a bot with [@BotFather](https://t.me/BotFather) for the token, add the bot to your group, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` after posting a message in the group to read the chat id (group ids start with `-`).

## Example

`node index.js --dry-run` prints each message as it would be sent (Telegram HTML):

```
Watching solana via https://gw.mantascan.app every 10s (dry run: printing, not sending)
Filters: age<=30m mcap>=$10000 liq>=$5000 holders>=20 top10<=30% dev<=10% snipers<=10% bundles<=20% +deep check

--- telegram message (dry run) ---
<b>fartball</b> fartball  |  solana pumpswap (graduated)
MC $33.8K  Liq $10.1K  Vol 1h $68.5K  Age 14 min
Holders 302  Top10 25.0%  Dev 0.0%  Snipers <0.1%  Bundles 0.0%
Risk <b>low</b>: Dev sold everything
<code>Acvo6Qkx22kAn6eCMkADoeodkgq4hKyTUvpxJibfpump</code>
<a href="https://solscan.io/token/Acvo6Qkx22kAn6eCMkADoeodkgq4hKyTUvpxJibfpump">explorer</a>  <a href="https://pump.fun/coin/Acvo6Qkx22kAn6eCMkADoeodkgq4hKyTUvpxJibfpump">pump.fun</a>  <a href="https://dexscreener.com/solana/Acvo6Qkx22kAn6eCMkADoeodkgq4hKyTUvpxJibfpump">chart</a>

--- telegram message (dry run) ---
<b>maxing</b> maxing  |  solana pump (curve 82%)
MC $10.8K  Liq $5.5K  Vol 1h $45.6K  Age 6 min
Holders 246  Top10 25.9%  Dev 0.0%  Snipers 0.0%  Bundles 0.0%
Risk <b>medium</b>: 23.3% bought in the launch block (4 wallets); Dev sold everything
<code>9RMfZZYQyibWZoHa7WkLwUWNbKNu3SoSH7VGYzepump</code>
<a href="https://solscan.io/token/9RMfZZYQyibWZoHa7WkLwUWNbKNu3SoSH7VGYzepump">explorer</a>  <a href="https://pump.fun/coin/9RMfZZYQyibWZoHa7WkLwUWNbKNu3SoSH7VGYzepump">pump.fun</a>  <a href="https://dexscreener.com/solana/9RMfZZYQyibWZoHa7WkLwUWNbKNu3SoSH7VGYzepump">chart</a>
```

In Telegram that shows as the ticker in bold, three lines of numbers, the mint in monospace and three links. The `Risk` line appears only with `DEEP_CHECK=1`.

## Config

Set these in `.env`. Leave a filter empty (`MAX_DEV_PCT=`) to turn it off.

| Variable | Default | Meaning |
| --- | --- | --- |
| `MONOLITH_KEY` | | Your key (`mk_...`) |
| `MONOLITH_URL` | `https://gw.mantascan.app` | API base URL |
| `TELEGRAM_BOT_TOKEN` | | From @BotFather |
| `TELEGRAM_CHAT_ID` | | Chat or group to post in |
| `CHAINS` | `solana` | `solana`, or `solana,base` to add new Base pairs |
| `VENUES` | `pump,pumpswap` | Solana venues: `pump`, `pumpswap`, `launchlab`, `meteora-dbc` |
| `POLL_SECONDS` | `10` | How often to ask |
| `MAX_AGE_MIN` | `30` | Only coins younger than this |
| `MIN_MCAP` | `10000` | Market cap in USD |
| `MIN_LIQUIDITY` | | Liquidity in USD (useful on Base) |
| `MIN_HOLDERS` | `20` | Solana only |
| `MAX_TOP10_PCT` | `30` | Share held by the top 10 wallets |
| `MAX_DEV_PCT` | `10` | Share the creator still holds |
| `MAX_SNIPER_PCT` | `10` | Share snipers still hold |
| `MAX_BUNDLE_PCT` | `20` | Share launch-block bundles still hold |
| `DEEP_CHECK` | `0` | `1` adds the full security report's risk and flags to each alert |
| `SKIP_HIGH_RISK` | `1` | With `DEEP_CHECK=1`, drop coins rated high risk |
| `MAX_ALERTS_ON_START` | `5` | Cap on alerts from the first poll |
| `DRY_RUN` | `0` | `1` is the same as `--dry-run` |

## How it works

Every `POLL_SECONDS` the bot calls

```
GET /market/memecoins?chain=solana&sort=new&venue=pump,pumpswap&age_max=30&mcap_min=10000
    &holders_min=20&top10_max=30&dev_max=10&snipers_max=10&bundle_max=20
```

Monolith applies the filters on its side, so only matching coins come back. A coin whose safety numbers are not known yet (the first seconds after launch) is left out and shows up on a later poll once they are. Each coin is posted once.

With `DEEP_CHECK=1` each match also gets `GET /market/security/solana/<mint>`, which is part of plans with safety data. If your plan does not include it, the bot logs that once and carries on without it. Safety filters apply to Solana only; for Base the bot filters on age, market cap and liquidity.

Monolith also has a websocket at `/stream` that pushes each `launch` the moment it is decoded. This bot polls instead because a launch is a few seconds old before its holder numbers mean anything, and polling needs no websocket library on Node 20.

## License

MIT
