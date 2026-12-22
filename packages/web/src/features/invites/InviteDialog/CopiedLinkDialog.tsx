import { Dialog, DialogContent } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { LocalAddressNote } from "../LocalAddressNote";
import { type CopiedLink, CopyLinks } from "./CopyLinks";

export type { CopiedLink };

type Props = {
  /** The link to show; none closes the dialog. */
  link: CopiedLink | null;
  onClose: () => void;
};

/** A new invite link made from a person's panel, shown once to copy. */
export function CopiedLinkDialog({ link, onClose }: Props) {
  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="m" closeLabel={t("invites.dialog.close")}>
        <LocalAddressNote />
        {link && <CopyLinks links={[link]} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
