/**
 * Stakes: each locker's opening bid, and the player's auto-bid limit. Minor units (cents).
 *
 * Opening chips come from the math server. The auto-bid limit is only a rule for when the
 * game raises on the player's behalf; every raise is still an ordinary bet.
 */
import type { RNG } from '../core/rng';

/**
 * A locker's opening bid: one of the server's chips, mostly small with the odd high roller.
 * `odds` go with our own chip list; any other list gets halving odds from the smallest up.
 * If the drawn chip is more than the player has, the locker opens at the most they can cover.
 */
export function lockerOpener(chips: number[], odds: number[], balance: number, rng: RNG): number {
  const w = odds.length === chips.length ? odds : chips.map((_, i) => 0.5 ** i);
  const drawn = rng.weighted(chips, (c) => w[chips.indexOf(c)]);
  const ok = chips.filter((c) => c <= balance);
  return drawn <= balance || !ok.length ? drawn : Math.max(...ok);
}

/** Round amounts offered as auto-bid limits. */
const NICE = [10, 20, 35, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000].map((d) => d * 100);

/** Limits worth offering for an opener: from the opener itself up to the last possible raise, within the balance. */
export function maxBidChoices(opener: number, balance: number, topMultiple: number): number[] {
  const top = Math.round(opener * topMultiple);
  const cap = Math.min(top, balance);
  if (cap < opener) return [];
  const out = new Set([opener, ...NICE.filter((v) => v > opener && v < cap)]);
  if (top <= balance) out.add(top);
  return [...out].sort((a, b) => a - b);
}

/** The offered limit nearest to `want`. */
export function nearest(choices: number[], want: number): number | null {
  return choices.length ? choices.reduce((b, c) => (Math.abs(c - want) < Math.abs(b - want) ? c : b)) : null;
}

/** A sensible first limit: about five times the opener. */
export const suggestedMax = (opener: number): number => opener * 5;

/** What auto-bid does about the next amount. */
export function autoDecision(ask: number, max: number, balance: number): 'bid' | 'over-max' | 'no-cash' {
  if (ask > max) return 'over-max';
  return ask > balance ? 'no-cash' : 'bid';
}
