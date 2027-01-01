"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Search,
  ArrowLeft,
  Clock,
  User,
  Phone,
  Loader2,
  ScanLine,
} from "lucide-react"
import { QrScanner } from "@/components/qr-scanner"
import { extractInstanceQr } from "@/lib/rewards-qr"

type RedeemState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "already_redeemed"; consumer_name: string; redeemed_at: string }
  | { status: "expired" | "inactive" | "not_found"; message: string }
  | { status: "ready"; consumer_name: string; consumer_phone: string | null; coupon_title: string }
  | { status: "reward_ready"; consumer_name: string; stamps: number; goal: number }
  | { status: "success"; consumer_name: string; redeemed_at: string; coupon_title: string; stamps?: number; goal?: number }
  | { status: "error"; message: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function ValidarPage() {
  const params = useParams()
  const couponId = params.id as string

  const [instanceCode, setInstanceCode] = useState("")
  const [redeemState, setRedeemState] = useState<RedeemState>({ status: "idle" })
  const [couponInfo, setCouponInfo] = useState<{
    title: string
    redemption_period: string | null
    loyalty_goal: number | null
    loyalty_prize: string | null
  } | null>(null)
  const [lastInstanceId, setLastInstanceId] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [pendingRequestId, setPendingRequestId] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const delivering = useRef(false)

  // Cargar info del cupón al montar
  useEffect(() => {
    async function loadCoupon() {
      const supabase = createClient()
      const { data } = await supabase
        .from("coupons")
        .select("title, redemption_period, business_name, loyalty_goal, loyalty_prize")
        .eq("id", couponId)
        .maybeSingle()
      if (data) setCouponInfo(data)
    }
    if (UUID_RE.test(couponId)) loadCoupon()
  }, [couponId])

  // Verificar instancia sin confirmar
  const verifyInstance = useCallback(async (code: string) => {
    if (!UUID_RE.test(code)) {
      setRedeemState({ status: "error", message: "El código no tiene el formato correcto" })
      return
    }

    setRedeemState({ status: "loading" })

    try {
      const res = await fetch(`/api/redeem?instance_id=${code}&coupon_id=${couponId}`)
      const data = await res.json()

      if (res.status === 404) {
        setRedeemState({ status: "not_found", message: "Código no encontrado" })
        return
      }
      if (res.status === 410) {
        setRedeemState({ status: "expired", message: data.error })
        return
      }
      if (res.status === 409 && data.code === "already_redeemed") {
        setRedeemState({
          status: "already_redeemed",
          consumer_name: data.consumer_name ?? "Cliente",
          redeemed_at: data.last_redeemed_at ?? new Date().toISOString(),
        })
        return
      }
      if (!res.ok) {
        setRedeemState({ status: "error", message: data.error ?? "Error al verificar" })
        return
      }

      if (data.reward_ready) {
        setLastInstanceId(code)
        setRedeemState({ status: "reward_ready", consumer_name: data.consumer_name, stamps: data.stamps, goal: data.goal })
        return
      }
      setRedeemState({
        status: "ready",
        consumer_name: data.consumer_name,
        consumer_phone: data.consumer_phone,
        coupon_title: data.coupon_title,
      })
      setPendingRequestId(data.request_id ?? null)
      setConfirmOpen(true)
    } catch {
      setRedeemState({ status: "error", message: "Error de conexión" })
    }
  }, [couponId])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = extractInstanceQr(instanceCode)
    if (!code) { setRedeemState({ status: "error", message: "Ingresa el código personal de una tarjeta o cupón válido" }); return }
    setInstanceCode(code)
    await verifyInstance(code)
  }

  // El escáner decodificó un QR → poblar el campo y verificar directamente
  const handleScan = useCallback(async (uuid: string) => {
    setScannerOpen(false)
    setInstanceCode(uuid)
    await verifyInstance(uuid)
  }, [verifyInstance])

  const handleConfirmRedeem = async () => {
    setRedeemState({ status: "loading" })
    setConfirmOpen(false)

    try {
      const res = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instance_id: instanceCode.trim(),
          coupon_id: couponId,
          request_id: pendingRequestId ?? undefined,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        setRedeemState({ status: "error", message: data.error ?? "Error al registrar" })
        return
      }

      setRedeemState({
        status: "success",
        consumer_name: data.consumer_name,
        redeemed_at: data.redeemed_at,
        coupon_title: data.coupon_title,
        stamps: data.stamps,
        goal: data.goal,
      })
      setLastInstanceId(instanceCode.trim())
      setInstanceCode("")
    } catch {
      setRedeemState({ status: "error", message: "Error de conexión" })
    }
  }

  const handleReset = () => {
    setRedeemState({ status: "idle" })
    setInstanceCode("")
    setLastInstanceId(null)
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  // Tarjeta completa: el comerciante entregó el premio y el cliente parte tarjeta nueva.
  const handleDeliverPrize = async () => {
    if (!lastInstanceId || delivering.current) return
    delivering.current = true
    try {
      const res = await fetch("/api/loyalty/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instance_id: lastInstanceId }),
      })
      if (!res.ok) throw new Error()
      void fetch("/api/wallet/sync", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({instance_id:lastInstanceId})}).catch(()=>{})
      handleReset()
    } catch {
      setRedeemState({ status: "error", message: "No se pudo reiniciar la tarjeta" })
    } finally { delivering.current = false }
  }

  const periodLabel: Record<string, string> = {
    once: "canje único",
    daily: "1 canje por día",
    weekly: "1 canje por semana",
    monthly: "1 canje por mes",
    unlimited: "canjes ilimitados",
  }

  const isLoyalty = !!couponInfo?.loyalty_goal

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex items-center gap-4">
        <Link href={isLoyalty ? "/dashboard/tarjeta-premios" : "/dashboard"}>
          <Button variant="ghost" size="icon" aria-label="Volver al panel">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {isLoyalty ? "Sellar tarjeta" : "Validar canje"}
          </h1>
          {couponInfo && (
            <p className="text-muted-foreground">
              {couponInfo.title}
              {couponInfo.redemption_period && !isLoyalty && (
                <span className="ml-2 text-xs">
                  · {periodLabel[couponInfo.redemption_period] ?? couponInfo.redemption_period}
                </span>
              )}
              {isLoyalty && couponInfo.loyalty_goal && (
                <span className="ml-2 text-xs">
                  · {couponInfo.loyalty_goal} sellos → {couponInfo.loyalty_prize ?? "premio"}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="ml-auto">
          <Link href={`/dashboard/${couponId}/canjes`}>
            <Button variant="outline" size="sm" className="gap-2">
              <Clock className="h-4 w-4" />
              Historial
            </Button>
          </Link>
        </div>
      </div>

      {/* Escáner QR modal */}
      <Dialog open={scannerOpen} onOpenChange={(open) => { if (!open) setScannerOpen(false) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Escanear código QR</DialogTitle>
          </DialogHeader>
          <QrScanner
            active={scannerOpen}
            onScan={handleScan}
            onClose={() => setScannerOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Panel de entrada: escáner + campo manual */}
      <Card className="border-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Search className="h-5 w-5 text-primary" />
            Código del cliente
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Botón principal: escáner */}
          <Button
            className="w-full gap-2"
            onClick={() => {
              setRedeemState({ status: "idle" })
              setScannerOpen(true)
            }}
            disabled={redeemState.status === "loading"}
          >
            <ScanLine className="h-4 w-4" />
            Escanear QR con cámara
          </Button>

          <div className="relative flex items-center gap-2">
            <div className="flex-1 border-t border-border" />
            <span className="text-xs text-muted-foreground">o ingresa el código</span>
            <div className="flex-1 border-t border-border" />
          </div>

          {/* Entrada manual como alternativa */}
          <form onSubmit={handleSearch} className="flex gap-3">
            <Input
              ref={inputRef}
              placeholder="Pega o escribe el código del cliente"
              value={instanceCode}
              onChange={(e) => setInstanceCode(e.target.value)}
              className="font-mono text-sm"
            />
            <Button
              type="submit"
              variant="outline"
              disabled={redeemState.status === "loading" || !instanceCode.trim()}
              aria-label="Buscar"
            >
              {redeemState.status === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
            </Button>
          </form>

          <p className="text-xs text-muted-foreground">
            El cliente puede mostrarte el QR en pantalla o indicarte el código.
          </p>
        </CardContent>
      </Card>

      {/* Resultado */}
      {redeemState.status !== "idle" && redeemState.status !== "loading" && (
        <Card
          className={`border-2 ${
            redeemState.status === "success"
              ? "border-primary/50 bg-primary/5"
              : redeemState.status === "already_redeemed" || redeemState.status === "expired"
              ? "border-destructive/40 bg-destructive/5"
              : "border-border bg-muted/40"
          }`}
        >
          <CardContent className="p-6">
            {/* ÉXITO */}
            {redeemState.status === "success" && (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
                  <CheckCircle2 className="h-10 w-10 text-primary" />
                </div>
                <div>
                  <p className="text-xl font-bold text-foreground">
                    {isLoyalty ? "¡Sello agregado!" : "¡Beneficio entregado!"}
                  </p>
                  <p className="text-muted-foreground">{redeemState.consumer_name}</p>
                  {isLoyalty && redeemState.stamps !== undefined && redeemState.goal && (
                    <p className="mt-1 text-sm font-semibold text-primary">
                      {redeemState.stamps} de {redeemState.goal} sellos
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(redeemState.redeemed_at).toLocaleString("es-CL", {
                      day: "2-digit", month: "2-digit", year: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })}
                  </p>
                </div>
                <div className="mt-2 flex flex-col gap-2 w-full">
                  {isLoyalty && redeemState.stamps !== undefined && redeemState.goal !== undefined && redeemState.stamps >= redeemState.goal && (
                    <Button onClick={handleDeliverPrize} className="gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      {couponInfo?.loyalty_prize
                        ? `Entregar "${couponInfo.loyalty_prize}" y nueva tarjeta`
                        : "Entregar premio y nueva tarjeta"}
                    </Button>
                  )}
                  <Button
                    variant={isLoyalty ? "outline" : "default"}
                    onClick={handleReset}
                  >
                    {isLoyalty ? "Sellar otro cliente" : "Validar otro código"}
                  </Button>
                </div>
              </div>
            )}

            {redeemState.status === "reward_ready" && (
              <div className="space-y-3 text-center">
                <p className="text-xl font-bold">¡Premio desbloqueado!</p>
                <p>{redeemState.consumer_name} · {redeemState.stamps} de {redeemState.goal} sellos</p>
                <Button className="w-full" onClick={handleDeliverPrize}>Confirmar entrega de {couponInfo?.loyalty_prize || "premio"}</Button>
                <Button variant="outline" className="w-full" onClick={handleReset}>Cancelar</Button>
              </div>
            )}
            {/* YA CANJEÓ */}
            {redeemState.status === "already_redeemed" && (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-destructive/10">
                  <XCircle className="h-10 w-10 text-destructive" />
                </div>
                <div>
                  <p className="text-xl font-bold text-foreground">Ya canjeó este periodo</p>
                  <p className="text-muted-foreground">{redeemState.consumer_name}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Último canje:{" "}
                    {new Date(redeemState.redeemed_at).toLocaleString("es-CL", {
                      day: "2-digit", month: "2-digit", year: "numeric",
                      hour: "2-digit", minute: "2-digit",
                    })}
                  </p>
                </div>
                <Button variant="outline" onClick={handleReset}>
                  Intentar con otro código
                </Button>
              </div>
            )}

            {/* VENCIDO / INACTIVO / NO ENCONTRADO / ERROR */}
            {(redeemState.status === "expired" ||
              redeemState.status === "inactive" ||
              redeemState.status === "not_found" ||
              redeemState.status === "error") && (
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
                  <AlertCircle className="h-8 w-8 text-muted-foreground" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">
                    {redeemState.status === "not_found"
                      ? "Código no encontrado"
                      : redeemState.status === "expired"
                      ? "Cupón vencido"
                      : "No se puede canjear"}
                  </p>
                  <p className="text-sm text-muted-foreground">{redeemState.message}</p>
                </div>
                <Button variant="outline" onClick={handleReset}>
                  Intentar de nuevo
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Dialog de confirmación */}
      {redeemState.status === "ready" && (
        <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {isLoyalty ? "Confirmar sello" : "Confirmar entrega"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3 rounded-xl bg-muted/50 p-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <User className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">{redeemState.consumer_name}</p>
                  {redeemState.consumer_phone && (
                    <p className="flex items-center gap-1 text-sm text-muted-foreground">
                      <Phone className="h-3 w-3" />
                      {redeemState.consumer_phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-primary/5 p-4 text-center">
                <p className="text-sm font-medium text-muted-foreground">
                  {isLoyalty ? "Tarjeta a sellar" : "Beneficio a entregar"}
                </p>
                <p className="mt-1 font-bold text-foreground">{redeemState.coupon_title}</p>
              </div>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setConfirmOpen(false); handleReset() }}
                >
                  Cancelar
                </Button>
                <Button className="flex-1 gap-2" onClick={handleConfirmRedeem}>
                  <CheckCircle2 className="h-4 w-4" />
                  {isLoyalty ? "Confirmar sello" : "Confirmar entrega"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
