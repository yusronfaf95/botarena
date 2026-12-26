// Run: node --test tests/engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playDuel, playLeague, compareVersions, canonicalLog, hashString, generateOrders, validateDuelLog } from '../src/engine.js';
import { BUILT_IN_BOTS, makeTaktik, makeCustomBot, sprint, marge, guardian } from '../src/bots.js';

test('orders obey the brief', () => {
  for (let seed = 0; seed < 500; seed++) {
    for (const o of generateOrders(seed)) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
      assert.equal(o.cost, o.size * 3);
    }
  }
});

test('duels are deterministic and hash covers the whole log', () => {
  const a = playDuel(BUILT_IN_BOTS[0], BUILT_IN_BOTS[2], 20261228);
  const b = playDuel(BUILT_IN_BOTS[0], BUILT_IN_BOTS[2], 20261228);
  assert.equal(a.hash, b.hash);
  assert.equal(a.rounds.length, 60);
  const tampered = JSON.parse(JSON.stringify(a));
  tampered.rounds[0].reason = 'forged';
  assert.notEqual(hashString(canonicalLog(tampered)), a.hash);
});

test('winner, capacity and profit invariants hold', () => {
  for (let s = 0; s < 100; s++) {
    const d = playDuel(BUILT_IN_BOTS[s % 6], BUILT_IN_BOTS[(s + 3) % 6], s * 17 + 1);
    for (const r of d.rounds) {
      assert.ok(r.capacityByBot.every((c) => c >= 0 && c <= 24));
      if (r.winnerBot >= 0) {
        const bid = r.bidsByBot[r.winnerBot];
        assert.ok(bid > r.cost && bid <= r.ceiling);
        assert.equal(r.profit, bid - r.cost);
      }
    }
  }
});

test('league and compare run; custom bot id encodes its parameters', () => {
  const { rows, duels } = playLeague(BUILT_IN_BOTS, 777);
  assert.equal(duels.length, 30);
  assert.ok(rows.every((r) => r.played === 10 && r.points === r.wins * 3 + r.draws));
  const c = compareVersions(makeTaktik(1), makeTaktik(2), [sprint, marge, guardian], [2026, 2127, 2228]);
  assert.ok(c.diff > 0, `expected v2 ahead, got ${c.diff}`);
  assert.equal(makeCustomBot({ aggression: 10, reserve: 5, minMargin: 2 }).id, 'custom-a10-r5-m2');
});

test('import validation accepts real logs and rejects forged ones', () => {
  const log = playDuel(BUILT_IN_BOTS[0], BUILT_IN_BOTS[4], 4242);
  assert.equal(validateDuelLog(log), null);
  // Forged totals with a correctly recomputed hash still fail consistency.
  const forged = JSON.parse(JSON.stringify(log));
  forged.totals = [999, 0]; forged.result = 0;
  forged.hash = hashString(canonicalLog(forged));
  assert.match(validateDuelLog(forged), /totals/);
  const cap = JSON.parse(JSON.stringify(log));
  cap.rounds[5].capacityByBot = [24, 24];
  cap.hash = hashString(canonicalLog(cap));
  assert.notEqual(validateDuelLog(cap), null);
  const evil = JSON.parse(JSON.stringify(log));
  evil.botNames = ['<img src=x onerror=alert(1)>'.padEnd(41, 'x'), 'B'];
  assert.notEqual(validateDuelLog(evil), null);
  assert.notEqual(validateDuelLog(null), null);
  assert.notEqual(validateDuelLog({ app: 'botarena' }), null);
});

test('Sprint is balanced: competitive but not dominant over many leagues', () => {
  let pts = 0, wins = 0, played = 0;
  const N = 60;
  for (let s = 0; s < N; s++) {
    const { rows } = playLeague(BUILT_IN_BOTS, 1000 + s * 131);
    const r = rows.find((row) => row.bot.id === 'sprint');
    pts += r.points; wins += r.wins; played += r.played;
  }
  const avgPts = pts / N, winRate = wins / played;
  assert.ok(avgPts > 12 && avgPts < 20, `Sprint avg league pts ${avgPts}`);
  assert.ok(winRate > 0.4 && winRate < 0.65, `Sprint win rate ${winRate}`);
});

test('import validation rejects relabelled seed and forged explanations', () => {
  const log = playDuel(BUILT_IN_BOTS[1], BUILT_IN_BOTS[3], 999);
  const relabelled = JSON.parse(JSON.stringify(log));
  relabelled.seed = 4242;
  relabelled.hash = hashString(canonicalLog(relabelled));
  assert.match(validateDuelLog(relabelled), /seed/);
  const forgedReason = JSON.parse(JSON.stringify(log));
  forgedReason.rounds[0].reason = 'Trust me, this bot cheated.';
  forgedReason.hash = hashString(canonicalLog(forgedReason));
  assert.match(validateDuelLog(forgedReason), /explanation/);
});

test('whole field is balanced: no dominant or hopeless bot', () => {
  const agg = new Map(BUILT_IN_BOTS.map((b) => [b.id, { pts: 0, champ: 0, last: 0 }]));
  const N = 80;
  for (let s = 0; s < N; s++) {
    const { rows } = playLeague(BUILT_IN_BOTS, 5000 + s * 97);
    rows.forEach((r, i) => {
      const a = agg.get(r.bot.id);
      a.pts += r.points;
      if (i === 0) a.champ++;
      if (i === rows.length - 1) a.last++;
    });
  }
  for (const [id, a] of agg) {
    const avg = a.pts / N;
    assert.ok(avg > 10 && avg < 20, `${id} avg league pts ${avg}`);
    assert.ok(a.champ / N < 0.45, `${id} champion share ${a.champ}/${N}`);
    assert.ok(a.last / N < 0.45, `${id} last share ${a.last}/${N}`);
  }
});

test('provenance: relabelling a fabricated log as built-in bots fails re-simulation', () => {
  const fabricated = playDuel(makeCustomBot({ aggression: 90, reserve: 0, minMargin: 1 }),
    makeCustomBot({ aggression: 0, reserve: 90, minMargin: 12 }), 31337);
  const relabelled = JSON.parse(JSON.stringify(fabricated));
  relabelled.bots = ['sprint', 'marge'];
  relabelled.botNames = ['Sprint', 'Marge'];
  relabelled.rounds.forEach((r) => { r.reason = r.reason.replace(/Custom/g, 'Sprint'); });
  relabelled.hash = hashString(canonicalLog(relabelled));
  // Internal consistency may pass, but the named bots do not reproduce it.
  const genuine = playDuel(sprint, marge, 31337);
  assert.notEqual(genuine.hash, relabelled.hash);
});

test('compare multi-seed averaging aggregates per opponent', () => {
  const c = compareVersions(makeTaktik(1), makeTaktik(2), [sprint, guardian],
    [[2026, 2127, 2228, 2329, 2430], [3026, 3127, 3228, 3329, 3430]]);
  assert.equal(c.matches.length, 2);
  assert.equal(c.matches[0].seeds.length, 5);
  assert.equal(c.totalY - c.totalX, c.diff);
  assert.ok(c.changedOrders.every((o) => Number.isInteger(o.seed)));
});
