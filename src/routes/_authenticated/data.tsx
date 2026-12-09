import { createFileRoute, redirect } from "@tanstack/react-router";

// BIIZ Data now lives in Faire connaître → Mesurer → Données. Old links keep working.
export const Route = createFileRoute("/_authenticated/data")({
  beforeLoad: () => {
    throw redirect({ to: "/app", search: { v: "mesurer", s: "donnees" }, replace: true });
  },
});
