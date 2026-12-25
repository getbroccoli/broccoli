import { useNavigate } from "@getbroccoli/web-sdk/router";

/** Back to the page that opened this one, or to the catalogue when this address was opened alone. */
export function useBack() {
  const navigate = useNavigate();
  return () => {
    if (window.history.length > 1) window.history.back();
    else void navigate({ href: "/inventory" });
  };
}
