/** Who the owner invites when setup finishes; a one-time choice, never stored. */
export const SETUP_INVITE_AUDIENCES = ["only_admins", "admins_and_managers", "everyone"] as const;

export type SetupInviteAudience = (typeof SETUP_INVITE_AUDIENCES)[number];

/** What the owner chose on modules' setup pages and "Who uses Broccoli", sent with setup's last step. */
export interface SetupChoices {
  /** The import employee the owner is, whose employee their user is linked to; null for none. */
  ownerEmployeeKey: string | null;
  /**
   * The name the owner gave to become the first employee when the approved import has no people;
   * null or a blank part means they gave none, and their user's name or email names them.
   */
  ownerName: { firstName?: string | null; lastName?: string | null } | null;
  inviteAudience: SetupInviteAudience;
  inviteNote: string | null;
  /** Each module's choice from its own setup page, by the key the module reads, as sent. */
  moduleChoices: Readonly<Record<string, unknown>>;
}

/** Finishing setup without inviting anyone or linking the owner. */
export const NO_SETUP_INVITES: SetupChoices = {
  ownerEmployeeKey: null,
  ownerName: null,
  inviteAudience: "only_admins",
  inviteNote: null,
  moduleChoices: {},
};

/** The choices with what finishing needs: the owner's user and sign-in email, and where invite links point. */
export interface SetupFinish extends SetupChoices {
  /** Only a new account can retry setup with another sign-in email. */
  ownerAccount: "new" | "existing";
  ownerUserId: string;
  ownerEmail: string;
  linkOrigin: string;
}

/** An invite setup made; the link only when the owner copies it, and only in this answer. */
export interface SetupInvite {
  employeeId: string;
  name: string;
  expiresAt: Date;
  link: string | null;
}
