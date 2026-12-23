import type { usePersonalListViews } from "../usePersonalListViews";
import { useIsDesktop } from "../useIsDesktop";
import { ListViewChanges } from "./ListViewChanges";
import { ListViewDeleteDialog } from "./ListViewDeleteDialog";
import { ListViewPhoneMenu } from "./ListViewPhoneMenu";
import { ListViewTabs } from "./ListViewTabs";

type Props = { personal: ReturnType<typeof usePersonalListViews> };

/** A list's built-in and own views, as desktop tabs or a phone dropdown, with the open view's changes. */
export function PersonalListViews({ personal }: Props) {
  const desktop = useIsDesktop();
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {personal.reorderStatus}
      </span>
      {desktop ? <ListViewTabs personal={personal} /> : <ListViewPhoneMenu personal={personal} />}
      {personal.changed && <ListViewChanges personal={personal} />}
      <ListViewDeleteDialog
        target={personal.deleteTarget}
        onCancel={personal.cancelDelete}
        onConfirm={() => void personal.confirmDelete()}
      />
    </>
  );
}
