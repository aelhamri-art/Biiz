import { createFileRoute } from "@tanstack/react-router";
import { OsApp } from "@/components/os/os-app";

export const Route = createFileRoute("/_authenticated/os")({
  head: () => ({ meta: [{ title: "BIIZ OS — Tour de contrôle" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: OsRoute,
});
function OsRoute() {
  const { user } = Route.useRouteContext();
  return <OsApp userId={user.id} />;
}
