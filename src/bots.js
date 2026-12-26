// Built-in bots. A bot is a plain object with bid(state) -> integer bid or null (pass).
// Every bot is deterministic: same visible state, same bid, every run.

import { rngFromSeed, hashString } from './engine.js';

const clampBid = (bid, state) => {
  const { cost, ceiling, size } = state.order;
  if (state.capacityLeft < size) return null;
  const value = Math.round(bid);
  if (value <= cost) return cost + 1 <= ceiling ? cost + 1 : null;
  return Math.min(value, ceiling);
};

// Sprint: bids low to win volume, but size-aware so it keeps real margin:
// small orders are cheap to carry, so it can pay up for them; big orders
// eat capacity, so it only takes them cheap. Tuned over 160 simulated
// leagues to sit mid-table (~16 pts/league, ~53% duel wins) instead of
// burning capacity early for near-zero profit.
export const sprint = {
  id: 'sprint', icon: '⚡', name: 'Sprint', tagline: 'Fast, selective volume',
  color: '#ffb454',
  bid(state) {
    const { cost, ceiling, size } = state.order;
    if (state.capacityLeft < size) return null;
    if (ceiling - cost < 5 && state.ordersLeft > 8) return null; // skip thin orders
    if (size >= 4 && ceiling - cost < 8 && state.ordersLeft > 6) return null;
    const share = 0.3 + (size <= 2 ? 0.08 : size >= 4 ? -0.06 : 0);
    return clampBid(cost + 1 + (ceiling - cost) * share, state);
  },
};

// Marge: bids for a fat margin and happily lets cheap orders go.
export const marge = {
  id: 'marge', icon: '◈', name: 'Marge', tagline: 'Bids for margin',
  color: '#4dd8c3',
  bid(state) {
    const { cost, ceiling } = state.order;
    const target = cost + (ceiling - cost) * 0.68;
    if (ceiling - cost < 4) return null; // not enough margin on the table
    return clampBid(target, state);
  },
};

// Taktik: adapts to remaining capacity versus orders left. Capacity-rich
// late in the leg means bid low; capacity-poor means protect what is left.
export function makeTaktik(version = 2) {
  return {
    id: `taktik-v${version}`, icon: '♞', name: `Taktik v${version}`,
    tagline: version === 2 ? 'Adaptive, tuned' : 'Adaptive, first cut',
    color: '#7aa8ff',
    bid(state) {
      const { cost, ceiling, size } = state.order;
      if (state.capacityLeft < size) return null;
      const pressure = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
      const slack = ceiling - cost;
      let share;
      if (version === 1) {
        share = pressure > 1.4 ? 0.3 : pressure > 0.8 ? 0.5 : 0.7;
      } else {
        // v2: capacity is scarce, so hold margin while orders remain,
        // skip thin orders, then spend surplus hard near the end.
        if (slack < 4 && state.ordersLeft > 6) return null;
        share = 1.02 - Math.min(0.55, pressure * 0.32) - (size >= 4 ? 0.06 : 0);
        if (state.ordersLeft <= 4 && state.capacityLeft >= size * 2) share -= 0.35;
      }
      return clampBid(cost + slack * Math.max(0.08, share), state);
    },
  };
}

// Zufall-fix: seeded pseudo-random. The seed mixes duel seed, leg and order
// index, so its bids replay exactly and never depend on call order.
export const zufall = {
  id: 'zufall-fix', icon: '🎲', name: 'Zufall-fix', tagline: 'Seeded chaos',
  color: '#ff7ab6',
  bid(state) {
    const { cost, ceiling } = state.order;
    const mix = parseInt(hashString(`${state.seed}:${state.leg}:${state.order.index}:${state.seat}:zufall`).slice(0, 8), 16);
    const rng = rngFromSeed(mix);
    if (rng() < 0.03) return null;
    if (ceiling - cost < 5 && state.ordersLeft > 6) return null; // skip thin orders
    return clampBid(cost + (ceiling - cost) * (0.42 + rng() * 0.32), state);
  },
};

// Guardian: guards capacity for high-value orders, passes on thin ones.
// Shares tuned with the whole field (see balance test): at 0.35/0.55 it
// won ~73% of duels and 61% of leagues; 0.22/0.44 keeps it mid-table.
export const guardian = {
  id: 'guardian', icon: '🛡', name: 'Guardian', tagline: 'Saves capacity for value',
  color: '#b6e36b',
  bid(state) {
    const { cost, ceiling, size } = state.order;
    const valuePerUnit = (ceiling - cost) / size;
    if (valuePerUnit < 1.6 && state.ordersLeft > 6) return null;
    const share = valuePerUnit > 3 ? 0.22 : 0.44;
    return clampBid(cost + (ceiling - cost) * share, state);
  },
};

// Sniper: only strikes when the ceiling leaves real profit, then bids sharp.
export const sniper = {
  id: 'sniper', icon: '◎', name: 'Sniper', tagline: 'Waits, then strikes sharp',
  color: '#c792ff',
  bid(state) {
    const { cost, ceiling, size } = state.order;
    if (ceiling - cost < 6 && state.ordersLeft > 5) return null;
    if (size >= 5 && ceiling - cost < 9) return null;
    return clampBid(cost + Math.max(2, (ceiling - cost) * 0.35), state);
  },
};

// A parametric bot built from the Developer page sliders. No eval, no code
// injection: three numbers in, a deterministic strategy out.
export function makeCustomBot({ name = 'Custom', aggression = 50, reserve = 20, minMargin = 3 } = {}) {
  return {
    id: `custom-a${aggression}-r${reserve}-m${minMargin}`, name, tagline: 'Your tuned bot', color: '#ffd166', icon: '✦',
    bid(state) {
      const { cost, ceiling, size } = state.order;
      if (state.capacityLeft < size) return null;
      if (ceiling - cost < minMargin && state.ordersLeft > 4) return null;
      if (state.capacityLeft - size < reserve / 10 && state.ordersLeft > 8 && ceiling - cost < 8) return null;
      const share = 0.85 - (aggression / 100) * 0.7;
      return clampBid(cost + (ceiling - cost) * share, state);
    },
  };
}

export const BUILT_IN_BOTS = [sprint, marge, makeTaktik(2), zufall, guardian, sniper];
export const VERSIONED_BOTS = [makeTaktik(1), makeTaktik(2)];
