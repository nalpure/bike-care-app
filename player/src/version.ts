// The app's version: the commit it was built from and the build date, e.g. "a3f9c21 · 2026-12-09"; a "+" after the
// commit means the build had changes not committed yet. `vite.config.ts` sets it; outside Vite (the unit tests) "dev".

declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
