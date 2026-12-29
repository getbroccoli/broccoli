import type { ReactNode } from "react";

import { PersonalListViews } from "./PersonalListViews";
import type { usePersonalListViews } from "./usePersonalListViews";

type Props = {
  personal: ReturnType<typeof usePersonalListViews>;
  hasViews: boolean;
  count: ReactNode;
  /** The list's own buttons, such as New issue. */
  actions: ReactNode;
};

/** The row above a list: its views on the left, the list's own actions on the right. */
export function RecordListViewsRow({ personal, hasViews, count, actions }: Props) {
  if (!hasViews && !actions) return null;
  return (
    // An action may render nothing, so a row holding only that takes no space.
    <div className="flex flex-wrap items-center gap-2 has-[>:only-child:empty]:hidden">
      {hasViews && <PersonalListViews personal={personal} />}
      {count}
      {actions && <div className="ml-auto flex flex-wrap gap-2 empty:hidden">{actions}</div>}
    </div>
  );
}
