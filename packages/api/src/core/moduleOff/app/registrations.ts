// What this module adds to core's shared registries.

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "moduleOff.emailStoppedModules": Record<never, never>;
  }
}

export {};
