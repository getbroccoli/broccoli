import type { ApolloCache } from "@apollo/client";

/** Shows an uploaded logo on the cached company, before the company is read again. */
export function rememberCompanyLogo(
  cache: ApolloCache,
  companyId: string,
  logoUrl: string | null,
): void {
  const id = cache.identify({ __typename: "Company", id: companyId });
  if (!id) return;
  cache.modify({ id, fields: { logoUrl: () => logoUrl } });
}
