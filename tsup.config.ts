import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'components/index': 'src/components/index.ts',
    'components/ui/index': 'src/components/ui/index.ts',
    'components/ui/date/index': 'src/components/ui/date/index.ts',
    'hooks/index': 'src/hooks/index.ts',
    'stores/index': 'src/stores/index.ts',
    'lib/index': 'src/lib/index.ts',
    'icons/index': 'src/icons/index.ts',
    'clay/index': 'src/clay/index.ts',
    'clay/house/index': 'src/clay/house/index.ts',
    'shell/index': 'src/shell/index.ts',
    'auth/index': 'src/auth/index.ts',
    'settings/index': 'src/settings/index.ts',
    'build/index': 'src/build/index.ts',
    'sw/index': 'src/sw/index.ts',
  },
  format: ['esm'],
  // tsup's declaration build sets baseUrl itself, which TypeScript 6 reports as deprecated.
  dts: { compilerOptions: { ignoreDeprecations: '6.0' } },
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', 'tailwindcss', '@tanstack/react-router'],
  treeshake: true,
  minify: false,
});
