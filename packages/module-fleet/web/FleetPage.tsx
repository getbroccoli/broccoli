import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@broccoli/web-sdk/data";

const TRUCKS: TypedDocumentNode<{
  records: { edges: { node: { id: string; title: string } }[] };
}> = gql`
  query FleetTrucks {
    records(recordType: "acme.fleet.Truck") {
      edges {
        node {
          id
          title
        }
      }
    }
  }
`;

/** The fleet's trucks, by name. */
export function FleetPage() {
  const { data } = useQuery(TRUCKS);
  const trucks = data?.records.edges.map(({ node }) => node) ?? [];
  return (
    <>
      <header className="acmefleet:pb-6">
        {/* acmefleet:decoration-wavy is in this module's stylesheet only, so a check can see it applied. */}
        <h1 className="acmefleet:text-[26px] acmefleet:leading-tight acmefleet:font-semibold acmefleet:tracking-tight acmefleet:decoration-wavy">
          Fleet
        </h1>
      </header>
      {trucks.length === 0 ? (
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
