import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { effectivePlan, limitsFor } from "@/lib/plans"
import { RewardsManager } from "@/components/rewards-manager"

export default async function RewardsPage() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect("/auth/login")
  const [{ data: profile }, { data: cards, error }, { data: databaseReady }] = await Promise.all([
    db.from("profiles").select("plan_type,trial_ends_at,plan_ends_at,business_name").eq("id", user.id).maybeSingle(),
    db.from("coupons").select("id,title,business_name,loyalty_goal,loyalty_prize,is_public,expires_campaign_at,description,discount_percentage")
      .eq("user_id", user.id).not("loyalty_goal", "is", null).order("created_at", { ascending: false }),
    db.rpc("rewards_standalone_ready"),
  ])
  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  return <RewardsManager
    cards={cards ?? []}
    loadError={!!error}
    businessName={profile?.business_name || user.user_metadata?.business_name || ""}
    plan={plan}
    canCreate={limitsFor(plan).loyalty}
    databaseReady={databaseReady === true}
    canLink={limitsFor(plan).jumpseller}
  />
}
