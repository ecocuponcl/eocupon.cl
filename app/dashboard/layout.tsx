import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { DashboardNav } from "@/components/dashboard-nav"
import { effectivePlan, limitsFor } from "@/lib/plans"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect("/auth/login")
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan_type, trial_ends_at, plan_ends_at")
    .eq("id", user.id)
    .single()

  const plan = effectivePlan(profile?.plan_type, profile?.trial_ends_at, profile?.plan_ends_at)
  const { catalogAccess } = limitsFor(plan)

  return (
    <div className="min-h-screen bg-background lg:flex">
      <DashboardNav user={user} catalogEnabled={catalogAccess} sidebar />
      <main className="container mx-auto min-w-0 flex-1 px-4 py-8">
        {children}
      </main>
    </div>
  )
}
