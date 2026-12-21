import { ArrowLeft, CaretRight } from "@phosphor-icons/react";
import { Fragment } from "react";
import { Button, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

/** One step of the path: what it is called, and how to open it. */
export type Crumb = { key: string; name: string; onOpen: () => void };

type Props = {
  crumbs: readonly Crumb[];
  /** Goes one step up; left out at the top. */
  onBack: (() => void) | undefined;
};

/**
 * The open place's path on its own toolbar row, as it can be long: back, then each step. At the
 * top it is the one step, naming the place.
 */
export function FolderBreadcrumb({ crumbs, onBack }: Props) {
  return (
    <nav
      aria-label={t("documents.folders.path")}
      className="-mx-3 flex min-h-11 basis-[calc(100%+1.5rem)] items-center border-t px-3 pt-2"
    >
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[13px]">
        {onBack && (
          <li>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("documents.folders.back")}
              onClick={onBack}
            >
              <ArrowLeft />
            </Button>
          </li>
        )}
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.key}>
            {index > 0 && (
              <li aria-hidden className="text-muted-foreground">
                <CaretRight size={12} />
              </li>
            )}
            <li className="min-w-0">
              {index === crumbs.length - 1 ? (
                <span aria-current="page" className="block truncate font-medium">
                  {crumb.name}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={crumb.onOpen}
                  className="block max-w-48 truncate text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {crumb.name}
                </button>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

type ScopeProps = {
  place: string;
  everywhere: boolean;
  onChange: (everywhere: boolean) => void;
};

/** Where a search looks: the open folder and those below it, or every folder of the section. */
export function SearchScope({ place, everywhere, onChange }: ScopeProps) {
  return (
    <Tabs
      value={everywhere ? "everywhere" : "here"}
      onValueChange={(value) => onChange(value === "everywhere")}
    >
      <TabsList variant="segmented" aria-label={t("documents.folders.scope")}>
        <TabsTab value="here" variant="segmented">
          {t("documents.folders.inPlace", { place })}
        </TabsTab>
        <TabsTab value="everywhere" variant="segmented">
          {t("documents.folders.everywhere")}
        </TabsTab>
      </TabsList>
    </Tabs>
  );
}
