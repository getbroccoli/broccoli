import { toast } from "sonner";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@getbroccoli/web-sdk/ui";

import { SetDocumentCategorySensitiveDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { type DocumentCategorySetting, rememberCategory } from "./cache";
import { scopesLine } from "./reachLine";

type Props = {
  category: DocumentCategorySetting;
  onClose: () => void;
  /** Reloads the page, after a refusal showed who gains the category changed. */
  onStale: () => void;
};

/** Asks before a sensitive category turns ordinary, naming the profiles that would gain it. */
export function TurnOrdinaryDialog({ category, onClose, onStale }: Props) {
  const cache = useCache();
  const [setSensitive, changing] = usePayloadMutation(SetDocumentCategorySensitiveDocument);
  const refusal = changing.payloadError;
  const error = refusal?.message ?? (changing.error ? t("settings.documents.saveFailed") : null);

  const makeOrdinary = async () => {
    const changed = await setSensitive({
      variables: {
        input: {
          key: category.key,
          sensitive: false,
          confirmedGainingProfileKeys: category.gainsIfOrdinary.map(({ profileKey }) => profileKey),
        },
      },
    }).catch(() => null);
    const setting = changed?.documentCategorySetting;
    if (!setting) {
      onStale();
      return;
    }
    rememberCategory(cache, setting);
    toast(t("settings.documents.nowOrdinary", { name: setting.name }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !changing.loading && onClose()}>
      <DialogContent closeLabel={t("settings.documents.close")}>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>
              {t("settings.documents.ordinaryTitle", { name: category.name })}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("settings.documents.ordinaryBody")}</p>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">{t("settings.documents.ordinaryGains")}</p>
            <ul className="flex flex-col gap-0.5 text-sm">
              {category.gainsIfOrdinary.map(({ profileKey, profileLabel, scopes }) => (
                <li key={profileKey}>
                  {profileLabel}
                  <span className="text-muted-foreground"> · {scopesLine(scopes)}</span>
                </li>
              ))}
            </ul>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button type="button" disabled={changing.loading} onClick={() => void makeOrdinary()}>
              {t("settings.documents.makeOrdinaryConfirm")}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
