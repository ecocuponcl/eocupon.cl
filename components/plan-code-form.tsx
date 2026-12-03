"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { CheckCircle2, AlertCircle, Loader2, Ticket } from "lucide-react"

/**
 * Canje de un código de prueba de plan (Pro/Business por X días) que el
 * comerciante recibió por correo o WhatsApp.
 */
export function PlanCodeForm() {
  const router = useRouter()
  const [code, setCode] = useState("")
  const [state, setState] = useState<
    { status: "idle" | "loading" } | { status: "ok"; plan: string } | { status: "error"; message: string }
  >({ status: "idle" })

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const value = code.trim()
    if (!value) return

    setState({ status: "loading" })
    try {
      const res = await fetch("/api/plan-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      })
      const data = await res.json()

      if (!res.ok) {
        setState({ status: "error", message: data.error ?? "No se pudo canjear el código." })
        return
      }

      setState({ status: "ok", plan: data.plan })
      setCode("")
      router.refresh()
    } catch {
      setState({ status: "error", message: "Error de conexión." })
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Ej: ECO-7F3K9Q"
          className="font-mono"
          aria-label="Código de prueba"
        />
        <Button type="submit" disabled={state.status === "loading" || !code.trim()} className="gap-2">
          {state.status === "loading" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Ticket className="h-4 w-4" />
          )}
          Canjear
        </Button>
      </form>

      {state.status === "ok" && (
        <p className="flex items-center gap-2 text-sm text-primary">
          <CheckCircle2 className="h-4 w-4" />
          Listo: se activó el plan {state.plan === "business" ? "Business" : "Pro"} en tu cuenta.
        </p>
      )}
      {state.status === "error" && (
        <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
          <AlertCircle className="h-4 w-4" />
          {state.message}
        </p>
      )}
    </div>
  )
}
