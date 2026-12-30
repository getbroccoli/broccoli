import { Briefcase, X } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import { CancelChangeDialog, DraftPill } from "@getbroccoli/web-sdk/terms";
import {
  Button,
  DiscardDialog,
  DiscardPrompt,
  SheetClose,
  SheetTitle,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";

import type { EmploymentTermsStackQuery } from "@/__generated__/graphql";
import { RecordHistory } from "@/features/records";
import { WeekEditor } from "@/features/termsDisplay";
import { t } from "@/i18n";
import { ModulePart, ModulePartFailed } from "@/lib/modules";

import { DefaultPill } from "./DefaultPill";
import { PublishDialog } from "./PublishDialog";
import { TermsMenu } from "./TermsMenu";
import { TERMS_DESCRIPTION } from "./termsDescription";
import { useDiscardChanges } from "./useDiscardChanges";
import { usePlannedChanges } from "./usePlannedChanges";
import { usePublishTerms } from "./usePublishTerms";
import { useTermsEditing } from "./useTermsEditing";
import { termsSettingsParts, useModulePublish, useTermsParts } from "./termsSettingsParts";
import { WorkingWeekSection } from "./WorkingWeekSection";

type Props = {
  terms: NonNullable<EmploymentTermsStackQuery["terms"]>;
};

/**
 * One loaded set of terms: header, working week and each module's section, such as time off, then
 * their history, as a person's panel reads. One section at a time opens in place and saves
 * unpublished; Publish in the header applies every unpublished change from a date.
 */
export function TermsRecord({ terms }: Props) {
  const parts = useTermsParts(terms);
  const edits = parts.map(({ edit }) => edit);
  const editing = useTermsEditing(terms, edits);
  const planned = usePlannedChanges(terms);
  const discarding = useDiscardChanges();
  const [publishing, setPublishing] = useState(false);
  const moduleParts = useModulePublish(terms.id, null);
  const publish = usePublishTerms(terms, moduleParts, () => setPublishing(true));
  // Set once the terms are deleted, so closing their stack asks nothing.
  const deleted = useRef(false);
  const { open } = editing;
  const meta = t(terms.peopleCount === 1 ? "terms.peopleOne" : "terms.people", {
    count: String(terms.peopleCount),
  });

  return (
    <>
      <header className="flex items-center gap-4 border-b border-border px-6 py-5">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
        >
          <Briefcase size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <SheetTitle className="max-w-full truncate">{terms.name}</SheetTitle>
            {terms.isDefault && <DefaultPill />}
            {terms.hasUnpublishedChanges && <DraftPill />}
          </div>
          <p className="truncate text-[13px] text-muted-foreground">{meta}</p>
        </div>
        {terms.hasUnpublishedChanges && !open && (
          <Button onClick={publish.start} disabled={publish.publishing}>
            {t("terms.publish.publish")}
          </Button>
        )}
        <TermsMenu terms={terms} onDeleted={() => (deleted.current = true)} />
        <SheetClose render={<Button variant="ghost" size="icon" aria-label={t("terms.close")} />}>
          <X />
        </SheetClose>
      </header>

      <div className="subtle-scrollbar flex flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
        <div className="flex min-w-0 flex-col gap-8 px-6 py-6 md:flex-[2] md:overflow-y-auto">
          {/* Nothing changes while a save is on its way, so it never closes over newer edits. */}
          <fieldset
            disabled={editing.saving || discarding.discarding}
            className="flex min-w-0 flex-col gap-8"
          >
            <WorkingWeekSection
              versions={terms.workingWeek}
              unpublished={terms.unpublishedWorkingWeek}
              editor={
                editing.weekDraft && (
                  <div className="flex flex-col gap-5 rounded-xl border border-foreground p-4">
                    <WeekEditor
                      draft={editing.weekDraft}
                      current={editing.week}
                      onChange={editing.changeWeek}
                    />
                  </div>
                )
              }
              onEdit={editing.editWeek}
              onCancelPlanned={planned.askWeek}
              onDiscard={() =>
                terms.unpublishedWorkingWeek &&
                discarding.discardWeek(terms.unpublishedWorkingWeek.id)
              }
            />
            {parts.map(({ part, edit }, index) => (
              <ModulePart
                key={index}
                name={`employment terms settings ${termsSettingsParts.moduleOf(part)}`}
                loading={
                  <div className="flex flex-col gap-2.5">
                    <Skeleton className="h-12 w-60 max-w-full" />
                    {Array.from({ length: 4 }, (_, row) => (
                      <Skeleton key={row} className="h-20 rounded-xl" />
                    ))}
                  </div>
                }
                failed={<ModulePartFailed title={termsSettingsParts.moduleNameOf(part)} />}
              >
                <part.Section terms={terms} edit={edit} requestOpen={editing.requestOpen} />
              </ModulePart>
            ))}
          </fieldset>
          <RecordHistory recordType="TERMS" recordId={terms.id} description={TERMS_DESCRIPTION} />
        </div>
      </div>

      <footer className="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
        {open ? (
          <>
            <p className="mr-auto text-[13px] text-muted-foreground">{t("terms.edit.saveLine")}</p>
            <Button variant="outline" onClick={editing.close} disabled={editing.saving}>
              {t("terms.edit.cancel")}
            </Button>
            <Button
              onClick={() => void editing.save()}
              disabled={!editing.canSave || editing.saving}
            >
              {t("terms.edit.save")}
            </Button>
          </>
        ) : (
          <SheetClose render={<Button variant="outline" />}>{t("terms.close")}</SheetClose>
        )}
      </footer>

      <DiscardPrompt
        unsaved={() => !deleted.current && editing.unsaved}
        saving={editing.saving}
        changes={{ name: terms.name }}
      />
      <DiscardDialog
        open={editing.asking}
        changes={{ name: terms.name }}
        onDiscard={editing.discard}
        onKeepEditing={editing.keepEditing}
      />
      <CancelChangeDialog
        body={planned.body}
        pending={planned.pending}
        onConfirm={planned.confirm}
        onClose={planned.close}
      />
      {/* A new dialog each time it opens, so it starts from the drafts as they are then. */}
      <PublishDialog
        key={String(publishing)}
        terms={terms}
        open={publishing}
        onClose={() => setPublishing(false)}
        publish={publish.publish}
        publishing={publish.publishing}
      />
    </>
  );
}
