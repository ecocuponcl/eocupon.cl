"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MessageCircle, Mail, Copy, Check, Loader2, Plus } from "lucide-react"

interface PlanCode {
  code: string
  plan: string
  days: number
  max_uses: number
  used_count: number
  expires_at: string | null
  note: string | null
  created_at: string
}

const SITE = "https://www.ecocupon.cl"

function shareText(c: PlanCode) {
  return (
    `Hola! Te dejo un código para probar EcoCupon.cl ${c.days} días, sin tarjeta: ${c.code}. ` +
    `Actívalo en ${SITE}/dashboard/cuenta (Mi cuenta → Canjear código).`
  )
}

export default function DevCodigosPage() {
  const [codes, setCodes] = useState<PlanCode[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [emails, setEmails] = useState<Record<string, string>>({})
  const [sending, setSending] = useState<string | null>(null)
  const [sent, setSent] = useState<Record<string, string>>({})

  const [plan, setPlan] = useState("pro")
  const [days, setDays] = useState("30")
  const [maxUses, setMaxUses] = useState("1")
  const [note, setNote] = useState("")

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/dev/codigos")
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "No se pudo cargar")
      setCodes(data.codes)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const res = await fetch("/api/dev/codigos")
        const data = await res.json()
        if (!active) return
        if (!res.ok) throw new Error(data.error ?? "No se pudo cargar")
        setCodes(data.codes)
        setError(null)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Error al cargar")
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setError(null)
    try {
      const res = await fetch("/api/dev/codigos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan,
          days: parseInt(days, 10),
          max_uses: parseInt(maxUses, 10),
          note,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "No se pudo crear")
      setNote("")
      setLoading(true)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear")
    } finally {
      setCreating(false)
    }
  }

  const copy = (code: string) => {
    navigator.clipboard.writeText(code)
    setCopied(code)
    setTimeout(() => setCopied(null), 2000)
  }

  const enviar = async (code: string) => {
    const to = (emails[code] ?? "").trim()
    if (!to) return
    setSending(code)
    setSent((s) => ({ ...s, [code]: "" }))
    try {
      const res = await fetch("/api/dev/codigos/enviar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, to }),
      })
      const data = await res.json()
      setSent((s) => ({ ...s, [code]: res.ok ? "ok" : (data.error ?? "error") }))
    } catch {
      setSent((s) => ({ ...s, [code]: "error de red" }))
    } finally {
      setSending(null)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Códigos de prueba</h1>
        <p className="text-muted-foreground">
          Genera un código y mándalo por WhatsApp o correo. Activa Pro o Business por X días, sin
          tarjeta ni Flow.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Nuevo código</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Plan</span>
              <Select value={plan} onValueChange={setPlan}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="business">Business</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Días</span>
              <Input
                type="number"
                min="1"
                max="365"
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Usos máximos</span>
              <Input
                type="number"
                min="1"
                max="1000"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">Nota (para quién)</span>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: panadería Los Aromos"
              />
            </label>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={creating} className="gap-2">
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Generar código
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Generados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando…
            </p>
          ) : codes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay códigos.</p>
          ) : (
            codes.map((c) => (
              <div
                key={c.code}
                className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-mono text-lg font-bold text-foreground">{c.code}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.plan === "business" ? "Business" : "Pro"} · {c.days} días · {c.used_count}/
                    {c.max_uses} usos
                    {c.note ? ` · ${c.note}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(shareText(c))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="outline" size="sm" className="gap-2">
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </Button>
                  </a>
                  <Input
                    type="email"
                    placeholder="correo@comercio.cl"
                    value={emails[c.code] ?? ""}
                    onChange={(e) => setEmails((m) => ({ ...m, [c.code]: e.target.value }))}
                    className="h-9 w-48"
                    aria-label="Correo del comercio"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    disabled={sending === c.code || !(emails[c.code] ?? "").trim()}
                    onClick={() => enviar(c.code)}
                  >
                    {sending === c.code ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Mail className="h-4 w-4" />
                    )}
                    Enviar
                  </Button>
                  {sent[c.code] ? (
                    <span
                      className={`text-xs ${sent[c.code] === "ok" ? "text-primary" : "text-destructive"}`}
                    >
                      {sent[c.code] === "ok" ? "Enviado" : sent[c.code]}
                    </span>
                  ) : null}
                  <Button variant="ghost" size="sm" className="gap-2" onClick={() => copy(c.code)}>
                    {copied === c.code ? (
                      <>
                        <Check className="h-4 w-4" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" /> Copiar
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}