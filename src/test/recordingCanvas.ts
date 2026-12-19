/**
 * @file recordingCanvas.ts
 * @description A stand-in 2D canvas context for tests: every call and every property set is written to a log as a line (`fill()`, `fillStyle="#E5674F"`), and gradients log their stops, so a test can pin exactly what a drawing helper paints.
 * Used by: the clay helpers' tests.
 */
/** A recording context and its log. */
export function recorder(): { ctx: CanvasRenderingContext2D; log: string[] } {
  const log: string[] = [];
  let n = 0;
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(_t, prop) {
      if (prop in target) return target[prop as string];
      return (...args: unknown[]) => {
        log.push(`${String(prop)}(${args.map((a) => (typeof a === 'object' && a && 'id' in a ? (a as { id: string }).id : JSON.stringify(a))).join(',')})`);
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          const id = `grad${n++}`;
          return { id, addColorStop: (o: number, c: string) => log.push(`${id}.stop(${o},${c})`) };
        }
        return undefined;
      };
    },
    set(_t, prop, value) {
      target[prop as string] = value;
      log.push(`${String(prop)}=${typeof value === 'object' && value && 'id' in value ? (value as { id: string }).id : JSON.stringify(value)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}
