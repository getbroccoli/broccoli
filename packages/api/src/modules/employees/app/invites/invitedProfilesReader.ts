import type { Orm, Tx } from "@getbroccoli/sdk/db";

import type { ReadInvitedProfiles } from "../../../../core/security";
import { inviteRepository } from "../../db";
import { canAccept } from "../../domain";

/** Reads, in `db`, the profiles of the invites that people could accept now. */
export function invitedProfilesReader(db: Orm | Tx): ReadInvitedProfiles {
  const invites = inviteRepository(db);
  return async (employeeIds) => {
    if (employeeIds.length === 0) return new Map();
    const [invitees, open] = await Promise.all([
      invites.findInvitees(employeeIds),
      invites.findOpen(employeeIds),
    ]);
    const inviteeOf = new Map(invitees.map((invitee) => [invitee.employee.id, invitee]));
    return new Map(
      open.flatMap((invite) => {
        const invitee = inviteeOf.get(invite.employeeId);
        return invitee && canAccept(invite, invitee) ? [[invite.employeeId, invite.profiles]] : [];
      }),
    );
  };
}
