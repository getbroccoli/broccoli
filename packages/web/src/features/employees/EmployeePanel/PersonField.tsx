import type { ComponentProps } from "react";
import { useCache, useQuery } from "@broccoli/web-sdk/data";

import { CustomFieldPersonDocument } from "@/__generated__/graphql";
import { EditableField } from "@/features/records";

import { cachedEmployeeName } from "../cache";

type Props = ComponentProps<typeof EditableField>;

/** A custom field holding a person, shown by the name of the person it holds once loaded. */
export function PersonField(props: Props) {
  const cache = useCache();
  // A person picked in the draft is already cached by the picker's search.
  useQuery(CustomFieldPersonDocument, {
    variables: { id: props.saved ?? "" },
    skip: !props.saved,
    // A renamed person shows by their new name when the panel opens again.
    fetchPolicy: "cache-and-network",
  });
  const field = { ...props.field, format: (id: string) => cachedEmployeeName(cache, id) ?? id };
  return <EditableField {...props} field={field} />;
}
