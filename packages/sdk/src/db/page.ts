/** Relay page arguments as a client sends them. */
export interface PageArgs {
  first?: number;
  after?: string | null;
}

/** One page of a Relay connection. */
export interface Connection<T> {
  edges: { cursor: string; node: T }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}
