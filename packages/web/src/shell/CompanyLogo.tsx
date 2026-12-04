import { Plant } from "@phosphor-icons/react";

type Props = { url: string | null | undefined };

/** The company's logo, or Broccoli's sprout while it has none; its name always shows beside it. */
export function CompanyLogo({ url }: Props) {
  return url ? (
    <img src={url} alt="" className="size-7 shrink-0 rounded-md bg-card object-contain" />
  ) : (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground">
      <Plant size={16} weight="fill" aria-hidden />
    </span>
  );
}
