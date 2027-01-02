import { createFileRoute } from "@tanstack/react-router";
import { trackedRedirect } from "@/lib/tracking-redirect";

export const Route = createFileRoute("/r/$code")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        return trackedRedirect(request,params.code,{
          find:async code=>{
            const {data,error}=await supabaseAdmin.from("links")
              .select("id, workspace_id, destination_url, utm_source, utm_medium, utm_campaign, utm_content")
              .eq("code",code).maybeSingle();
            if(error)throw error;
            return data;
          },
          record:async click=>{
            const {error}=await supabaseAdmin.from("clicks").insert(click);
            if(error)throw error;
          },
          reportFailure:stage=>console.error("[AXIUM tracking] "+stage+" failed"),
        });
      },
    },
  },
});
