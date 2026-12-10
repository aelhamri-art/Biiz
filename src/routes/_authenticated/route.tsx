import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      if (
        (location.pathname === "/os" || location.pathname === "/aujourdhui") &&
        typeof window !== "undefined"
      ) {
        try {
          sessionStorage.setItem("biiz:next", location.pathname);
        } catch {
          /* storage unavailable */
        }
      }
      // AI connector consent: come back to the exact OAuth request after sign-in.
      if (location.pathname === "/oauth/authorize" && typeof window !== "undefined") {
        try {
          sessionStorage.setItem("biiz:next", window.location.pathname + window.location.search);
        } catch {
          /* storage unavailable */
        }
      }
      throw redirect({ to: location.pathname.startsWith("/sales") ? "/sales/auth" : "/auth" });
    }
    return { user: data.user };
  },
  component: () => <Outlet />,
});
