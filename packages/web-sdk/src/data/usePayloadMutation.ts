import type {
  ApolloCache,
  ApolloClient,
  DocumentNode,
  MutationFetchPolicy,
  MutationUpdaterFunction,
  OperationVariables,
  TypedDocumentNode,
} from "@apollo/client";
import { useApolloClient, useMutation } from "@apollo/client/react";
import { useCallback, useRef, useState } from "react";

import { payloadOf } from "./payloadOf";

/** A mutation's expected failure; `payloadError` is the payload's `error` as selected. */
export class PayloadFailure<PayloadError> extends Error {
  constructor(readonly payloadError: PayloadError) {
    super("The mutation returned an error.");
    this.name = "PayloadFailure";
  }
}

/**
 * Runs a mutation and resolves with its payload (RULE51 in docs/code-quality.md), or rejects
 * with a `PayloadFailure` when the payload carries an `error`, as on a top-level error. Next to
 * Apollo's state, `payloadError` holds the latest run's payload error for display.
 */
export function usePayloadMutation<Data, Variables extends OperationVariables>(
  document: TypedDocumentNode<Data, Variables>,
  options?: {
    update?: MutationUpdaterFunction<Data, Variables, ApolloCache>;
    /** Refetch active queries after success; repeat a pending read once it settles. */
    refetch?: RefetchQuery[];
    /** Wait for the refresh before resolving and ending `loading`; defaults to true. */
    awaitRefetch?: boolean;
    /** "no-cache" keeps a result the cache must not hold, such as a secret shown once. */
    fetchPolicy?: MutationFetchPolicy;
  },
) {
  const client = useApolloClient();
  const refetch = options?.refetch;
  const awaitRefetch = options?.awaitRefetch ?? true;
  // Only `update` and `fetchPolicy` reach Apollo: its other options could treat a payload error as success.
  const [mutate, { reset: resetMutation, ...state }] = useMutation(document, {
    update: options?.update,
    fetchPolicy: options?.fetchPolicy,
  });
  const [payloadError, setPayloadError] = useState<PayloadErrorOf<Data> | null>(null);
  const [refetching, setRefetching] = useState(false);
  // Only the latest run, and none after `reset`, may show its payload error.
  const latestRun = useRef(0);

  const run = useCallback(
    async (...[runOptions]: RunOptions<Variables>) => {
      const thisRun = ++latestRun.current;
      setPayloadError(null);
      // A fresh object, so only the variables reach Apollo, whatever else `runOptions` holds.
      // The cast bridges Apollo's generic tuple type, which `RunOptions` matches for variables.
      const apolloOptions = { variables: runOptions?.variables };
      const { data } = await mutate(...([apolloOptions] as Parameters<typeof mutate>));
      const { payload, error } = payloadOf(data);
      if (error) {
        // The document's generated type describes the error `payloadOf` read from its data.
        if (thisRun === latestRun.current)
          setPayloadError(error as unknown as PayloadErrorOf<Data>);
        throw new PayloadFailure(error);
      }
      if (refetch) {
        await refetchCurrent(
          client,
          refetch,
          { query: document, data, variables: runOptions?.variables },
          awaitRefetch ? setRefetching : undefined,
        );
      }
      return payload as PayloadOf<Data>;
    },
    [mutate, client, document, refetch, awaitRefetch],
  );

  const reset = useCallback(() => {
    latestRun.current++;
    setPayloadError(null);
    resetMutation();
  }, [resetMutation]);

  return [run, { ...state, loading: state.loading || refetching, payloadError, reset }] as const;
}

/** An active query to refetch, by its document or its operation name. */
export type RefetchQuery = DocumentNode | string;

/** The variables; required when the mutation has a required one, which `Record<string, never>` lacks. */
type RunOptions<Variables> =
  Record<string, never> extends Variables
    ? [options?: { variables?: Variables }]
    : [options: { variables: Variables }];
/** A mutation's payload, directly in the root or under its namespace. */
type PayloadOf<Data> =
  ValueOf<Data> extends { error?: unknown } ? ValueOf<Data> : ValueOf<ValueOf<Data>>;
type ValueOf<T> = T[Exclude<keyof T, "__typename">];
/** The payload's selected `error`, when the mutation has one. */
type PayloadErrorOf<Data> =
  PayloadOf<Data> extends { error?: infer Error } ? NonNullable<Error> : never;

/** Refreshes each active query, shielding a background completion from older responses meanwhile. */
async function refetchCurrent(
  client: ApolloClient,
  include: RefetchQuery[],
  payload: { query: DocumentNode; data: unknown; variables?: OperationVariables },
  setLoading?: (loading: boolean) => void,
): Promise<void> {
  const layer = !setLoading ? `broccoli:mutation-refresh:${++nextRefreshLayer}` : null;
  if (layer) {
    client.cache.recordOptimisticTransaction(
      (cache) => cache.writeQuery({ id: "ROOT_MUTATION", ...payload }),
      layer,
    );
  }
  const refreshes = client.refetchQueries({
    include,
    onQueryUpdated: async (query) => {
      const pending = query.getCurrentResult().loading;
      await query.refetch().catch(() => undefined);
      if (pending && layer) {
        // Keep the acknowledged result even if the fresh read fails after an older one arrived.
        client.cache.writeQuery({ id: "ROOT_MUTATION", ...payload });
        client.cache.evict({ id: "ROOT_MUTATION" });
      }
      if (pending && query.hasObservers()) await query.refetch();
    },
  });
  // One failed read must not end another read's wait.
  const refreshed = Promise.allSettled(refreshes.results).finally(() => {
    if (layer) client.cache.removeOptimistic(layer);
  });
  if (setLoading) {
    setLoading(true);
    await refreshed;
    setLoading(false);
  }
}

let nextRefreshLayer = 0;
