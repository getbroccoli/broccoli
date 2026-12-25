import { useQuery } from "@apollo/client/react";
import { Drawer, DrawerPlaceholder } from "@getbroccoli/web-sdk/ui";

import { DepartmentSettingsDocument } from "@/__generated__/graphql";
import { departmentColours } from "@/features/employees";
import { t } from "@/i18n";

import { DepartmentEditor } from "./DepartmentEditor";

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
    <Drawer loading={loading} onClose={onClose}>
      <DrawerPlaceholder
        loading={loading}
        message={t(error ? "settings.departments.loadFailed" : "settings.departments.notFound")}
        onRetry={error && (() => void refetch())}
      />
    </Drawer>
  );
}
