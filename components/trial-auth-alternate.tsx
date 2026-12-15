"use client"

import { Suspense, type ComponentProps } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { trialAuthLink, trialReturnTo } from "@/lib/trial/navigation"

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: "/auth/login" | "/auth/registro" }

function ResolvedLink({ href, ...props }: Props) {
  const next = trialReturnTo(useSearchParams().get("next"))
  return <Link href={trialAuthLink(href, next)} {...props} />
}

export function TrialAuthAlternate(props: Props) {
  return <Suspense fallback={<Link {...props} />}><ResolvedLink {...props} /></Suspense>
}
