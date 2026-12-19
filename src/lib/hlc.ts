/**
 * @file hlc.ts
 * @description The hybrid logical clock the apps' offline sync stamps changes with: a timestamp (wall clock, a logical counter, the device's node id), its order, its wire form `ts:counter:node` (15 and 6 digits, zero-padded, so the strings sort like the timestamps) and the clock itself, which keeps causality across clock jumps and restarts. Each app keeps its own node id under its own localStorage key, and its own module-wide clock (`deviceClock`).
 * The wire form and the order are a contract with every stored and queued change: hlc.test.ts pins them with recorded outputs.
 * Used by: the apps' sync engines (Drift's field merging, Harbour's write queue).
 */

/** A hybrid logical clock timestamp: wall clock plus a logical counter, with the node id as the final tie-break. */
export interface HLCTimestamp {
  /** Wall clock time in milliseconds since epoch. */
  ts: number;
  /** Logical counter for ordering within the same millisecond. */
  counter: number;
  /** Device identifier, so equal timestamps still order the same on every device. */
  node: string;
}

/** Compares two timestamps: negative if a < b, positive if a > b, 0 if equal. */
export function compareHLC(a: HLCTimestamp, b: HLCTimestamp): number {
  if (a.ts !== b.ts) return a.ts - b.ts;
  if (a.counter !== b.counter) return a.counter - b.counter;
  return a.node.localeCompare(b.node);
}

export function isHLCGreater(a: HLCTimestamp, b: HLCTimestamp): boolean {
  return compareHLC(a, b) > 0;
}

/** The later of two timestamps; `a` when they are equal. */
export function maxHLC(a: HLCTimestamp, b: HLCTimestamp): HLCTimestamp {
  return compareHLC(a, b) >= 0 ? a : b;
}

/** Serializes a timestamp as `ts:counter:node`, padded so the strings sort like the timestamps. */
export function serializeHLC(hlc: HLCTimestamp): string {
  // 15 digits of milliseconds last until the year 2286; 6 digits of counter allow a million operations per millisecond.
  return `${hlc.ts.toString().padStart(15, '0')}:${hlc.counter.toString().padStart(6, '0')}:${hlc.node}`;
}

/** Reads `ts:counter:node` back. Missing parts read as 0 and an empty node. */
export function deserializeHLC(str: string): HLCTimestamp {
  const [ts = '0', counter = '0', node = ''] = str.split(':');
  return { ts: parseInt(ts, 10), counter: parseInt(counter, 10), node };
}

/** This device's node id under `storageKey` in localStorage: eight random letters and digits, made and kept on first use. When storage is blocked, a fresh id per call (per session) still orders correctly. */
export function deviceNodeId(storageKey: string): string {
  let nodeId: string | null = null;
  try {
    nodeId = localStorage.getItem(storageKey);
  } catch {
    // Storage can be blocked; a fresh id per session still orders correctly.
  }
  if (!nodeId) {
    nodeId = Array.from({ length: 8 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36))).join('');
    try {
      localStorage.setItem(storageKey, nodeId);
    } catch {
      // See above.
    }
  }
  return nodeId;
}

/**
 * Hybrid logical clock. Keeps causality while allowing offline operation.
 */
export class HybridLogicalClock {
  private ts: number;
  private counter: number;
  private readonly nodeId: string;

  constructor(nodeId: string) {
    this.ts = Date.now();
    this.counter = 0;
    this.nodeId = nodeId;
  }

  getNodeId(): string {
    return this.nodeId;
  }

  /** A new timestamp for a local event. */
  tick(): HLCTimestamp {
    const now = Date.now();
    if (now > this.ts) {
      this.ts = now;
      this.counter = 0;
    } else {
      this.counter++;
    }
    return { ts: this.ts, counter: this.counter, node: this.nodeId };
  }

  /** Updates the clock from a remote timestamp and returns one greater than both. */
  receive(remote: HLCTimestamp): HLCTimestamp {
    const now = Date.now();
    if (now > this.ts && now > remote.ts) {
      this.ts = now;
      this.counter = 0;
    } else if (this.ts === remote.ts) {
      this.counter = Math.max(this.counter, remote.counter) + 1;
    } else if (remote.ts > this.ts) {
      this.ts = remote.ts;
      this.counter = remote.counter + 1;
    } else {
      this.counter++;
    }
    return { ts: this.ts, counter: this.counter, node: this.nodeId };
  }

  /** The current state without advancing it. */
  now(): HLCTimestamp {
    return { ts: this.ts, counter: this.counter, node: this.nodeId };
  }

  /** Restores persisted state, but only when it is ahead of the wall clock. */
  restore(state: { ts: number; counter: number }): void {
    const now = Date.now();
    if (state.ts > now) {
      this.ts = state.ts;
      this.counter = state.counter;
    } else {
      this.ts = now;
      this.counter = 0;
    }
  }

  export(): { ts: number; counter: number; nodeId: string } {
    return { ts: this.ts, counter: this.counter, nodeId: this.nodeId };
  }
}

/** A device's clock, made on first use with the node id kept under the app's key. */
export interface DeviceClock {
  /** The clock of this device, created on first use. */
  get(): HybridLogicalClock;
  /** A new timestamp for a local change. */
  tick(): HLCTimestamp;
  /** Folds a remote timestamp into this device's clock. */
  receive(remote: HLCTimestamp): HLCTimestamp;
}

/** The module-wide clock of an app: `const clock = deviceClock('drift_node_id'); export const getHLC = clock.get;`. */
export function deviceClock(storageKey: string): DeviceClock {
  let clock: HybridLogicalClock | null = null;
  const get = () => (clock ??= new HybridLogicalClock(deviceNodeId(storageKey)));
  return { get, tick: () => get().tick(), receive: (remote) => get().receive(remote) };
}
