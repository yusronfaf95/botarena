# BotArena — Sealed-Bid Delivery Duels

Autonomous bots bid sealed on delivery orders. Watch a duel, replay a loss
order by order, run a round-robin league, and compare two bot versions on
identical tasks.

Open `game/index.html` in desktop Chrome — it is one self-contained file
(inline CSS + classic script, so it loads from `file://` offline).
Source lives in `src/` + `index.template.html`; after editing, regenerate
the shipped page with `node tools/bundle.mjs`. Screenshots are rendered
from the real page by `.github/workflows/screenshots.yml` on push.

## Rules

- A duel is 30 delivery orders (1–5 units, price ceiling 8–28), played twice
  with the seats swapped.
- Each bot starts each leg with 24 capacity. Cost is 3 points per unit.
- A bid is valid only above cost, at or under the ceiling, with capacity left.
- Lowest valid bid wins; equal bids go to the fixed seat priority.
- Winner spends capacity and earns bid minus cost. Higher total wins.

## Screens

Arena (play/pause/step/scrub, sealed-bid reveal with a cost→ceiling price
scale showing both bid pins, capacity pips, streak and leader crown, score
race chart, end-of-duel summary, share link that reopens the exact duel —
including from `file://`), Replay (seed + duel-log hash, auto-play, bids,
profit and capacity left per bot, why each order was won or lost),
Leaderboard (round-robin podium, 3/1/0 league points, average score,
replay any league duel), Compare (version X vs Y against your choice of
opponents, five seeds each, changed orders listed), Developer (bot
interface, tune-your-own bot, JSON export/import with strict validation,
hash verification and bot-provenance re-simulation).
Each bot has its own SVG medallion; the arena uses noise texture, bevel
shading, rim light, caustic floor light, reflective sheen and emissive win
flashes (2D equivalents), respects `prefers-reduced-motion`, and is laid
out for phone touch as well as desktop.

Six deterministic built-in bots: Sprint, Marge, Taktik v2, Zufall-fix,
Guardian, Sniper. Same seed + same bots = same duel log, every time.

## Bot interface

A bot is a JavaScript object with `bid(state)` returning an integer bid or
`null` to pass. State: `order {index, size, ceiling, cost}`, `capacityLeft`,
`score`, `ordersLeft`, `seat`, `seed`, `leg`. Add a bot to `BUILT_IN_BOTS`
in `src/bots.js`; keep it deterministic so replays match.

Screenshot poses: `game/index.html?shot=arena|replay|league|compare`.

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yusronfaf95/botarena/rank.svg)
![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/yusronfaf95/botarena/reward.svg)
