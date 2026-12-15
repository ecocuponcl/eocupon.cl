export const trialUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function trialPath(ref?: string | null) {
  return ref && trialUuid.test(ref) ? "/prueba?ref=" + ref.toLowerCase() : "/prueba"
}

export function trialReturnTo(value: string | null) {
  if (value === "/prueba") return value
  const prefix = "/prueba?ref="
  if (value?.startsWith(prefix) && trialUuid.test(value.slice(prefix.length))) {
    return trialPath(value.slice(prefix.length))
  }
  return null
}

export function browserTrialReturnTo() {
  return trialReturnTo(new URLSearchParams(window.location.search).get("next"))
}

export function trialAuthLink(path: string, next: string | null) {
  return next ? path + "?" + new URLSearchParams({ next }).toString() : path
}
