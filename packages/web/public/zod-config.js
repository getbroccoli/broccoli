// Sandbox pages allow no eval. zod's JIT only probes for it and falls back, but browsers report
// the probe as a policy violation; zod adopts this configuration when it loads.
globalThis.__zod_globalConfig = { ...globalThis.__zod_globalConfig, jitless: true };
