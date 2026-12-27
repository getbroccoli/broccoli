declare module "@getbroccoli/sdk/events" {
  interface DomainEvents {
    /**
     * An item's fields changed, by name; published once the change commits. The statuses come only
     * with a change of status, so a rule on them ignores an edit of anything else.
     */
    "acme.example.item_updated": {
      itemId: string;
      fields: string[];
      oldStatus?: string;
      newStatus?: string;
    };
  }
}

declare module "@getbroccoli/sdk/processes" {
  interface ProcessActions {
    /** Gives an item another assignee, or none. */
    "acme.example.reassignItem": { itemId: string; assigneeId: string | null };
    /** Sets an item's status, for an author who can read the item. */
    "acme.example.setItemStatus": { itemId: string; status: "planned" | "active" | "done" };
    /** Stores an item's notes as Markdown, or none. */
    "acme.example.setItemNotes": { itemId: string; notes: string | null };
    /** Stores a service request sent through the public form; its record id goes to later steps. */
    "acme.example.createRequest": { name: string; email: string; details: string };
  }
}

declare module "@getbroccoli/sdk/records" {
  interface RecordTypes {
    /** An example asset; the record id is the asset's. */
    "acme.example.Asset": true;
    /** An example item; the record id is the item's. */
    "acme.example.Item": true;
    /** A request sent through the public form; the record id is the request's. */
    "acme.example.Request": true;
  }
}

declare module "@getbroccoli/sdk/security" {
  interface PermissionObjects {
    /** An asset; about nobody. */
    "acme.example.asset": true;
    /** An item; unassigned items have no subject. */
    "acme.example.item": true;
  }
}

export {};
