import { t } from "../../copy";
import { buttonVariants } from "../../ui";

type Props = {
  message: string;
  name: string;
  url: string;
};

/** A file the preview cannot show, with its message and a Download button. */
export function PreviewUnavailable({ message, name, url }: Props) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
      <a href={url} download={name} className={buttonVariants({ size: "sm", variant: "outline" })}>
        {t("filePreview.download")}
      </a>
    </div>
  );
}
