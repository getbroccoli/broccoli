import { useApolloClient } from "@apollo/client/react";

export function useCache() {
  return useApolloClient().cache;
}
