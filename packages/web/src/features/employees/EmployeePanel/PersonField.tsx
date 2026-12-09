import type { ComponentProps } from "react";
import { useCache } from "@getbroccoli/web-sdk/data";

import { EditableField } from "@/features/records";

import { cachedEmployeeName } from "../cache";

type Props = ComponentProps<typeof EditableField>;

/**
 * A custom field holding a person, shown by their name once cached: the panel loads the names of
 * all its people with `useCustomFieldPeople`, and the picker caches the one it picks.
 */
export function PersonField(props: Props) {
  const cache = useCache();
  const field = { ...props.field, format: (id: string) => cachedEmployeeName(cache, id) ?? id };
  return <EditableField {...props} field={field} />;
}
