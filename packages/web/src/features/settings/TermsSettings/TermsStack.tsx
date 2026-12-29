import { useQuery } from "@apollo/client/react";
import { Drawer, DrawerPlaceholder } from "@getbroccoli/web-sdk/ui";

import { EmploymentTermsStackDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { TermsRecord } from "./TermsRecord";

type Props = {
  termsId: string;
  onClose: () => void;
};

/** One set of terms over the list: what its people work and get, read-only, with its history. */
export function TermsStack({ termsId, onClose }: Props) {
  // Types added in Settings › Time off join every terms, so a stack reloads whenever shown.
  const { data, error, loading, refetch } = useQuery(EmploymentTermsStackDocument, {
    variables: { id: termsId },
    fetchPolicy: "cache-and-network",
  });

  return (
    <Drawer onClose={onClose}>
      {data?.terms ? (
        <TermsRecord key={data.terms.id} terms={data.terms} />
      ) : (
        <DrawerPlaceholder
          loading={loading}
          message={t(error ? "terms.loadFailed" : "terms.notFound")}
          onRetry={error && (() => void refetch())}
        />
      )}
    </Drawer>
  );
}
