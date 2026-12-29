// What this module adds to core's shared registries.

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    /** One reset email; the token is encrypted, so the job queue never holds it in plain text. */
    "instance.sendPasswordResetEmail": { userId: string; encryptedToken: string };
  }
}

declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /** The instance got its owner: by self-hosted setup or managed sign-in. */
    "instance.owner_claimed": { userId: string; email: string };
    /** Setup reached its last step: the instance is ready to use. */
    "instance.setup_completed": null;
  }
}

export {};
