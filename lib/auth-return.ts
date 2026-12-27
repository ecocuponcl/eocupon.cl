import { oauthLoginReturnTo } from "@/lib/oauth/login-return.mjs"
import { trialReturnTo } from "@/lib/trial/navigation"

export function authReturnTo(next: string | null): string | null {
  return oauthLoginReturnTo(next) ?? trialReturnTo(next)
}

export function browserAuthReturnTo() {
  return authReturnTo(new URLSearchParams(window.location.search).get("next"))
}

export function callbackReturnTo(next: string | null) {
  return next === "/auth/nueva-contraseña" ? next : authReturnTo(next) ?? "/dashboard"
}
