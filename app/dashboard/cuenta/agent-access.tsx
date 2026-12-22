"use client"
import { useState } from "react"
import { type Capability, capabilities } from "@/lib/agent-permissions"
export function AgentAccess({ id, permissions }: { id: string; permissions: Capability[] }) {
  const [status, setStatus] = useState("")
  async function revoke() {
    setStatus("Revocando…")
    const result = await fetch("/api/oauth/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", clientId: id }),
    }).catch(() => null)
    setStatus(result?.ok ? "Revocado" : "No se pudo revocar. Intenta nuevamente.")
  }
  return (
    <div className="space-y-2 break-words">
      <p>
        {id} · {permissions.map((p) => capabilities[p]).join(", ")}
      </p>
      <button disabled={status === "Revocado" || status === "Revocando…"} onClick={revoke}>
        Revocar acceso a Ecocupon
      </button>
      <p role="status">{status}</p>
    </div>
  )
}
