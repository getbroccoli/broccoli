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
  editing?: CategoryDraft;
  suggestionKey?: string;
  opener?: HTMLElement;
  saving?: boolean;
  /** Why the last save refused the name. */
  nameError: string | null;
  /** Why the last save failed otherwise. */
  failure?: string | null;
  onSave: (draft: CategoryDraft) => void;
  onClose: () => void;
};

/** Asks for a draft category’s name, who can see its files, and whether it is sensitive. */
export function CategoryDraftDialog({
  kind,
  editing,
  suggestionKey,
  opener,
  saving = false,
  nameError,
  failure,
  onSave,
  onClose,
}: Props) {
  const [name, setName] = useState(editing?.name ?? "");
  const [visibility, setVisibility] = useState(editing?.visibility ?? HR_ONLY);
  const [sensitive, setSensitive] = useState(editing?.sensitive ?? false);
  const titles = editing
    ? ({
        COMPANY_DOCUMENTS: "documents.setup.editCompanyTitle",
        EMPLOYEE_DOCUMENTS: "documents.setup.editEmployeeTitle",
      } as const)
    : ({
        COMPANY_DOCUMENTS: "documents.newCategory.companyTitle",
        EMPLOYEE_DOCUMENTS: "documents.newCategory.employeeTitle",
      } as const);
  const forEveryone = visibility === "VISIBLE_TO_EVERYONE";
  const losing = useQuery(ProfilesLosingNewSensitiveCategoryDocument, {
    variables: { suggestionKey },
    // Computed on the server from the profiles, which no nudge names.
    fetchPolicy: "cache-and-network",
  });
  const losingProfiles = losing.data?.profilesLosingNewSensitiveCategory;
  const startsSensitive = sensitive && !forEveryone;

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        finalFocus={opener ? () => opener : undefined}
        closeLabel={t("documents.dialog.close")}
      >
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            // React passes a dialog's submit on to the form it opened from, here the setup's.
            event.stopPropagation();
            onSave({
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
            <DialogTitle>{t(titles[kind])}</DialogTitle>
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
          {(editing || !forEveryone) && (
            <div className="border-t border-border pt-5">
              <CheckboxField
                label={t("documents.folders.sensitive")}
                disabled={forEveryone}
                hint={t(
                  forEveryone
                    ? "documents.setup.restrictFirst"
                    : "documents.newCategory.sensitiveHint",
                )}
                checked={startsSensitive}
                onChange={setSensitive}
              />
              <div role="status" className="pl-6.5 text-sm">
                {startsSensitive && losingProfiles && losingProfiles.length > 0 && (
                  <p className="pt-2">
                    {t("documents.newCategory.sensitiveLoses", {
                      profiles: losingProfiles.map(({ profileLabel }) => profileLabel).join(", "),
                    })}
                  </p>
                )}
                {startsSensitive && !losingProfiles && losing.error && (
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
              {t(editing ? "documents.visibility.save" : "documents.add.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
