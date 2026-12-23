import { useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  DatePicker,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@getbroccoli/web-sdk/ui";

import { AddPersonDocument, LocationPickerDocument } from "@/__generated__/graphql";
import { type CopiedLink, CopyLinks } from "@/features/invites";
import { t } from "@/i18n";

import { forgetEmployeeLists } from "../cache";
import { fieldMessage } from "../EmployeePanel";
import { AddPersonField } from "./AddPersonField";
import { InviteChoice } from "./InviteChoice";
import { useInviteOnAdd } from "./useInviteOnAdd";

type Props = {
  /** Takes focus when the dialog closes. */
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
};

/**
 * Adds a person with the basics and, unless switched off, invites them. Then shows the link to copy
 * when the invite isn't emailed, and opens their panel for the rest.
 */
export function AddPersonDialog({ returnFocusRef, onClose }: Props) {
  const navigate = useNavigate();
  const [startDate, setStartDate] = useState("");
  const { data, error: locationsError } = useQuery(LocationPickerDocument);
  const locations = data?.locations ?? [];
  const invite = useInviteOnAdd();
  // One state for both requests, so the form stays locked between them.
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState<CopiedLink | null>(null);
  const [addPerson, { error, payloadError }] = usePayloadMutation(AddPersonDocument, {
    update: forgetEmployeeLists,
  });
  const refused = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const errorOf = (name: string) => {
    const found = refused.find(({ field }) => field === name);
    return found && fieldMessage(found.field, found.code);
  };
  const failed = error || (payloadError && refused.length === 0);

  // On a phone the refused field may be scrolled out of sight.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (payloadError) formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [payloadError]);

  const openPerson = (employeeId: string) => {
    onClose();
    void navigate({ to: "/people/$employeeId", params: { employeeId } });
  };

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const textOf = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    setSaving(true);
    const added = await addPerson({
      variables: {
        input: {
          firstName: textOf("firstName"),
          lastName: textOf("lastName"),
          email: textOf("email"),
          jobTitle: textOf("jobTitle") || null,
          startDate: startDate || null,
          locationId: textOf("locationId") || null,
        },
      },
    }).catch(() => undefined);
    const person = added?.employee;
    const created = person && invite.wanted ? await invite.send(person) : null;
    setSaving(false);
    if (created) setLink(created);
    else if (person) openPerson(person.id);
  };

  if (link) {
    return (
      <Dialog open onOpenChange={(open) => !open && openPerson(link.id)}>
        <DialogContent size="m" closeLabel={t("people.add.close")} finalFocus={returnFocusRef}>
          <CopyLinks links={[link]} onDone={() => openPerson(link.id)} />
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent size="m" closeLabel={t("people.add.close")} finalFocus={returnFocusRef}>
        <form ref={formRef} onSubmit={(event) => void add(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t("people.add.title")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5 sm:flex-row sm:gap-3">
            <AddPersonField
              name="firstName"
              label={t("people.panel.field.firstName")}
              error={errorOf("firstName")}
            >
              {(control) => <Input {...control} required autoFocus />}
            </AddPersonField>
            <AddPersonField
              name="lastName"
              label={t("people.panel.field.lastName")}
              error={errorOf("lastName")}
            >
              {(control) => <Input {...control} required />}
            </AddPersonField>
          </div>
          <AddPersonField
            name="email"
            label={t("people.panel.field.email")}
            error={errorOf("email")}
          >
            {(control) => <Input {...control} type="email" required />}
          </AddPersonField>
          <AddPersonField
            name="jobTitle"
            label={t("people.add.jobTitle")}
            error={errorOf("jobTitle")}
          >
            {(control) => <Input {...control} />}
          </AddPersonField>
          <AddPersonField
            name="startDate"
            label={t("people.add.startDate")}
            error={errorOf("startDate")}
          >
            {(control) => (
              // A row, so the picker's flex-1 widens it instead of squashing its height.
              <div className="flex">
                <DatePicker
                  {...control}
                  aria-label={t("people.add.startDate")}
                  value={startDate}
                  onChange={setStartDate}
                  placeholder={t("people.add.pickDate")}
                  clearLabel={t("people.add.clearStartDate")}
                />
              </div>
            )}
          </AddPersonField>
          {locations.length > 0 && (
            <AddPersonField
              name="locationId"
              label={t("people.add.location")}
              error={errorOf("locationId")}
            >
              {(control) => (
                <select
                  {...control}
                  className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <option value="">{t("people.panel.location.none")}</option>
                  {locations.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </AddPersonField>
          )}
          {locationsError && (
            <p role="alert" className="text-sm text-destructive">
              {t("people.add.locationsFailed")}
            </p>
          )}
          {invite.canInvite && (
            <InviteChoice
              invited={invite.wanted}
              onInvitedChange={invite.setWanted}
              profiles={invite.profiles}
              onProfilesChange={invite.setProfiles}
              inviteOrigin={invite.inviteOrigin}
              saving={saving}
            />
          )}
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {t("people.add.failed")}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={saving} />}>
              {t("people.add.cancel")}
            </DialogClose>
            {/* Not before the locations load, as they decide the person's terms. */}
            <Button type="submit" disabled={saving || !data || invite.loading}>
              {saving ? t("people.add.pending") : submitLabel(invite)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function submitLabel({ wanted, byEmail }: { wanted: boolean; byEmail: boolean }): string {
  if (!wanted) return t("people.add.submit");
  return byEmail ? t("people.add.submitSend") : t("people.add.submitLink");
}
