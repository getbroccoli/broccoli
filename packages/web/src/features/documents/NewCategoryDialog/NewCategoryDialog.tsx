import { useQuery } from "@apollo/client/react";
import { useState } from "react";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  Label,
} from "@getbroccoli/web-sdk/ui";

import {
  type DocumentCategoryKind,
  ProfilesLosingNewSensitiveCategoryDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type CategoryDraft, HR_ONLY } from "../visibility";
import { CheckboxField } from "./CheckboxField";
import { VisibilityFields } from "./VisibilityFields";

type Props = {
  kind: DocumentCategoryKind;
  saving?: boolean;
  /** Why the last Add refused the name. */
  nameError: string | null;
  /** Why the last Add failed otherwise. */
  failure?: string | null;
  onAdd: (draft: CategoryDraft) => void;
  onClose: () => void;
};

/** Asks for a new category's name, who can see its files, and whether it is sensitive. */
export function NewCategoryDialog({
  kind,
  saving = false,
  nameError,
  failure,
  onAdd,
  onClose,
}: Props) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState(HR_ONLY);
  const [sensitive, setSensitive] = useState(false);
  const forEveryone = visibility === "VISIBLE_TO_EVERYONE";
  const losing = useQuery(ProfilesLosingNewSensitiveCategoryDocument, {
    // Computed on the server from the profiles, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  const losingProfiles = losing.data?.profilesLosingNewSensitiveCategory;
  const startsSensitive = sensitive && !forEveryone;

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent closeLabel={t("documents.dialog.close")}>
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            // React passes a dialog's submit on to the form it opened from, here the setup's.
            event.stopPropagation();
            onAdd({
              name: name.trim(),
              kind,
              visibility,
              sensitive: startsSensitive,
              confirmedLosingProfileKeys: startsSensitive
                ? (losingProfiles ?? []).map(({ profileKey }) => profileKey)
                : [],
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t(
                kind === "COMPANY_DOCUMENTS"
                  ? "documents.newCategory.companyTitle"
                  : "documents.newCategory.employeeTitle",
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="new-category-name">{t("settings.documents.name")}</Label>
            <Input
              id="new-category-name"
              value={name}
              autoFocus
              aria-invalid={nameError !== null}
              aria-describedby="new-category-name-error"
              onChange={(event) => setName(event.target.value)}
            />
            <FieldError id="new-category-name-error" message={nameError ?? undefined} />
          </div>
          <VisibilityFields
            kind={kind}
            value={visibility}
            sensitive={startsSensitive}
            onChange={setVisibility}
          />
          {!forEveryone && (
            <div className="border-t border-border pt-5">
              <CheckboxField
                label={t("documents.folders.sensitive")}
                hint={t("documents.newCategory.sensitiveHint")}
                checked={sensitive}
                onChange={setSensitive}
              />
              <div role="status" className="pl-6.5 text-sm">
                {sensitive && losingProfiles && losingProfiles.length > 0 && (
                  <p className="pt-2">
                    {t("documents.newCategory.sensitiveLoses", {
                      profiles: losingProfiles.map(({ profileLabel }) => profileLabel).join(", "),
                    })}
                  </p>
                )}
                {sensitive && !losingProfiles && losing.error && (
                  <p className="pt-2 text-destructive">
                    {t("documents.newCategory.sensitiveLosesFailed")}{" "}
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => void losing.refetch().catch(() => null)}
                    >
                      {t("documents.section.retry")}
                    </Button>
                  </p>
                )}
              </div>
            </div>
          )}
          {failure && (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" disabled={saving} />}>
              {t("documents.add.cancel")}
            </DialogClose>
            <Button type="submit" disabled={saving || (startsSensitive && !losingProfiles)}>
              {t("documents.add.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
