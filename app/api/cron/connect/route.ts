import { retryFlow } from "@/lib/flow-reconciliation"
import { deliverMarketing } from "@/lib/connect/omnisend"
import { checked, db, sync } from "@/lib/connect/service";
export const maxDuration = 120;
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  const now = new Date().toISOString();
  checked(await db().from("connect_states").delete().lt("expires_at", now));
  checked(
    await db()
      .from("connect_events")
      .delete()
      .eq("pending", false)
      .lt("created_at", new Date(Date.now() - 30 * 86400000).toISOString()),
  );
  const list = checked(
    await db()
      .from("connect_accounts")
      .select()
      .neq("secret", "")
      .lt("lease_until", now)
      .order("lease_until")
      .limit(10),
  );
  const client=db()
  checked(await client.from("marketing_events").update({state:"review"}).eq("state","sending").lt("available_at",now))
  const events=checked(await client.from("marketing_events").select("id").eq("state","pending")
    .lte("available_at",now).order("available_at").limit(10))
  const [results,flow,delivery]=await Promise.all([Promise.allSettled(list.map(sync)),retryFlow(client),
    Promise.allSettled(events.map(e=>deliverMarketing(client,e.id)))])
  return Response.json({
    flow, marketing:{checked:events.length,failed:delivery.filter(d=>d.status==="rejected" || d.value!=="sent").length},
    accounts: list.length,
    failed: results.filter((x) => x.status === "rejected").length,
  });
}
