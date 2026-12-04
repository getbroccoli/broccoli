import { useQuery } from "@apollo/client/react";

import { LocationPickerDocument } from "@/__generated__/graphql";
import { type FieldEditorProps, OptionsEditor } from "@/features/records";
import { t } from "@/i18n";

type Props = FieldEditorProps;

/** An editor for a person's location: a menu of the locations Settings lists, or none. The value is the location's id. */
export function LocationPicker(props: Props) {
  // Locations change in Settings, so the list reloads whenever the picker opens.
  const { data } = useQuery(LocationPickerDocument, { fetchPolicy: "cache-and-network" });
  const options = data?.locations.map(({ id, name }) => ({ value: id, label: name })) ?? [];
  return (
    <OptionsEditor
      {...props}
      field={{ ...props.field, options }}
      noneLabel={t("people.panel.location.none")}
      clearLabel={t("people.panel.location.none")}
    />
  );
}
