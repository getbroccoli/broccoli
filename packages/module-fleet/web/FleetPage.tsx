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
      <header className="pb-6">
        {/* decoration-wavy is in this module's stylesheet only, so a check can see it applied. */}
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight decoration-wavy">
          Fleet
        </h1>
      </header>
      {trucks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No trucks yet.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {trucks.map(({ id, title }) => (
            <li key={id}>{title}</li>
          ))}
        </ul>
      )}
    </>
  );
}
