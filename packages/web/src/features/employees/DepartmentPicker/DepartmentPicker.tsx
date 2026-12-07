import { useQuery } from "@apollo/client/react";

import { DepartmentPickerDocument } from "@/__generated__/graphql";
import { type FieldEditorProps, OptionsEditor } from "@/features/records";
import { t } from "@/i18n";

type Props = FieldEditorProps;

/** An editor for a person's department: a menu of the departments Settings lists, or none. The value is the department's id. */
export function DepartmentPicker(props: Props) {
  // Departments change in Settings, so the list reloads whenever the picker opens.
  const { data } = useQuery(DepartmentPickerDocument, { fetchPolicy: "cache-and-network" });
  const options = data?.departments.map(({ id, name }) => ({ value: id, label: name })) ?? [];
  return (
    <OptionsEditor
      {...props}
      field={{ ...props.field, options }}
      noneLabel={t("people.panel.department.none")}
      clearLabel={t("people.panel.department.none")}
    />
  );
}
