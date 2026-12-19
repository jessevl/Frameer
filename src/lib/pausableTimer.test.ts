/**
 * @file pausableTimer.test.ts
 * @description The pausable countdown: it fires after its duration, keeps the time left while paused and resumes from it, and never fires once cancelled.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPausableTimer } from './pausableTimer';

describe('createPausableTimer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires after the duration', () => {
    const done = vi.fn();
    createPausableTimer(8000, done);
    vi.advanceTimersByTime(7999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('keeps the time left while paused and resumes from it', () => {
    const done = vi.fn();
    const timer = createPausableTimer(8000, done);
    vi.advanceTimersByTime(5000);
    timer.pause();
    expect(timer.remaining()).toBe(3000);
    vi.advanceTimersByTime(60000);
    expect(done).not.toHaveBeenCalled();
    timer.resume();
    vi.advanceTimersByTime(2999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('does not fire once cancelled', () => {
    const done = vi.fn();
    const timer = createPausableTimer(1000, done);
    timer.cancel();
    vi.advanceTimersByTime(5000);
    expect(done).not.toHaveBeenCalled();
  });
});
