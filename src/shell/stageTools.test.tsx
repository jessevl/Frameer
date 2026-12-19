/**
 * @file stageTools.test.tsx
 * @description `useStageTools` registers a view's tools in the commit that mounts the view, before the browser can paint: they
 * never arrive a frame late and push the bar's other controls along (a layout shift on every load).
 */
import { useMemo } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { BarTools } from './BarTools';
import { StageToolsProvider, useStageTools, type StageTool } from './stageTools';

function View() {
  const tools = useMemo<StageTool[]>(() => [{ id: 'add', label: 'New task', text: 'New task', onClick: () => undefined }], []);
  useStageTools(tools);
  return null;
}

const act = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
afterEach(() => {
  act.IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = '';
});

describe('useStageTools', () => {
  it('has the tools in the bar when the mounting render returns, with nothing left for after the paint', () => {
    // Outside act, so nothing is flushed for us: what the DOM holds when the synchronous render returns is the first frame.
    act.IS_REACT_ACT_ENVIRONMENT = false;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    flushSync(() =>
      root.render(
        <StageToolsProvider>
          <BarTools />
          <View />
        </StageToolsProvider>,
      ),
    );
    expect(host.querySelector('[data-bar-tools]')?.textContent).toContain('New task');
    root.unmount();
  });
});
