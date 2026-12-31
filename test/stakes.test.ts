import { describe, it, expect, vi, afterEach } from 'vitest';
import stakes from '../src/math/stakes.json';
import { STORAGE_PRESET, reachable, PracticeClient } from '../src/math/practice';
import { autoDecision, lockerOpener, maxBidChoices, nearest, suggestedMax } from '../src/game/stakes';
import { appraiseLocker, generateLocker } from '../src/game/lockerGen';
import { loadStats, netProfit, freshStats } from '../src/core/stats';
import { makeRNG } from '../src/core/rng';

describe('opening bids', () => {
  it('run from $10 to $1,000', () => {
    expect(stakes.chips[0]).toBe(1000);
    expect(stakes.chips.at(-1)).toBe(100000);
    expect(stakes.chipOdds.length).toBe(stakes.chips.length);
  });
  it('every raise amount belongs to exactly one opener, which is how a stateless server knows the ladder', () => {
    for (const reach of reachable(STORAGE_PRESET.steps, STORAGE_PRESET.outbid.length)) {
      const all = stakes.chips.flatMap((c) => reach.map((m) => c * m));
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it('are drawn per locker so the average locker is worth about $75, with some high rollers', () => {
    const r = makeRNG('avg'), c = new PracticeClient(STORAGE_PRESET, () => r.next(), null, 1e12);
    const N = 400000; let sum = 0, high = 0;
    for (let i = 0; i < N; i++) { const o = lockerOpener(stakes.chips, stakes.chipOdds, 1e9, r); sum += o; if (o >= 15000) high++; }
    // raising until won, the price averages 2.34 × the opener and the contents 0.95 × the price
    const H = STORAGE_PRESET.outbid; let reach = 1, mean = 0; [1, 2, 3.5, 5, 7.5, 10.5].forEach((m, k) => { mean += reach * (1 - H[k]) * m; reach *= H[k]; });
    const avg = (sum / N / 100) * mean * 0.95;
    expect(avg).toBeGreaterThan(70); expect(avg).toBeLessThan(85);
    expect(high / N).toBeGreaterThan(0.04); expect(high / N).toBeLessThan(0.06);
    expect(c.stages).toBe(6);
  });
  it('never open above what the player has', () => {
    const r = makeRNG('cap');
    for (let i = 0; i < 2000; i++) expect(lockerOpener(stakes.chips, stakes.chipOdds, 4000, r)).toBeLessThanOrEqual(3500);
    expect(lockerOpener([500, 700], stakes.chipOdds, 1e9, r)).toBeGreaterThan(0); // a server with its own chips
  });
});

describe('auto-bid limit', () => {
  it('offers amounts from the opener to the last possible raise, never above the balance', () => {
    const c = maxBidChoices(3500, 500000, 13);
    expect(c[0]).toBe(3500); expect(c.at(-1)).toBe(45500);
    expect(maxBidChoices(3500, 10000, 13).every((v) => v <= 10000)).toBe(true);
    expect(maxBidChoices(100000, 50000, 13)).toEqual([]);
    expect(maxBidChoices(100000, 5000000, 13).at(-1)).toBe(1300000);
  });
  it('picks the nearest offered limit', () => {
    expect(nearest(maxBidChoices(3500, 500000, 13), suggestedMax(3500))).toBe(15000);
    expect(nearest([], 100)).toBeNull();
  });
  it('bids at the limit, never past it or past the balance', () => {
    expect(autoDecision(10000, 10000, 20000)).toBe('bid');
    expect(autoDecision(10001, 10000, 20000)).toBe('over-max');
    expect(autoDecision(10000, 20000, 9999)).toBe('no-cash');
  });
});

describe('appraising at any stake', () => {
  it('lands on the contents to the cent from $10 to $13,000 lockers', () => {
    const r = makeRNG('hi');
    for (let n = 1; n <= 300; n++) {
      const paid = [10, 35, 82, 300, 1000, 5000, 13000][n % 7];
      const target = n % 11 === 0 ? 0 : Math.round(paid * r.range(0, 7) * 100) / 100;
      const res = appraiseLocker(generateLocker('hi', n), target, paid, r.fork('x' + n));
      expect(res.appraisals.reduce((s, a) => s + Math.round(a.value * 100), 0)).toBe(Math.round(target * 100));
      for (const a of res.appraisals) expect(a.value).toBeGreaterThanOrEqual(0);
    }
  });
  it('spreads a high-stakes locker over its items instead of one huge box', () => {
    let share = 0; const N = 200;
    for (let n = 1; n <= N; n++) { const res = appraiseLocker(generateLocker('sp', n), 2000, 2000, makeRNG('s' + n)); share += Math.max(...res.appraisals.map((a) => a.value)) / res.total; }
    expect(share / N).toBeLessThan(0.65);
  });
});

describe('saved progress', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('tops an old $500-start save up once, and profit ignores starting credits', () => {
    const old: Record<string, unknown> = { ...freshStats('s'), balance: 480, rounds: 3, totalSpent: 40, totalEarned: 20 }; delete old.creditScale;
    let raw = JSON.stringify(old);
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_: string, v: string) => { raw = v; } });
    const a = loadStats(); expect(a.balance).toBe(4980); expect(netProfit(a)).toBe(-20);
    raw = JSON.stringify(a); expect(loadStats().balance).toBe(4980);
  });
});
