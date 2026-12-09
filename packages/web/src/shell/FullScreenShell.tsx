import { useQuery } from "@apollo/client/react";
import { CaretLeft } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { WorkspaceMenuDocument } from "@getbroccoli/web-sdk/graphql";
import { buttonVariants } from "@getbroccoli/web-sdk/ui";

import { ActingAsBanner } from "@/features/actingAs";
import { t } from "@/i18n";

import { FullScreenFrame } from "./FullScreenFrame";

type Props = { children: ReactNode };

/** The full-screen frame for a signed-in person: their company, and the way back to the app. */
export function FullScreenShell({ children }: Props) {
  const company = useQuery(WorkspaceMenuDocument).data?.company;
  return (
    <FullScreenFrame
      company={company}
      banner={<ActingAsBanner />}
      backLink={
        <Link to="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <CaretLeft weight="bold" aria-hidden />
          {t("nav.backToBroccoli")}
        </Link>
      }
    >
      {children}
    </FullScreenFrame>
  );
}
