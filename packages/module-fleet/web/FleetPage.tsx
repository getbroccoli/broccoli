import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@broccoli/web-sdk/data";

const TRUCKS: TypedDocumentNode<{
  records: { edges: { node: { recordType: string; id: string; title: string } }[] };
}> = gql`
  query FleetTrucks {
    records(recordType: "acme.fleet.Truck") {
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

/** The fleet's trucks, by name. */
export function FleetPage() {
  const { data, error } = useQuery(TRUCKS);
  const trucks = data?.records.edges.map(({ node }) => node);
  return (
    <>
      <header className="acmefleet:pb-6">
        {/* acmefleet:decoration-wavy is in this module's stylesheet only, so a check can see it applied. */}
        <h1
          tabIndex={-1}
          className="acmefleet:text-[26px] acmefleet:leading-tight acmefleet:font-semibold acmefleet:tracking-tight acmefleet:decoration-wavy acmefleet:outline-none"
        >
          Fleet
        </h1>
      </header>
      {error ? (
        <p className="acmefleet:text-sm acmefleet:text-destructive">
          The trucks could not be loaded.
        </p>
      ) : trucks === undefined ? null : trucks.length === 0 ? (
        <p className="acmefleet:text-sm acmefleet:text-muted-foreground">No trucks yet.</p>
      ) : (
        <ul className="acmefleet:flex acmefleet:flex-col acmefleet:gap-2 acmefleet:text-sm">
          {trucks.map(({ id, title }) => (
            <li key={id}>{title}</li>
          ))}
        </ul>
      )}
    </>
  );
}
