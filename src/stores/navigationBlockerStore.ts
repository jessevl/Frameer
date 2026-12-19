/**
 * @file navigationBlockerStore.ts
 * @description Components with unsaved changes register here; the router blocker asks before leaving while any of them is dirty.
 *
 * The pending navigation and the confirmation dialog stay in each app's NavigationBlocker, which holds the router's resolver.
 * Used by: the apps' NavigationBlocker, and editors and forms that can hold unsaved work.
 */
import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

export interface NavigationBlockerState {
  /** Dirty flag by registering component. */
  dirtyComponents: Record<string, boolean>;
  /** True while any component is dirty. */
  isDirty: boolean;

  setDirty: (key: string, dirty: boolean) => void;
  clearDirty: (key: string) => void;
  clearAllDirty: () => void;
}

export const useNavigationBlockerStore = create<NavigationBlockerState>()(
  devtools(
    (set) => ({
      dirtyComponents: {},
      isDirty: false,

      setDirty: (key, dirty) =>
        set(
          (state) => {
            const dirtyComponents = { ...state.dirtyComponents, [key]: dirty };
            return { dirtyComponents, isDirty: Object.values(dirtyComponents).some(Boolean) };
          },
          false,
          'setDirty',
        ),

      clearDirty: (key) =>
        set(
          (state) => {
            const dirtyComponents = { ...state.dirtyComponents };
            delete dirtyComponents[key];
            return { dirtyComponents, isDirty: Object.values(dirtyComponents).some(Boolean) };
          },
          false,
          'clearDirty',
        ),

      clearAllDirty: () => set({ dirtyComponents: {}, isDirty: false }, false, 'clearAllDirty'),
    }),
    { name: 'NavigationBlockerStore' },
  ),
);
