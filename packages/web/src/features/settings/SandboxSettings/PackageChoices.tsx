import { Checkbox } from "@getbroccoli/web-sdk/ui";

import type { SandboxSettingsQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { lastUsedText } from "./sandboxText";

type Props = {
  /** The release live runs, which the new sandbox runs. */
  release: string;
  /** The module packages a build may add, newest first. */
  packages: SandboxSettingsQuery["sandboxes"]["packages"];
  /** The packages the build adds, by id. */
  selectedIds: ReadonlySet<string>;
  onSelect: (ids: ReadonlySet<string>) => void;
};

/** The module packages the build may add, each ticking into it. */
export function PackageChoices({ release, packages, selectedIds, onSelect }: Props) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-1.5 text-sm font-medium">{t("sandboxes.dialog.build")}</legend>
      <p className="text-sm text-muted-foreground">
        {packages.length > 0
          ? t("sandboxes.dialog.buildSentenceWithPackages", { release })
          : t("sandboxes.dialog.buildSentence", { release })}
      </p>
      {packages.map((entry) => (
        <label
          key={entry.id}
          className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm"
        >
          <Checkbox
            checked={selectedIds.has(entry.id)}
            onCheckedChange={(checked) => onSelect(toggled(selectedIds, entry.id, checked))}
          />
          <span>
            <span className="font-medium">
              {entry.module} {entry.version}
            </span>{" "}
            <span className="text-muted-foreground">
              {t("sandboxes.dialog.uploadedBy", {
                who: t("sandboxes.panel.agentOf", { person: entry.submittedBy }),
                when: lastUsedText(entry.submittedAt, new Date(), false).toLowerCase(),
              })}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function toggled(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}
