import { useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@getbroccoli/web-sdk/ui";
import { use } from "react";
import { toast } from "sonner";

import { type LabelColour, PageRecordAccessDocument } from "@/__generated__/graphql";
import { ColourDot, LABEL_COLOURS } from "@/features/labels";
import { t } from "@/i18n";

import { idOf } from "./idOf";
import { InMenu } from "./inMenu";
import { OptionIcon } from "./OptionIcon";
import { useSetRecordColour } from "./useSetRecordColour";

type Props = { recordType: string; recordId: unknown; icon?: string };

/** A menu's Set colour item, for whoever may set it: None or one of the label colours. */
export function RecordColourPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, icon } = element.props;
  const id = idOf(recordId);
  const inMenu = use(InMenu);
  const [setColour] = useSetRecordColour();
  const { data, error, refetch } = useQuery(PageRecordAccessDocument, {
    variables: { recordType, ids: id ? [id] : [] },
    skip: !id,
  });
  // The page check allows the part only in a menu.
  if (!id || !inMenu) return null;
  const label = t("processes.page.setColour");
  if (error && !data) {
    return (
      <DropdownMenuItem ref={inMenu} closeOnClick={false} onClick={() => void refetch()}>
        {t("processes.page.retryMenuAction", { label })}
      </DropdownMenuItem>
    );
  }
  const record = data?.recordsByIds[0];
  if (!record?.canSetColour) return null;
  // The menu closes on the pick and takes this item with it, so a failure shows as a toast.
  const save = (colour: LabelColour | null) =>
    setColour({ variables: { input: { recordType, recordId: id, colour } } }).catch(() =>
      toast.error(t("processes.page.setColourFailed")),
    );
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger ref={inMenu}>
        {icon && <OptionIcon name={icon} />}
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-auto max-w-80">
        <DropdownMenuRadioGroup
          value={record.colour ?? null}
          onValueChange={(colour: LabelColour | null) => void save(colour)}
        >
          <DropdownMenuRadioItem value={null} closeOnClick>
            <span aria-hidden className="size-2 shrink-0" />
            {t("processes.page.noColour")}
          </DropdownMenuRadioItem>
          {LABEL_COLOURS.map((colour) => (
            <DropdownMenuRadioItem key={colour} value={colour} closeOnClick>
              <ColourDot colour={colour} />
              {t(`labels.colour.${colour}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
