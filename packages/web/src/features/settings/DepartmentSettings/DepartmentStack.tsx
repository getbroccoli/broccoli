import { useQuery } from "@apollo/client/react";
import { X } from "@phosphor-icons/react";
import {
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";

import { DepartmentSettingsDocument } from "@/__generated__/graphql";
import { departmentColours } from "@/features/employees";
import { t } from "@/i18n";

import { DEPARTMENT_SHEET, DepartmentEditor } from "./DepartmentEditor";

type Props = {
  /** Null: a new department. */
  departmentId: string | null;
  onClose: () => void;
};

/** One department over the table, or a new one: its name. */
export function DepartmentStack({ departmentId, onClose }: Props) {
  const { data, error, loading, refetch } = useQuery(DepartmentSettingsDocument);
  const department = data?.departments.find(({ id }) => id === departmentId) ?? null;
  const colour =
    data && department ? departmentColours(data.departments).get(department.id) : undefined;

  if (data && (departmentId === null || department)) {
    return (
      <DepartmentEditor
        key={departmentId ?? "new"}
        department={department}
        colour={colour}
        onClose={onClose}
      />
    );
  }
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined} className={DEPARTMENT_SHEET}>
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between">
            <SheetTitle className="text-base">
              {loading ? <Skeleton className="h-6 w-48" /> : null}
              {!loading &&
                t(error ? "settings.departments.loadFailed" : "settings.departments.notFound")}
            </SheetTitle>
            <SheetClose
              render={
                <Button variant="ghost" size="icon" aria-label={t("settings.departments.close")} />
              }
            >
              <X />
            </SheetClose>
          </div>
          {!loading && error && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => void refetch()}
            >
              {t("settings.departments.retry")}
            </Button>
          )}
          {loading && <Skeleton className="h-40 w-full" />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
