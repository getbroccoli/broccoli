import { useQuery } from "@apollo/client/react";
import { Link, useRouteContext } from "@tanstack/react-router";
import { useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
} from "@getbroccoli/web-sdk/ui";

import {
  InviteDeliveryDocument,
  InviteEmployeesDocument,
  type InviteDelivery,
  type SignInStatusFragment,
} from "@/__generated__/graphql";
import { t, type MessageKey } from "@/i18n";

import { addInviteHistoryLines } from "../cache";
import { LocalAddressNote } from "../LocalAddressNote";
import { groupInvitees, type SkipReason } from "../signInStatus";
import { type CopiedLink, CopyLinks } from "./CopyLinks";
import { PeopleList } from "./PeopleList";
import { PermissionsField } from "./PermissionsField";
import { toastSentInvites } from "./toastSentInvites";

/** A person the dialog may invite. */
export interface Invitee {
  id: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  signInStatus?: SignInStatusFragment | null;
}

type Props = {
  people: readonly Invitee[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Runs once the invites exist, such as clearing the selection. */
  onInvited?: () => void;
};

const SKIP_REASONS: Record<SkipReason, MessageKey> = {
  joined: "invites.dialog.joined",
  noEmail: "invites.dialog.noEmail",
  hasAccount: "invites.dialog.hasAccount",
  sampleData: "invites.dialog.sampleData",
};

/** The most people the API invites in one call. */
const MAX_PEOPLE = 1_000;

/**
 * Invites the people chosen: who gets an invite and who is skipped, their permissions, a note
 * for emailed invites, then either a toast or the links to copy.
 */
export function InviteDialog({ people, open, onOpenChange, onInvited }: Props) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  const canGivePermissions = me.operations.includes("MANAGE_PERMISSIONS") && !me.actingAs;
  const { data } = useQuery(InviteDeliveryDocument, { skip: !open });
  const [profiles, setProfiles] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [links, setLinks] = useState<CopiedLink[] | null>(null);
  const [invite, { loading, error, payloadError, reset }] = usePayloadMutation(
    InviteEmployeesDocument,
    {
      update: (cache, { data }) =>
        addInviteHistoryLines(cache, data?.employees.invite.invites ?? []),
    },
  );
  const { invited, skipped } = groupInvitees(people);
  const tooMany = invited.length > MAX_PEOPLE;
  const delivery = data?.setup.inviteDelivery ?? "COPIED_BY_OWNER";
  const byEmail = delivery === "SENT_BY_EMAIL";
  // Broccoli emails managed invites and refuses links in them; the person sees links once joined.
  const noteHasLink =
    payloadError?.__typename === "InvalidInputError" &&
    payloadError.fields.some(({ field, code }) => field === "note" && code === "has_link");
  const nameOf = (id: string) => {
    const person = people.find((candidate) => candidate.id === id);
    return person ? `${person.firstName} ${person.lastName}` : "";
  };

  const send = async (chosen: InviteDelivery) => {
    let payload;
    try {
      payload = await invite({
        variables: {
          input: {
            employeeIds: invited.map(({ person }) => person.id),
            ...(canGivePermissions ? { profiles } : {}),
            note: chosen === "SENT_BY_EMAIL" ? note.trim() || null : null,
            delivery: chosen,
          },
        },
      });
    } catch {
      return;
    }
    const sent = payload.invites ?? [];
    onInvited?.();
    const copied = sent.flatMap(({ employee, link, expiresAt }) =>
      link ? [{ id: employee.id, name: nameOf(employee.id), link, expiresAt }] : [],
    );
    if (copied.length > 0) {
      setLinks(copied);
      return;
    }
    toastSentInvites(sent.length);
    close();
  };

  const close = () => {
    onOpenChange(false);
    reset();
    setLinks(null);
    setNote("");
    setProfiles([]);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !loading && (next ? onOpenChange(true) : close())}>
      <DialogContent size="m" closeLabel={t("invites.dialog.close")}>
        {links ? (
          <CopyLinks links={links} onDone={close} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {people.length === 1
                  ? t("invites.dialog.titleOne", { name: nameOf(people[0]!.id) })
                  : t("invites.dialog.title", { count: String(people.length) })}
              </DialogTitle>
            </DialogHeader>
            {invited.length > 0 && <LocalAddressNote url={data?.setup.inviteOrigin} />}
            <div className="subtle-scrollbar flex max-h-[40vh] flex-col gap-3 overflow-y-auto">
              {invited.length > 0 && (
                <PeopleList title={t("invites.dialog.getsInvite")}>
                  {invited.map(({ person, replacesLink }) => (
                    <li key={person.id}>
                      {nameOf(person.id)}
                      {replacesLink && (
                        <span className="text-muted-foreground">{` · ${t("invites.dialog.newLink")}`}</span>
                      )}
                    </li>
                  ))}
                </PeopleList>
              )}
              {skipped.length > 0 && (
                <PeopleList title={t("invites.dialog.skipped")}>
                  {skipped.map(({ person, reason }) => (
                    <li key={person.id} className="text-muted-foreground">
                      {`${nameOf(person.id)} · ${t(SKIP_REASONS[reason])}`}
                    </li>
                  ))}
                </PeopleList>
              )}
              {invited.length === 0 && (
                <p className="text-sm text-muted-foreground">{t("invites.dialog.nobody")}</p>
              )}
            </div>
            {invited.length > 0 && canGivePermissions && (
              <PermissionsField profiles={profiles} onProfilesChange={setProfiles} />
            )}
            {invited.length > 0 && byEmail && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-note">{t("invites.dialog.note")}</Label>
                <textarea
                  id="invite-note"
                  value={note}
                  maxLength={1000}
                  rows={3}
                  onChange={(event) => setNote(event.target.value)}
                  aria-describedby="invite-note-hint"
                  aria-invalid={noteHasLink || undefined}
                  className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <p id="invite-note-hint" className="text-sm text-muted-foreground">
                  {t("invites.dialog.noteHint")}{" "}
                  {data?.setup.mail?.from ? (
                    <Link to="/settings/email" className="underline underline-offset-2">
                      {t("invites.dialog.emailedFrom", { from: data.setup.mail.from })}
                    </Link>
                  ) : (
                    t("invites.dialog.emailedByBroccoli")
                  )}
                </p>
                {noteHasLink && (
                  <p role="alert" className="text-sm text-destructive">
                    {t("invites.dialog.noteHasLink")}
                  </p>
                )}
              </div>
            )}
            {tooMany && (
              <p role="alert" className="text-sm text-destructive">
                {t("invites.dialog.tooMany", { max: MAX_PEOPLE.toLocaleString("en-GB") })}
              </p>
            )}
            {(error || payloadError) && !noteHasLink && (
              <p role="alert" className="text-sm text-destructive">
                {t("invites.dialog.failed")}
              </p>
            )}
            <DialogFooter>
              <Button variant="ghost" disabled={loading} onClick={close}>
                {t("invites.dialog.cancel")}
              </Button>
              {invited.length > 0 && byEmail && (
                <Button
                  variant="outline"
                  disabled={loading || tooMany}
                  onClick={() => void send("COPIED_BY_OWNER")}
                >
                  {t("invites.dialog.copyInstead")}
                </Button>
              )}
              {invited.length > 0 && (
                <Button disabled={loading || tooMany} onClick={() => void send(delivery)}>
                  {loading ? t("invites.dialog.pending") : submitLabel(byEmail, invited.length)}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function submitLabel(byEmail: boolean, count: number): string {
  if (byEmail) {
    return count === 1
      ? t("invites.dialog.sendOne")
      : t("invites.dialog.send", { count: String(count) });
  }
  return count === 1
    ? t("invites.dialog.createLink")
    : t("invites.dialog.createLinks", { count: String(count) });
}
