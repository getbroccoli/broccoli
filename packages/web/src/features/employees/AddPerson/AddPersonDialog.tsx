import { useQuery } from "@apollo/client/react";
import { useNavigate } from "@tanstack/react-router";
import type { FormEvent } from "react";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
} from "@getbroccoli/web-sdk/ui";

import { AddPersonDocument, LocationPickerDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { forgetEmployeeLists } from "../cache";
import { fieldMessage } from "../EmployeePanel/useEmployeeDraft";
import { AddPersonField } from "./AddPersonField";

type Props = {
  onClose: () => void;
};

/** Adds a person with the basics, then opens their panel for the rest. */
export function AddPersonDialog({ onClose }: Props) {
  const navigate = useNavigate();
  const { data } = useQuery(LocationPickerDocument);
  const locations = data?.locations ?? [];
  const [addPerson, { loading, error, payloadError }] = usePayloadMutation(AddPersonDocument, {
    update: forgetEmployeeLists,
  });
  const refused = payloadError?.__typename === "InvalidInputError" ? payloadError.fields : [];
  const errorOf = (name: string) => {
    const found = refused.find(({ field }) => field === name);
    return found && fieldMessage(found.field, found.code);
  };
  const failed = error || (payloadError && refused.length === 0);

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const textOf = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const added = await addPerson({
      variables: {
        input: {
          firstName: textOf("firstName"),
          lastName: textOf("lastName"),
          email: textOf("email"),
          jobTitle: textOf("jobTitle") || null,
          startDate: textOf("startDate") || null,
          locationId: textOf("locationId") || null,
        },
      },
    }).catch(() => undefined);
    if (!added) return;
    onClose();
    if (added.employee) {
      void navigate({ to: "/people/$employeeId", params: { employeeId: added.employee.id } });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !loading && onClose()}>
      <DialogContent size="m" closeLabel={t("people.add.close")}>
        <form onSubmit={(event) => void add(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t("people.add.title")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5 sm:flex-row sm:gap-3">
            <AddPersonField
              name="firstName"
              label={t("people.panel.field.firstName")}
              error={errorOf("firstName")}
              required
              autoFocus
            />
            <AddPersonField
              name="lastName"
              label={t("people.panel.field.lastName")}
              error={errorOf("lastName")}
              required
            />
          </div>
          <AddPersonField
            name="email"
            type="email"
            label={t("people.panel.field.email")}
            error={errorOf("email")}
            required
          />
          <AddPersonField
            name="jobTitle"
            label={t("people.add.jobTitle")}
            error={errorOf("jobTitle")}
          />
          <AddPersonField
            name="startDate"
            type="date"
            label={t("people.add.startDate")}
            error={errorOf("startDate")}
          />
          {locations.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="add-person-location">{t("people.panel.field.location")}</Label>
              <select
                id="add-person-location"
                name="locationId"
                className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <option value="">{t("people.panel.location.none")}</option>
                {locations.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              {errorOf("locationId") && (
                <p role="alert" className="text-sm text-destructive">
                  {errorOf("locationId")}
                </p>
              )}
            </div>
          )}
          {failed && (
            <p role="alert" className="text-sm text-destructive">
              {t("people.add.failed")}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={loading} />}>
              {t("people.add.cancel")}
            </DialogClose>
            <Button type="submit" disabled={loading}>
              {t("people.add.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
