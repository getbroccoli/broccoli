// What modules use from TanStack Router, so they never import it directly.
export {
  Link,
  Outlet,
  stripSearchParams,
  useNavigate,
  useParams,
  useRouteContext,
  useRouter,
  useRouterState,
  useSearch,
} from "@tanstack/react-router";

export { personPath } from "./personPath";
