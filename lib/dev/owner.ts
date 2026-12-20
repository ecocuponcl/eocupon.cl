import "server-only"

import { notFound, redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export async function requireDevPlanOwner(path: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect(`/auth/login?next=${encodeURIComponent(path)}`)

  const ownerEmail = process.env.DEV_PLAN_EMAIL?.trim().toLowerCase()
  if (!ownerEmail || (user.email ?? "").toLowerCase() !== ownerEmail) notFound()
}
