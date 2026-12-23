import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  type AddPersonMutation,
  InviteDeliveryDocument,
  InviteEmployeesDocument,
} from "@/__generated__/graphql";
import { type CopiedLink, toastSentInvites, useCanInvite } from "@/features/invites";
import { t } from "@/i18n";

type AddedPerson = NonNullable<AddPersonMutation["employees"]["create"]["employee"]>;

/** The invite sent with a new person: the choices made, and the sending once they are added. */
export function useInviteOnAdd() {
  const canInvite = useCanInvite();
  const [wanted, setWanted] = useState(true);
  const [profiles, setProfiles] = useState<string[]>([]);
  const { data, loading } = useQuery(InviteDeliveryDocument, { skip: !canInvite });
  const [invite] = usePayloadMutation(InviteEmployeesDocument);
  const delivery = data?.setup.inviteDelivery ?? "COPIED_BY_OWNER";

  /**
   * Invites the person just added. Returns the link to copy when it isn't emailed. A failure only
   * toasts, as the person exists and their record offers the invite again.
   */
  const send = async ({
    id,
    firstName,
    lastName,
    signInStatus,
  }: AddedPerson): Promise<CopiedLink | null> => {
    const name = `${firstName} ${lastName}`;
    if (!signInStatus?.canBeInvited) {
      toastHasAccount(name, profiles.length > 0);
      return null;
    }
    try {
      const { invites } = await invite({
        variables: {
          input: { employeeIds: [id], ...(profiles.length > 0 && { profiles }), delivery },
        },
      });
      const sent = invites?.[0];
      if (!sent) throw new Error("No invite");
      if (sent.link) return { id, name, link: sent.link, expiresAt: sent.expiresAt };
      toastSentInvites(1);
    } catch {
      toastInviteFailed(name, profiles.length > 0);
    }
    return null;
  };

  return {
    canInvite,
    wanted: canInvite && wanted,
    setWanted,
    profiles,
    setProfiles,
    inviteOrigin: data?.setup.inviteOrigin,
    byEmail: delivery === "SENT_BY_EMAIL",
    loading,
    send,
  };
}

/** Long enough to read what is left to do. */
const FOLLOW_UP_TOAST = { duration: 10_000 };

function toastHasAccount(name: string, withPermissions: boolean): void {
  const message = withPermissions ? "people.add.hasAccountPermissions" : "people.add.hasAccount";
  toast(t(message, { name }), FOLLOW_UP_TOAST);
}

function toastInviteFailed(name: string, withPermissions: boolean): void {
  const message = withPermissions
    ? "people.add.inviteFailedPermissions"
    : "people.add.inviteFailed";
  toast.error(t(message, { name }), FOLLOW_UP_TOAST);
}
