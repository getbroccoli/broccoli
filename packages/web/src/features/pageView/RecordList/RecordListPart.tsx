import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import type { RecordListProps } from "@getbroccoli/web-sdk/pages";

import { RecordListView } from "./RecordListView";
import { useRowPick } from "./rowControls";

/**
 * A page's record list. With a `selection` or a `select` event, a row pick writes the row's id, or
 * its `selectionField` value, to the selection, then gives `select`. A tick writes `checkState`,
 * then gives `check`; with `change` bound to `saveField`, cells save in place.
 */
export function RecordListPart({
  element,
  bindings,
  on,
  slots,
}: ComponentRenderProps<RecordListProps>) {
  const change = on("change");
  const check = on("check");
  const pick = useRowPick(element, bindings?.selection, on("select"));
  const [, setCheck] = useBoundProp<{ id: string; value: boolean }>(
    undefined,
    bindings?.checkState,
  );
  const [picked, setPicked] = useBoundProp<unknown>(
    element.props.bulkSelection,
    bindings?.bulkSelection,
  );
  return (
    <RecordListView
      settings={element.props}
      pick={pick}
      onCheck={
        bindings?.checkState
          ? (id, value) => {
              setCheck({ id, value });
              check.emit();
            }
          : undefined
      }
      cellEdit={change.bound ? { on: element.on, emit: change.emit } : undefined}
      selection={bindings?.bulkSelection ? { picked, onChange: setPicked } : undefined}
      slots={slots}
    />
  );
}
