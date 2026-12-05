// A sandbox's shell loads this before the app, since sandbox pages allow no eval: zod's JIT only
// probes for it and falls back, but browsers report the probe as a policy violation.
globalThis.__zod_globalConfig = { ...globalThis.__zod_globalConfig, jitless: true };
