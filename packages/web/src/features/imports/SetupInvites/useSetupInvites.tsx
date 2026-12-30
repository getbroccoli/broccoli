import { useQuery } from "@apollo/client/react";
import { useRouteContext } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import type { SetupInviteSearch } from "@getbroccoli/web-sdk/setup";

import {
  type SetupInviteAudience,
  SetupInviteesDocument,
  type SetupPersonFragment,
} from "@/__generated__/graphql";
import { toastSentInvites } from "@/features/invites";
import { finishInputOf, freshFinishInputOf, setupParts } from "@/features/setup";

import { type Links, LinksDialog } from "./LinksDialog";

/** An invite setup's last step sent, as the API answers. */
export interface SentSetupInvite {
  employeeId: string;
  name: string;
  expiresAt: string;
  link?: string | null;
}

/** Setup's last page's invites: who, how, the note, and what finishing sends. */
export interface SetupInvites {
  /** Whether the owner chose anyone beside the admins. */
  inviting: boolean;
  invitees: SetupPersonFragment[];
  company: string;
  byEmail: boolean;
  /** Whether Broccoli sends the emails, not the workspace's own provider. */
  byBroccoli: boolean;
  /** Where the invites open; null until known. */
  origin: string | null;
  /** Whether the invitees are known, or nobody is invited. */
  loaded: boolean;
  /** Whether reading the invitees failed; finishing waits until they are known. */
  failed: boolean;
  note: string;
  setNote: (note: string) => void;
  /** What the finish sends; the note only when invites go by email, leave as Company defaults left it. */
  choices: {
    ownerEmployeeKey: string | null;
    inviteAudience: SetupInviteAudience;
    inviteNote: string | null;
  } & Record<string, unknown>;
  /** Waits until the owner has copied the links, or toasts how many emails went. */
  finish: (invites: readonly SentSetupInvite[]) => Promise<void>;
  /** The dialog `finish` shows links in; render it on the page. */
  linksDialog: ReactNode;
}

/**
 * What setup's last page needs to invite the people the owner chose: who they are, how invites
 * go, the note, and `finish`, which waits on the links dialog in link mode or toasts the count.
 */
export function useSetupInvites(
  search: SetupInviteSearch,
  /** The email the owner is signing up with, before their account exists; else theirs. */
  ownerEmail: string | null = null,
): SetupInvites {
  const { mode, setupFlow } = useRouteContext({ from: "__root__" });
  const managed = mode === "MANAGED";
  const inviting = search.audience !== "ONLY_ADMINS";
  const { data, error, loading } = useQuery(SetupInviteesDocument, {
    variables: { audience: search.audience, me: search.me ?? null, ownerEmail, managed },
    skip: !inviting,
    // Setup data keeps no history, and the person's agent may change it meanwhile.
    fetchPolicy: "network-only",
  });
  const [note, setNote] = useState("");
  const [links, setLinks] = useState<Links | null>(null);
  const byEmail = data?.setup.inviteDelivery === "SENT_BY_EMAIL";
  const parts = setupParts.useParts();

  const finish = async (invites: readonly SentSetupInvite[]) => {
    for (const part of parts) part.forget();
    const copied = invites.flatMap(({ employeeId, name, expiresAt, link }) =>
      link ? [{ id: employeeId, name, link, expiresAt }] : [],
    );
    if (copied.length > 0) {
      await new Promise<void>((done) => setLinks({ links: copied, done }));
    } else if (invites.length > 0) {
      toastSentInvites(invites.length);
    }
  };

  return {
    inviting,
    invitees: data?.import.setupInvitees ?? [],
    company: data?.company.name ?? "",
    byEmail,
    byBroccoli: managed && !data?.setup.mail?.from,
    origin: data?.setup.inviteOrigin ?? null,
    loaded: !inviting || (data !== undefined && !loading),
    failed: error !== undefined,
    note,
    setNote,
    choices: {
      ownerEmployeeKey: search.me ?? null,
      inviteAudience: search.audience,
      inviteNote: byEmail ? note.trim() || null : null,
      // Fresh skips the modules' pages, so it sends their defaults instead of choices left in this tab.
      ...(setupFlow.fresh ? freshFinishInputOf(parts) : finishInputOf(parts)),
    },
    finish,
    linksDialog: <LinksDialog links={links} />,
  };
}
