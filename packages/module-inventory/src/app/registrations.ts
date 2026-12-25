// What this module adds to core's shared registries.

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** One thing the company owns; the record id is the asset's. */
    "inventory.Asset": true;
    /** A make of asset, such as MacBook Pro 14; the record id is the model's. */
    "inventory.Model": true;
    /** What kind of thing an asset is; the record id is the category's. */
    "inventory.Category": true;
    /** One person's time holding an asset; the record id is the holding's. */
    "inventory.Holding": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** An asset; its subject is its holder, a stock asset's nobody's but the "all" scope's. */
    "inventory.asset": true;
    /** A model; it is about nobody. */
    "inventory.model": true;
    /** A category; it is about nobody. */
    "inventory.category": true;
    /** A holding; its subject is its holder. */
    "inventory.holding": true;
  }
}

declare module "@getbroccoli/sdk/jobs" {
  interface Jobs {
    "inventory.handOutReserved": Record<never, never>;
  }
}

export {};
