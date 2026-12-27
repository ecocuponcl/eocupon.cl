/** Only allow an OAuth continuation to a first-party authorization screen. */
const authorizationId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const paths = new Set(["/oauth/authorize", "/oauth/consent"])
const keys = new Set(["authorization_id","client_id","client_name","redirect_uri","scope","state","code_challenge","code_challenge_method","response_type"])
const containsControl = (value) => [...value].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
export function oauthLoginReturnTo(value) {
  if (typeof value !== "string" || value.length > 4096 || (value.includes("\\") || value.includes("#") || containsControl(value))) return null
  const split = value.indexOf("?")
  if (split < 0 || !paths.has(value.slice(0,split))) return null
  const params = new URLSearchParams(value.slice(split+1))
  const id = params.get("authorization_id")
  if (!id || !authorizationId.test(id)) return null
  const seen = new Set()
  for (const [key, val] of params) {
    if (!keys.has(key) || seen.has(key) || containsControl(val)) return null
    seen.add(key)
  }
  if (value.slice(0,split)==="/oauth/consent" && seen.size!==1) return null
  return value.slice(0,split)+"?"+params.toString()
}
