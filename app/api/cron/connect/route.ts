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
  const results = await Promise.allSettled(list.map(sync));
  return Response.json({
    accounts: list.length,
    failed: results.filter((x) => x.status === "rejected").length,
  });
}
