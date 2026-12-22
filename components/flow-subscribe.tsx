"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"

type PlanKey = "pro" | "business"

export interface SubscribeOption {
  key: PlanKey
  label: string
  price: number
}

/**
 * Botones de suscripción por plan (pago mensual). El periodo anual no se
 * ofrece en la interfaz hasta definir su precio comercial para el nuevo
 * modelo; la API de Flow sigue soportándolo para el plan Instagram.
 */
export function FlowSubscribe({
  plans,
  disabled,
}: {
  plans: SubscribeOption[]
  disabled?: boolean
}) {
  const [loading, setLoading] = useState<PlanKey | null>(null)
  const [error, setError] = useState<string | null>(null)

  const format = (value: number) => `$${value.toLocaleString("es-CL")}`

  async function start(plan: PlanKey) {
    setLoading(plan)
    setError(null)

    try {
      const response = await fetch("/api/flow/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan, period: "mensual" }),
      })
      const json = (await response.json().catch(() => ({}))) as { url?: string; error?: string }

      if (!response.ok || !json.url) {
        throw new Error(json.error ?? "No se pudo iniciar el cobro.")
      }

      window.location.assign(json.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo iniciar el cobro.")
      setLoading(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        {plans.map((plan) => (
          <Button
            key={plan.key}
            type="button"
            variant={plan.key === "pro" ? "outline" : "default"}
            disabled={disabled || loading !== null}
            onClick={() => start(plan.key)}
          >
            {loading === plan.key
              ? "Abriendo Flow…"
              : `${plan.label} · ${format(plan.price)}/mes con IVA`}
          </Button>
        ))}
      </div>

      {disabled ? (
        <p className="text-sm text-muted-foreground">Guarda el RUT del comercio antes de suscribirte.</p>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
