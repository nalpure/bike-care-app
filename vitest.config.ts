import { defineConfig } from 'vitest/config';

// Two projects so that only the 3D tests load the parts library (setup-library.ts). Files run in
// parallel, the tests inside one file in turn: keep a slow file small by splitting it by topic.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'logic', include: ['tools/test/**/*.test.ts', 'player/test/*.test.ts'] } },
      { test: { name: '3d', include: ['player/test/stage/**/*.test.ts'], setupFiles: ['player/test/stage/setup-library.ts'] } },
    ],
  },
});
