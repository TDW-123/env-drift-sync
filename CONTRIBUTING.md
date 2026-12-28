# Contributing to env-drift-sync

## First PR in 2 Minutes
1. Create `src/sources/<source>.ts` implementing `EnvSource`.
2. Register it in `src/sources/registry.ts`.
3. Add tests in `tests/drift.test.mjs` verifying zero plaintext leaks.
4. Run `npm run typecheck && npm run build && npm test`.
5. Open a PR.
