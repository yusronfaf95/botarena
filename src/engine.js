// BotArena engine: sealed-bid delivery duels, fully deterministic.
// A duel is 30 delivery orders played twice with the seats swapped (60 rounds).
// Same seed + same bots always produce the exact same duel log and hash.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// mulberry32: tiny seeded PRNG, identical in every browser and in Node.
export function rngFromSeed(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable string hash (FNV-1a, 64-bit via two 32-bit lanes) for duel-log fingerprints.
export function hashString(text) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0xdeadbeef;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const hex = (n) => (n >>> 0).toString(16).padStart(8, '0');
  return (hex(h1) + hex(h2)).slice(0, 12);
}

// The 30 orders of a duel: size 1-5 units, price ceiling 8-28 points,
// always at least 2 points above cost so a profitable bid exists.
export function generateOrders(seed) {
  const rng = rngFromSeed(seed >>> 0);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const cost = size * COST_PER_UNIT;
    let ceiling = 8 + Math.floor(rng() * 21); // 8..28
    if (ceiling < cost + 2) ceiling = Math.min(28, cost + 2 + Math.floor(rng() * 5));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

// A bid counts only above cost, at or under the ceiling, with capacity to carry.
export function isValidBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling && capacityLeft >= order.size;
}

// What a bot sees when it bids: the order, its own remaining capacity and score,
// how many orders remain in the leg, and its seat. Never the rival's bid.
export function visibleState(order, self, ordersLeft, seat, seed, leg) {
  return {
    order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
    capacityLeft: self.capacity,
    score: self.score,
    ordersLeft,
    seat,
    seed,
    leg,
  };
}

// Play one leg: seat0 bot and seat1 bot bid sealed on every order.
// Lowest valid bid wins; equal bids go to seat 0 (fixed seat priority).
export function playLeg(orders, seatBots, seed, leg) {
  const state = [
    { capacity: START_CAPACITY, score: 0, won: 0 },
    { capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const rounds = [];
  for (const order of orders) {
    const capacityBefore = [state[0].capacity, state[1].capacity];
    const bids = seatBots.map((bot, seat) => {
      let raw;
      try {
        raw = bot.bid(visibleState(order, state[seat], ORDERS_PER_LEG - order.index, seat, seed, leg));
      } catch { return null; } // a throwing developer bot passes, duel survives
      return raw === null || raw === undefined || !Number.isFinite(raw) ? null : Math.round(raw);
    });
    const valid = bids.map((bid, seat) => isValidBid(bid, order, state[seat].capacity));
    let winnerSeat = -1;
    if (valid[0] && valid[1]) winnerSeat = bids[0] <= bids[1] ? 0 : 1;
    else if (valid[0]) winnerSeat = 0;
    else if (valid[1]) winnerSeat = 1;
    let profit = 0;
    if (winnerSeat >= 0) {
      profit = bids[winnerSeat] - order.cost;
      state[winnerSeat].capacity -= order.size;
      state[winnerSeat].score += profit;
      state[winnerSeat].won += 1;
    }
    rounds.push({
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids, valid, winnerSeat, profit,
      capacityAfter: [state[0].capacity, state[1].capacity],
      scoreAfter: [state[0].score, state[1].score],
      reason: explainRound(order, bids, valid, winnerSeat, seatBots, capacityBefore),
    });
  }
  return { rounds, final: state };
}

// Plain-English verdict for one order, shown on the replay screen.
export function explainRound(order, bids, valid, winnerSeat, seatBots, capacityBefore = [99, 99]) {
  const name = (seat) => seatBots[seat].name;
  if (winnerSeat < 0) {
    const exhausted = [0, 1].filter((seat) => capacityBefore[seat] < order.size);
    if (exhausted.length === 2) return `Both bots were out of capacity for a ${order.size}-unit order, so it went undelivered.`;
    if (exhausted.length === 1 && bids[1 - exhausted[0]] === null) return `${name(exhausted[0])} had no capacity left and ${name(1 - exhausted[0])} passed, so the order went undelivered.`;
    if (bids[0] === null && bids[1] === null) return 'Both bots passed, so the order went undelivered.';
    return 'No valid bid: every bid was at or under cost, over the ceiling, or beyond remaining capacity.';
  }
  const loser = 1 - winnerSeat;
  const winBid = bids[winnerSeat];
  if (!valid[loser]) {
    if (bids[loser] === null) return capacityBefore[loser] < order.size ? `${name(winnerSeat)} bid ${winBid}; ${name(loser)} had no capacity left, so it went unopposed.` : `${name(winnerSeat)} bid ${winBid} and ${name(loser)} passed, so ${name(winnerSeat)} took it unopposed.`;
    return `${name(loser)}'s bid of ${bids[loser]} was invalid, so ${name(winnerSeat)}'s ${winBid} won by default.`;
  }
  if (bids[0] === bids[1]) return `Both bid ${winBid}; the fixed seat priority gave the order to ${name(winnerSeat)}.`;
  return `${name(winnerSeat)} undercut ${name(loser)} ${winBid} to ${bids[loser]} and kept ${winBid - order.cost} points of margin.`;
}

// A full duel: the same 30 orders twice, seats swapped for the second leg.
// Totals are tracked per bot (not per seat) so the swap is fair.
export function playDuel(botA, botB, seed) {
  seed = seed >>> 0;
  const orders = generateOrders(seed);
  const leg1 = playLeg(orders, [botA, botB], seed, 1);
  const leg2 = playLeg(orders, [botB, botA], seed, 2);
  // Leg 2 seats are [B, A]; flip its per-seat numbers back to per-bot order.
  const flip = (pair) => [pair[1], pair[0]];
  const rounds = [
    ...leg1.rounds.map((r) => ({ ...r, bidsByBot: r.bids, winnerBot: r.winnerSeat, capacityByBot: r.capacityAfter, scoreByBot: r.scoreAfter })),
    ...leg2.rounds.map((r) => ({
      ...r,
      bidsByBot: flip(r.bids),
      winnerBot: r.winnerSeat < 0 ? -1 : 1 - r.winnerSeat,
      capacityByBot: flip(r.capacityAfter),
      scoreByBot: flip(r.scoreAfter),
    })),
  ];
  const totals = [
    leg1.final[0].score + leg2.final[1].score,
    leg1.final[1].score + leg2.final[0].score,
  ];
  const won = [
    leg1.final[0].won + leg2.final[1].won,
    leg1.final[1].won + leg2.final[0].won,
  ];
  const result = totals[0] > totals[1] ? 0 : totals[1] > totals[0] ? 1 : -1;
  const log = {
    app: 'botarena', version: 1, seed,
    bots: [botA.id, botB.id], botNames: [botA.name, botB.name],
    orders, rounds, totals, won, result,
  };
  log.hash = hashString(canonicalLog(log));
  return log;
}

// The hash covers the whole log (every field except the hash itself),
// serialized with sorted keys so import order cannot change it.
export function canonicalLog(log) {
  const { hash, ...rest } = log;
  const stable = (value) => {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
  };
  return stable(rest);
}

// Strict structural + consistency validation for an imported duel log.
// Returns null when valid, else a short reason. The hash check alone is not
// enough: a forged log can carry a matching hash, so every round is
// re-derived (valid bids, winner, profit, capacity, leg scores, totals)
// and must agree with what the log claims.
export function validateDuelLog(log) {
  const bad = (why) => why;
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const pair = (v, check) => Array.isArray(v) && v.length === 2 && v.every(check);
  if (!log || typeof log !== 'object' || Array.isArray(log)) return bad('not a duel log object');
  const allowedKeys = ['app', 'version', 'seed', 'bots', 'botNames', 'orders', 'rounds', 'totals', 'won', 'result', 'hash'];
  if (Object.keys(log).some((k) => !allowedKeys.includes(k))) return bad('log has unexpected fields');
  if (log.app !== 'botarena' || log.version !== 1) return bad('not a BotArena v1 duel log');
  if (!isInt(log.seed, 0, 0xffffffff)) return bad('seed must be an unsigned 32-bit integer');
  if (!/^[0-9a-f]{12}$/.test(log.hash || '')) return bad('hash must be 12 hex characters');
  const slug = /^[a-z0-9][a-z0-9-]{0,40}$/;
  if (!pair(log.bots, (id) => typeof id === 'string' && slug.test(id))) return bad('bot ids must be slugs');
  if (log.bots[0] === log.bots[1]) return bad('bot ids must differ');
  if (!pair(log.botNames, (n) => typeof n === 'string' && n.length >= 1 && n.length <= 40
    && !/[\u0000-\u001f\u007f<>]/.test(n))) return bad('bot names must be short plain text');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_LEG) return bad('orders must list 30 orders');
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const o = log.orders[i];
    if (!o || Object.keys(o).sort().join() !== 'ceiling,cost,index,size'
      || o.index !== i || !isInt(o.size, 1, 5) || !isInt(o.ceiling, 8, 28)
      || o.cost !== o.size * COST_PER_UNIT) return bad(`order ${i + 1} is malformed`);
  }
  // The orders must be exactly the ones the claimed seed generates —
  // otherwise a relabelled log would display a "verified" false seed.
  if (JSON.stringify(log.orders) !== JSON.stringify(generateOrders(log.seed))) {
    return bad('orders do not match the claimed seed');
  }
  if (!Array.isArray(log.rounds) || log.rounds.length !== ORDERS_PER_LEG * 2) return bad('rounds must list 60 rounds');
  const bidOk = (b) => b === null || isInt(b, 0, 999);
  const totals = [0, 0], won = [0, 0];
  let capacity = [START_CAPACITY, START_CAPACITY], legScore = [0, 0];
  for (let k = 0; k < log.rounds.length; k++) {
    const r = log.rounds[k];
    const leg = k < ORDERS_PER_LEG ? 1 : 2, index = k % ORDERS_PER_LEG;
    const order = log.orders[index];
    if (k === ORDERS_PER_LEG) { capacity = [START_CAPACITY, START_CAPACITY]; legScore = [0, 0]; }
    const capacityBefore = [...capacity];
    if (!r || Object.keys(r).sort().join() !== 'bids,bidsByBot,capacityAfter,capacityByBot,ceiling,cost,index,leg,profit,reason,scoreAfter,scoreByBot,size,valid,winnerBot,winnerSeat'
      || r.leg !== leg || r.index !== index || r.size !== order.size
      || r.ceiling !== order.ceiling || r.cost !== order.cost) return bad(`round ${k + 1} does not match its order`);
    if (!pair(r.bids, bidOk) || !pair(r.bidsByBot, bidOk) || !pair(r.valid, (v) => typeof v === 'boolean')
      || !isInt(r.winnerSeat, -1, 1) || !isInt(r.winnerBot, -1, 1) || !isInt(r.profit, 0, 999)
      || !pair(r.capacityAfter, (v) => isInt(v, 0, START_CAPACITY))
      || !pair(r.capacityByBot, (v) => isInt(v, 0, START_CAPACITY))
      || !pair(r.scoreAfter, (v) => isInt(v, 0, 9999))
      || !pair(r.scoreByBot, (v) => isInt(v, 0, 9999))
      || typeof r.reason !== 'string' || r.reason.length < 1 || r.reason.length > 300) {
      return bad(`round ${k + 1} has malformed fields`);
    }
    // Per-seat arrays flip back to per-bot order on leg 2.
    const flip = (p) => (leg === 1 ? p : [p[1], p[0]]);
    if (JSON.stringify(flip(r.bids)) !== JSON.stringify(r.bidsByBot)
      || JSON.stringify(flip(r.capacityAfter)) !== JSON.stringify(r.capacityByBot)
      || JSON.stringify(flip(r.scoreAfter)) !== JSON.stringify(r.scoreByBot)
      || r.winnerBot !== (r.winnerSeat < 0 ? -1 : leg === 1 ? r.winnerSeat : 1 - r.winnerSeat)) {
      return bad(`round ${k + 1} seat/bot views disagree`);
    }
    // Re-derive the round from bids + capacity before it.
    const validByBot = r.bidsByBot.map((bid, i) => isValidBid(bid, order, capacity[i]));
    if (JSON.stringify(flip(r.valid)) !== JSON.stringify(validByBot)) return bad(`round ${k + 1} valid flags are wrong`);
    let winnerBot = -1;
    if (validByBot[0] && validByBot[1]) {
      // Equal bids go to seat 0: bot 0 on leg 1, bot 1 on leg 2.
      winnerBot = r.bidsByBot[0] === r.bidsByBot[1] ? (leg === 1 ? 0 : 1)
        : r.bidsByBot[0] < r.bidsByBot[1] ? 0 : 1;
    } else if (validByBot[0]) winnerBot = 0;
    else if (validByBot[1]) winnerBot = 1;
    const profit = winnerBot >= 0 ? r.bidsByBot[winnerBot] - order.cost : 0;
    if (r.winnerBot !== winnerBot || r.profit !== profit) return bad(`round ${k + 1} winner/profit is wrong`);
    if (winnerBot >= 0) {
      capacity[winnerBot] -= order.size;
      legScore[winnerBot] += profit;
      totals[winnerBot] += profit;
      won[winnerBot]++;
    }
    if (JSON.stringify(r.capacityByBot) !== JSON.stringify(capacity)
      || JSON.stringify(r.scoreByBot) !== JSON.stringify(legScore)) {
      return bad(`round ${k + 1} capacity/score progression is wrong`);
    }
    // The explanation must be the one the engine itself would write.
    const seatNames = leg === 1 ? log.botNames : [log.botNames[1], log.botNames[0]];
    const expectedReason = explainRound(order, r.bids, r.valid, r.winnerSeat,
      seatNames.map((name) => ({ name })), flip(capacityBefore));
    if (r.reason !== expectedReason) return bad(`round ${k + 1} explanation is forged`);
  }
  if (!pair(log.totals, (v) => isInt(v, 0, 9999)) || JSON.stringify(log.totals) !== JSON.stringify(totals)) {
    return bad('totals do not match the rounds');
  }
  if (!pair(log.won, (v) => isInt(v, 0, 60)) || JSON.stringify(log.won) !== JSON.stringify(won)) {
    return bad('orders-won counts do not match the rounds');
  }
  const result = totals[0] > totals[1] ? 0 : totals[1] > totals[0] ? 1 : -1;
  if (log.result !== result) return bad('result does not match the totals');
  return null;
}

// Round-robin league: every pair duels twice (both starting-seat orders,
// different seeds), 3 league points per win, 1 per draw.
export function playLeague(bots, baseSeed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, ordersWon: 0,
  }]));
  const duels = [];
  let n = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const swapped of [false, true]) {
        const [a, b] = swapped ? [bots[j], bots[i]] : [bots[i], bots[j]];
        const log = playDuel(a, b, baseSeed + n * 7919);
        n++;
        duels.push(log);
        const rowA = table.get(a.id), rowB = table.get(b.id);
        rowA.played++; rowB.played++;
        rowA.scoreSum += log.totals[0]; rowB.scoreSum += log.totals[1];
        rowA.ordersWon += log.won[0]; rowB.ordersWon += log.won[1];
        if (log.result === 0) { rowA.wins++; rowB.losses++; rowA.points += 3; }
        else if (log.result === 1) { rowB.wins++; rowA.losses++; rowB.points += 3; }
        else { rowA.draws++; rowB.draws++; rowA.points += 1; rowB.points += 1; }
      }
    }
  }
  const rows = [...table.values()].sort((x, y) =>
    y.points - x.points || y.wins - x.wins || y.scoreSum - x.scoreSum || x.bot.name.localeCompare(y.bot.name));
  return { rows, duels };
}

// Version comparison: X and Y each face the same opponents on the same seeds.
// seeds[oi] may be one seed or an array of seeds per opponent (multi-seed
// averaging, so the verdict does not rest on a single duel per opponent).
// Returns per-opponent totals plus every order whose winner or profit changed.
export function compareVersions(botX, botY, opponents, seeds) {
  const matches = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0;
  opponents.forEach((opponent, oi) => {
    const seedList = Array.isArray(seeds[oi]) ? seeds[oi] : [seeds[oi % seeds.length]];
    const match = {
      opponent, seed: seedList[0], seeds: seedList,
      xScore: 0, yScore: 0, oppVsX: 0, oppVsY: 0, xWins: 0, yWins: 0,
    };
    for (const seed of seedList) {
    const duelX = playDuel(botX, opponent, seed);
    const duelY = playDuel(botY, opponent, seed);
    totalX += duelX.totals[0];
    totalY += duelY.totals[0];
    match.xScore += duelX.totals[0]; match.yScore += duelY.totals[0];
    match.oppVsX += duelX.totals[1]; match.oppVsY += duelY.totals[1];
    if (duelX.result === 0) match.xWins++;
    if (duelY.result === 0) match.yWins++;
    duelX.rounds.forEach((rx, k) => {
      const ry = duelY.rounds[k];
      const xTook = rx.winnerBot === 0, yTook = ry.winnerBot === 0;
      const oppProfitX = rx.winnerBot === 1 ? rx.profit : 0, oppProfitY = ry.winnerBot === 1 ? ry.profit : 0;
      if (xTook !== yTook || (xTook && rx.profit !== ry.profit) || oppProfitX !== oppProfitY) {
        changedOrders.push({
          opponent: opponent.name, leg: rx.leg, index: rx.index,
          size: rx.size, ceiling: rx.ceiling,
          xBid: rx.bidsByBot[0], yBid: ry.bidsByBot[0], oppBidX: rx.bidsByBot[1], oppBidY: ry.bidsByBot[1],
          xProfit: xTook ? rx.profit : 0, yProfit: yTook ? ry.profit : 0, seed,
        });
      }
    });
    }
    matches.push(match);
  });
  return { matches, changedOrders, totalX, totalY, diff: totalY - totalX };
}
