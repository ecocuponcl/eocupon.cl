import { redirect } from "next/navigation"
export default async function Authorize({searchParams}:{searchParams:Promise<{authorization_id?:string}>}) {
  const id=(await searchParams).authorization_id
  redirect(id ? "/oauth/consent?authorization_id="+encodeURIComponent(id) : "/oauth/consent")
}
