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
      toast(t("people.add.hasAccount", { name }));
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
      toast.error(
        profiles.length > 0
          ? t("people.add.inviteFailedPermissions", { name })
          : t("people.add.inviteFailed", { name }),
      );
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
