/**
 * @file hlc.test.ts
 * @description Pins the clock's wire form, order and steps with recorded outputs: changing any of these would reorder or misread every stored and queued change. Also the node id under the app's key and the module-wide clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HybridLogicalClock, compareHLC, deserializeHLC, deviceClock, deviceNodeId, isHLCGreater, maxHLC, serializeHLC, type HLCTimestamp } from './hlc';

const STAMPS: HLCTimestamp[] = [
  { ts: 0, counter: 0, node: '' },
  { ts: 1704067200000, counter: 42, node: 'abc123' },
  { ts: 1704067200000, counter: 0, node: 'node-b' },
  { ts: 9, counter: 999999, node: 'z' },
  { ts: 1704067200001, counter: 1, node: 'a:b' },
  { ts: 999999999999999, counter: 1, node: 'Ä' },
];

afterEach(() => vi.restoreAllMocks());

describe('wire form', () => {
  it('serializes as both apps did', () => {
    expect(STAMPS.map(serializeHLC)).toEqual([
      '000000000000000:000000:',
      '001704067200000:000042:abc123',
      '001704067200000:000000:node-b',
      '000000000000009:999999:z',
      '001704067200001:000001:a:b',
      '999999999999999:000001:Ä',
    ]);
  });

  it('reads back as Drift did (a node with a colon keeps only its first part; missing parts are 0 or NaN)', () => {
    expect(deserializeHLC('001704067200000:000042:abc123')).toEqual({ ts: 1704067200000, counter: 42, node: 'abc123' });
    expect(deserializeHLC('001704067200001:000001:a:b')).toEqual({ ts: 1704067200001, counter: 1, node: 'a' });
    expect(deserializeHLC('1:2')).toEqual({ ts: 1, counter: 2, node: '' });
    expect(deserializeHLC('')).toEqual({ ts: NaN, counter: 0, node: '' });
    expect(deserializeHLC('x:y:z')).toEqual({ ts: NaN, counter: NaN, node: 'z' });
    for (const stamp of STAMPS.filter((s) => !s.node.includes(':'))) expect(deserializeHLC(serializeHLC(stamp))).toEqual(stamp);
  });

  it('sorts as strings the way the timestamps sort', () => {
    const byString = STAMPS.map(serializeHLC).sort();
    const byClock = [...STAMPS].sort(compareHLC).map(serializeHLC);
    expect(byClock).toEqual(['000000000000000:000000:', '000000000000009:999999:z', '001704067200000:000000:node-b', '001704067200000:000042:abc123', '001704067200001:000001:a:b', '999999999999999:000001:Ä']);
    expect(byString).toEqual(byClock);
  });
});

describe('order', () => {
  it('compares wall clock, then counter, then node by localeCompare', () => {
    expect(compareHLC({ ts: 1, counter: 9, node: 'z' }, { ts: 2, counter: 0, node: 'a' })).toBeLessThan(0);
    expect(compareHLC({ ts: 2, counter: 1, node: 'z' }, { ts: 2, counter: 2, node: 'a' })).toBeLessThan(0);
    expect(compareHLC({ ts: 2, counter: 2, node: 'b' }, { ts: 2, counter: 2, node: 'a' })).toBeGreaterThan(0);
    expect(compareHLC({ ts: 2, counter: 2, node: 'a' }, { ts: 2, counter: 2, node: 'a' })).toBe(0);
    const nodes = ['a', 'B', 'b', 'A', 'ä', 'aa', '0', 'Z', 'node-1', 'node_1', '', 'é', 'e'];
    const sorted = [...nodes].sort((a, b) => compareHLC({ ts: 1, counter: 1, node: a }, { ts: 1, counter: 1, node: b }));
    expect(sorted).toEqual(['', '0', 'a', 'A', 'ä', 'aa', 'b', 'B', 'e', 'é', 'node_1', 'node-1', 'Z']);
  });

  it('isHLCGreater and maxHLC (the first on a tie)', () => {
    const a = { ts: 5, counter: 1, node: 'a' };
    const b = { ts: 5, counter: 2, node: 'a' };
    const a2 = { ...a };
    expect(isHLCGreater(b, a)).toBe(true);
    expect(isHLCGreater(a, a2)).toBe(false);
    expect(maxHLC(a, b)).toBe(b);
    expect(maxHLC(a, a2)).toBe(a);
  });
});

describe('HybridLogicalClock', () => {
  let now = 0;
  beforeEach(() => {
    now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });

  it('ticks, receives and restores as Drift did', () => {
    const c = new HybridLogicalClock('dev1');
    const out: unknown[] = [c.tick(), c.tick(), c.tick()];
    now = 1005;
    out.push(c.tick(), c.tick());
    now = 900; // the wall clock jumps back
    out.push(c.tick(), c.tick());
    out.push(c.receive({ ts: 1005, counter: 7, node: 'x' }), c.receive({ ts: 2000, counter: 3, node: 'x' }), c.receive({ ts: 10, counter: 3, node: 'x' }));
    now = 5000;
    out.push(c.receive({ ts: 10, counter: 3, node: 'x' }));
    c.restore({ ts: 9000, counter: 4 });
    out.push(c.export(), c.tick());
    c.restore({ ts: 10, counter: 4 });
    out.push(c.export(), c.tick(), c.now());
    const t = (ts: number, counter: number) => ({ ts, counter, node: 'dev1' });
    expect(out).toEqual([
      t(1000, 1), t(1000, 2), t(1000, 3),
      t(1005, 0), t(1005, 1),
      t(1005, 2), t(1005, 3),
      t(1005, 8), t(2000, 4), t(2000, 5),
      t(5000, 0),
      { ts: 9000, counter: 4, nodeId: 'dev1' }, t(9000, 5),
      { ts: 5000, counter: 0, nodeId: 'dev1' }, t(5000, 1), t(5000, 1),
    ]);
    expect(c.getNodeId()).toBe('dev1');
  });

  it('ticks and restores as Harbour did (Harbour never receives)', () => {
    const c = new HybridLogicalClock('dev1');
    const out: unknown[] = [c.tick(), c.tick(), c.tick()];
    now = 1005;
    out.push(c.tick(), c.tick());
    now = 900;
    out.push(c.tick(), c.tick());
    c.restore({ ts: 9000, counter: 4 });
    out.push(c.export(), c.tick());
    c.restore({ ts: 10, counter: 4 });
    out.push(c.export(), c.tick());
    const t = (ts: number, counter: number) => ({ ts, counter, node: 'dev1' });
    expect(out).toEqual([t(1000, 1), t(1000, 2), t(1000, 3), t(1005, 0), t(1005, 1), t(1005, 2), t(1005, 3), { ts: 9000, counter: 4, nodeId: 'dev1' }, t(9000, 5), { ts: 900, counter: 0, nodeId: 'dev1' }, t(900, 1)]);
  });
});

describe('node id and device clock', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the node id under the app key', () => {
    const id = deviceNodeId('test_node_id');
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(localStorage.getItem('test_node_id')).toBe(id);
    expect(deviceNodeId('test_node_id')).toBe(id);
  });

  it('uses a stored id as it is', () => {
    localStorage.setItem('drift_node_id', 'kept1234');
    expect(deviceNodeId('drift_node_id')).toBe('kept1234');
  });

  it('still gives an id when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(deviceNodeId('x')).toMatch(/^[a-z0-9]{8}$/);
  });

  it('makes one clock per app on first use', () => {
    localStorage.setItem('harbour_node_id', 'harbour1');
    const clock = deviceClock('harbour_node_id');
    expect(clock.get()).toBe(clock.get());
    expect(clock.get().getNodeId()).toBe('harbour1');
    const a = clock.tick();
    const b = clock.receive({ ts: a.ts + 1000, counter: 3, node: 'remote' });
    expect(b).toEqual({ ts: a.ts + 1000, counter: 4, node: 'harbour1' });
    expect(deviceClock('harbour_node_id').get()).not.toBe(clock.get());
  });
});
