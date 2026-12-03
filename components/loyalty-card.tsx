import { Check, Gift } from "lucide-react"

interface LoyaltyCardProps {
  businessName: string
  title: string
  prize: string | null
  /** Cantidad de sellos que completan la tarjeta. */
  goal: number
  /** Sellos ya acumulados (se recorta a `goal`). */
  stamps: number
  /** Contenido del QR (normalmente la URL de la instancia del cliente). */
  qrData: string
  className?: string
}

/**
 * Tarjeta de premios: los círculos se marcan como un check a medida que el
 * comerciante sella. Sirve tal cual en el servidor y en el cliente (sin hooks).
 */
export function LoyaltyCard({
  businessName,
  title,
  prize,
  goal,
  stamps: rawStamps,
  qrData,
  className = "",
}: LoyaltyCardProps) {
  const goalSafe = Math.max(1, Math.min(30, Math.floor(goal) || 1))
  const stamps = Math.max(0, Math.min(goalSafe, Math.floor(rawStamps) || 0))
  const complete = stamps >= goalSafe

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm ${className}`}
    >
      <div className="flex items-center justify-between gap-3 bg-primary px-5 py-4 text-primary-foreground">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium uppercase tracking-wider opacity-80">
            Tarjeta de premios
          </p>
          <p className="truncate text-lg font-bold">{businessName}</p>
        </div>
        <Gift className="h-6 w-6 shrink-0" aria-hidden="true" />
      </div>

      <div className="px-5 py-5">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>

        <div
          className="mt-4 grid gap-3"
          style={{ gridTemplateColumns: "repeat(auto-fit, minmax(2.5rem, 1fr))" }}
          role="img"
          aria-label={`${stamps} de ${goalSafe} sellos`}
        >
          {Array.from({ length: goalSafe }).map((_, i) => {
            const filled = i < stamps
            return (
              <div
                key={i}
                className={`flex aspect-square items-center justify-center rounded-full border-2 ${
                  filled
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-dashed border-border bg-muted/40 text-muted-foreground"
                }`}
              >
                {filled ? (
                  <Check className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <span className="text-xs font-semibold">{i + 1}</span>
                )}
              </div>
            )
          })}
        </div>

        <div className="mt-5 flex items-center gap-4">
          <div className="shrink-0 rounded-xl border border-border bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/qr?data=${encodeURIComponent(qrData)}`}
              alt="Código QR de la tarjeta"
              width={96}
              height={96}
              className="h-24 w-24"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              {complete ? "¡Tarjeta completa!" : `Llevas ${stamps} de ${goalSafe} sellos`}
            </p>
            {prize ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {complete ? "Premio a entregar: " : "Al completarla ganas: "}
                <span className="font-medium text-foreground">{prize}</span>
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                {goalSafe - stamps} {goalSafe - stamps === 1 ? "sello" : "sellos"} para el premio
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
