import { t } from "../../copy";
import { buttonVariants } from "../../ui";

type Props = {
  name: string;
  url: string;
  mimeType: string;
  opensInline: boolean;
};

/** A file's body: a PDF in a frame, an image fitted, any other type a message and a Download button. */
export function FilePreview({ name, url, mimeType, opensInline }: Props) {
  if (!opensInline) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-sm text-sm text-muted-foreground">{t("filePreview.noPreview")}</p>
        <a
          href={url}
          download={name}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          {t("filePreview.download")}
        </a>
      </div>
    );
  }
  if (mimeType === "application/pdf") {
    return <iframe src={url} title={name} className="size-full" />;
  }
  return (
    <div className="flex flex-1 overflow-auto p-4">
      <img src={url} alt={name} className="m-auto max-h-full max-w-full object-contain" />
    </div>
  );
}
