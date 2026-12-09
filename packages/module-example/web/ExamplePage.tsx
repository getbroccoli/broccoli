import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@getbroccoli/web-sdk/data";

const ASSETS: TypedDocumentNode<{
  records: { edges: { node: { recordType: string; id: string; title: string } }[] };
}> = gql`
  query ExampleAssets {
    records(recordType: "acme.example.Asset") {
      edges {
        node {
          # The app's cache knows a record row by its record type and id.
          recordType
          id
          title
        }
      }
    }
  }
`;

/** Lists the fixture's assets through the record port. */
export function ExamplePage() {
  const { data, error } = useQuery(ASSETS);
  const assets = data?.records.edges.map(({ node }) => node);
  return (
    <>
      <header className="acmeexample:pb-6">
        {/* acmeexample:decoration-wavy is in this module's stylesheet only, so a check can see it applied. */}
        <h1
          tabIndex={-1}
          className="acmeexample:text-[26px] acmeexample:leading-tight acmeexample:font-semibold acmeexample:tracking-tight acmeexample:decoration-wavy acmeexample:outline-none"
        >
          Example module
        </h1>
      </header>
      {error ? (
        <p className="acmeexample:text-sm acmeexample:text-destructive">
          The assets could not be loaded.
        </p>
      ) : assets === undefined ? null : assets.length === 0 ? (
        <p className="acmeexample:text-sm acmeexample:text-muted-foreground">No assets yet.</p>
      ) : (
        <ul className="acmeexample:flex acmeexample:flex-col acmeexample:gap-2 acmeexample:text-sm">
          {assets.map(({ id, title }) => (
            <li key={id}>{title}</li>
          ))}
        </ul>
      )}
    </>
  );
}
