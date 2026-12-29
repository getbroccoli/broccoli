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
import { changeFailureText } from "@/features/documents";
import { type MessageKey, t } from "@/i18n";

import { affectedProfiles } from "./affectedProfiles";
import { type DocumentCategorySetting, rememberCategory } from "./cache";
import { scopesLine } from "./reachLine";

type Props = {
  category: DocumentCategorySetting;
  /** What the category turns into. */
  sensitive: boolean;
  onClose: () => void;
  /** Reloads the page, after a refusal showed who gains or loses the category changed. */
  onStale: () => void;
};

/** Asks before a category turns sensitive or ordinary, naming the profiles that would lose or gain it. */
export function ChangeSensitivityDialog({ category, sensitive, onClose, onStale }: Props) {
  const cache = useCache();
  const [setSensitive, changing] = usePayloadMutation(SetDocumentCategorySensitiveDocument);
  const error = changeFailureText(changing);
  const copy = sensitive ? SENSITIVE_COPY : ORDINARY_COPY;
  const affected = affectedProfiles(category, sensitive);

  const change = async () => {
    const changed = await setSensitive({
      variables: {
        input: {
          key: category.key,
          sensitive,
          [sensitive ? "confirmedLosingProfileKeys" : "confirmedGainingProfileKeys"]: affected.map(
            ({ profileKey }) => profileKey,
          ),
        },
      },
    }).catch(() => null);
    const setting = changed?.documentCategorySetting;
    if (!setting) {
      onStale();
      return;
    }
    rememberCategory(cache, setting);
    toast(t(copy.done, { name: setting.name }));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !changing.loading && onClose()}>
      <DialogContent closeLabel={t("settings.documents.close")}>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t(copy.title, { name: category.name })}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t(copy.body)}</p>
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">{t(copy.affected)}</p>
            <ul className="flex flex-col gap-0.5 text-sm">
              {affected.map(({ profileKey, profileLabel, scopes }) => (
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
            <DialogClose render={<Button type="button" variant="ghost" />}>
              {t("settings.documents.cancel")}
            </DialogClose>
            <Button type="button" disabled={changing.loading} onClick={() => void change()}>
              {t(copy.confirm)}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Copy = Record<"title" | "body" | "affected" | "confirm" | "done", MessageKey>;

const SENSITIVE_COPY: Copy = {
  title: "settings.documents.sensitiveTitle",
  body: "settings.documents.sensitiveBody",
  affected: "settings.documents.sensitiveLoses",
  confirm: "settings.documents.makeSensitive",
  done: "settings.documents.nowSensitive",
};

const ORDINARY_COPY: Copy = {
  title: "settings.documents.ordinaryTitle",
  body: "settings.documents.ordinaryBody",
  affected: "settings.documents.ordinaryGains",
  confirm: "settings.documents.makeOrdinaryConfirm",
  done: "settings.documents.nowOrdinary",
};
