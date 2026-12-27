"use client"

/**
 * CouponPrepWizard
 *
 * Guía conversacional de preparación comercial de un cupón.
 * El comercio responde preguntas secuenciales sobre su producto u oferta;
 * al finalizar se redirige a /dashboard/crear con los datos precargados via
 * query params.
 *
 * Pasos:
 *   1. ¿Qué quieres promocionar? (nombre del producto/servicio)
 *   2. ¿Cuál es el beneficio para el cliente? (descuento %, precio especial o regalo)
 *   3. ¿Cuándo vence? (opcional)
 *   4. ¿Tiene condiciones? (texto libre opcional)
 *   5. Resumen + link a /dashboard/crear
 *
 * No escribe en Supabase ni hace fetch. Es un wizard local que construye los
 * params de la URL de creación de cupón.
 */

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ArrowRight, CheckCircle, Sparkles } from "lucide-react"

type Step = "nombre" | "descuento" | "vigencia" | "condiciones" | "resumen"

interface WizardState {
  titulo: string
  descuento: string
  vigencia: string
  condiciones: string
}

const DISCOUNTS = ["10", "15", "20", "25", "30", "40", "50"]

function StepHeader({ question, hint }: { question: string; hint?: string }) {
  return (
    <div className="mb-4 space-y-1">
      <p className="text-base font-semibold text-foreground">{question}</p>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function CouponPrepWizard() {
  const router = useRouter()
  const [step, setStep] = useState<Step>("nombre")
  const [state, setState] = useState<WizardState>({
    titulo: "",
    descuento: "20",
    vigencia: "",
    condiciones: "",
  })

  const update = (key: keyof WizardState, value: string) =>
    setState((s) => ({ ...s, [key]: value }))

  const next = (to: Step) => setStep(to)

  const handleFinish = () => {
    const params = new URLSearchParams()
    if (state.titulo) params.set("titulo", state.titulo.slice(0, 60))
    if (state.descuento) params.set("descuento", state.descuento)
    if (state.vigencia) params.set("vigencia", state.vigencia)
    if (state.condiciones) params.set("condiciones", state.condiciones.slice(0, 300))
    router.push("/dashboard/crear?" + params.toString())
  }

  const steps: Step[] = ["nombre", "descuento", "vigencia", "condiciones", "resumen"]
  const stepIndex = steps.indexOf(step)
  const progress = Math.round(((stepIndex + 1) / steps.length) * 100)

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {/* Barra de progreso */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Preparación de cupón</span>
          <span>{stepIndex + 1} de {steps.length}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Contenido del paso */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        {step === "nombre" && (
          <div className="space-y-4">
            <StepHeader
              question="¿Qué vas a promocionar?"
              hint="Puede ser un producto, servicio o una oferta general. Escribe el nombre como lo verá tu cliente."
            />
            <Input
              autoFocus
              placeholder="Ej: Cambio de aceite, Curso de fotografía, Mochila de senderismo…"
              value={state.titulo}
              onChange={(e) => update("titulo", e.target.value)}
              maxLength={60}
              onKeyDown={(e) => e.key === "Enter" && state.titulo.trim() && next("descuento")}
            />
            <p className="text-xs text-muted-foreground text-right">{state.titulo.length}/60</p>
            <Button
              className="w-full gap-2"
              disabled={!state.titulo.trim()}
              onClick={() => next("descuento")}
            >
              Siguiente <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {step === "descuento" && (
          <div className="space-y-4">
            <StepHeader
              question={`¿Cuánto descuento le darás a quien use "${state.titulo}"?`}
              hint="Elige un porcentaje. El cliente verá el descuento en el cupón."
            />
            <div className="flex flex-wrap gap-2">
              {DISCOUNTS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => update("descuento", d)}
                  className={
                    "rounded-lg border px-4 py-2 text-sm font-medium transition-colors " +
                    (state.descuento === d
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border hover:border-primary hover:text-primary")
                  }
                >
                  {d}%
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Otro:</span>
              <Input
                type="number"
                min="1"
                max="100"
                className="w-24"
                value={DISCOUNTS.includes(state.descuento) ? "" : state.descuento}
                placeholder="1-100"
                onChange={(e) => update("descuento", e.target.value)}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => next("nombre")}>
                ← Atrás
              </Button>
              <Button
                className="flex-1 gap-2"
                disabled={!state.descuento || Number(state.descuento) < 1}
                onClick={() => next("vigencia")}
              >
                Siguiente <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === "vigencia" && (
          <div className="space-y-4">
            <StepHeader
              question="¿Cuándo vence la oferta?"
              hint="Dejar en blanco significa que el cupón no tiene fecha límite."
            />
            <Input
              type="date"
              value={state.vigencia}
              min={new Date().toISOString().split("T")[0]}
              onChange={(e) => update("vigencia", e.target.value)}
            />
            <p className="text-sm text-muted-foreground">
              Una fecha de vencimiento genera urgencia y puede aumentar la conversión.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => next("descuento")}>
                ← Atrás
              </Button>
              <Button className="flex-1 gap-2" onClick={() => next("condiciones")}>
                Siguiente <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === "condiciones" && (
          <div className="space-y-4">
            <StepHeader
              question="¿Hay condiciones que el cliente deba conocer?"
              hint='Ej: "Válido en tienda física, una sola vez por persona, sujeto a stock." Puedes dejarlo en blanco.'
            />
            <Textarea
              rows={3}
              maxLength={300}
              placeholder="Válido hasta agotar stock. No acumulable con otras ofertas."
              value={state.condiciones}
              onChange={(e) => update("condiciones", e.target.value)}
            />
            <p className="text-xs text-muted-foreground text-right">{state.condiciones.length}/300</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => next("vigencia")}>
                ← Atrás
              </Button>
              <Button className="flex-1 gap-2" onClick={() => next("resumen")}>
                Ver resumen <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === "resumen" && (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              <p className="text-base font-semibold">Tu oferta está lista para crear</p>
            </div>
            <ul className="space-y-2 text-sm">
              <li className="flex gap-2">
                <CheckCircle className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                <div>
                  <span className="font-medium">Promoción:</span>{" "}
                  <span className="text-muted-foreground">{state.titulo}</span>
                </div>
              </li>
              <li className="flex gap-2">
                <CheckCircle className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                <div>
                  <span className="font-medium">Descuento:</span>{" "}
                  <span className="text-muted-foreground">{state.descuento}%</span>
                </div>
              </li>
              <li className="flex gap-2">
                <CheckCircle className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                <div>
                  <span className="font-medium">Vence:</span>{" "}
                  <span className="text-muted-foreground">
                    {state.vigencia
                      ? new Date(state.vigencia + "T12:00:00").toLocaleDateString("es-CL", {
                          day: "2-digit", month: "long", year: "numeric",
                        })
                      : "Sin fecha límite"}
                  </span>
                </div>
              </li>
              {state.condiciones && (
                <li className="flex gap-2">
                  <CheckCircle className="h-4 w-4 shrink-0 text-primary mt-0.5" />
                  <div>
                    <span className="font-medium">Condiciones:</span>{" "}
                    <span className="text-muted-foreground">{state.condiciones}</span>
                  </div>
                </li>
              )}
            </ul>
            <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
              Al continuar podrás agregar el nombre de tu negocio, generar el código,
              subir una imagen y publicar el cupón con su QR.
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => next("condiciones")}>
                ← Editar
              </Button>
              <Button className="flex-1 gap-2" onClick={handleFinish}>
                Crear el cupón <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
