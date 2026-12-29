"use client"

import { useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FieldGroup, Field, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { TrialAuthAlternate } from "@/components/trial-auth-alternate"
import { GoogleButton } from "@/components/google-button"
import { browserAuthReturnTo } from "@/lib/auth-return"
import { trialAuthLink } from "@/lib/trial/navigation"
import { buildAuthCallbackUrl } from "@/lib/auth-callback"
import { traducirErrorAuth } from "@/lib/auth-errors"
import { AlertCircle } from "lucide-react"

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const [otp, setOtp] = useState("")
  const [sentTo, setSentTo] = useState("")
  const router = useRouter()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError(traducirErrorAuth(error.message))
      setLoading(false)
      return
    }

    router.push(browserAuthReturnTo() ?? "/dashboard")
    router.refresh()
  }

  async function sendEmailLogin() {
    if (loading || !email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return
    setError(null); setLoading(true)
    const target = email.trim()
    const supabase = createClient()
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: target,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: trialAuthLink(buildAuthCallbackUrl(), browserAuthReturnTo()),
        },
      })
      // Never reveal whether an email belongs to a registered account.
      if (error && error.status === 429) {
        setError("Espera un momento antes de solicitar otro enlace.")
      } else {
        setSentTo(target); setEmailSent(true); setOtp("")
      }
    } catch {
      setError("No pudimos enviar el acceso. Intenta nuevamente.")
    } finally { setLoading(false) }
  }

  async function verifyEmailCode() {
    if (loading || !sentTo || !/^\d{6}$/.test(otp)) return
    setError(null); setLoading(true)
    try {
      const { error } = await createClient().auth.verifyOtp({email:sentTo, token:otp, type:"email"})
      if (error) { setError("El código no es válido o venció. Solicita otro."); return }
      router.push(browserAuthReturnTo() ?? "/dashboard")
      router.refresh()
    } catch { setError("No pudimos verificar el código. Intenta nuevamente.") }
    finally { setLoading(false) }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-6 sm:p-8">
      <Card className="w-full max-w-md border-border">
        <CardHeader className="text-center">
          <Link href="/" className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl">
            <Image src="/icon.svg" alt="Ecocupon" width={40} height={40} />
          </Link>
          {/* Encabezado real para lectores de pantalla y para el documento:
              el título visual es un div, así que la página no tenía ningún h1. */}
          <h1 className="sr-only">Iniciar sesión en Ecocupon</h1>
          <CardTitle className="text-2xl">Bienvenido de vuelta</CardTitle>
          <CardDescription>Ingresa tus credenciales para acceder a tu cuenta</CardDescription>
        </CardHeader>
        <CardContent>
          {/* method="post" evita que una falla de hidratación envíe las
              credenciales por GET: sin JavaScript el navegador haría POST a
              esta misma ruta (405) en vez de exponerlas en la URL. */}
          <form method="post" action="/auth/login" onSubmit={handleLogin}>
            <FieldGroup className="gap-3">
              <Field>
                <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="tu@email.com"
                  value={email}
                  onChange={(e) => {setEmail(e.target.value); setEmailSent(false); setOtp(""); setSentTo("")}}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Contraseña</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="********"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </Field>
              {error && (
                <div className="flex items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4" />
                  {error}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Spinner className="h-4 w-4" /> : "Iniciar sesión"}
              </Button>
            </FieldGroup>
          </form>

          <div className="my-3 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-xs text-muted-foreground">o</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          <Button type="button" variant="outline" className="mb-2 w-full" onClick={sendEmailLogin}
            disabled={loading || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}>
            Entrar con enlace o código por correo
          </Button>
          {emailSent && <div className="mb-3 space-y-2 rounded-md border p-3 text-sm" role="status">
            <p>Si tu cuenta existe, recibirás un enlace o código. Abre el enlace en este navegador o ingresa el código si aparece en el correo.</p>
            <FieldLabel htmlFor="email-otp">Código de 6 dígitos (si lo recibiste)</FieldLabel>
            <Input id="email-otp" autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={otp}
              onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} />
            <Button type="button" className="w-full" disabled={loading || otp.length !== 6} onClick={verifyEmailCode}>Verificar código</Button>
          </div>}
          <GoogleButton onError={(msg) => setError(traducirErrorAuth(msg))} />

          <div className="mt-3 text-center">
            <Link
              href="/auth/recuperar"
              className="text-sm font-medium text-primary hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
          <p className="mt-3 text-center text-sm text-muted-foreground">
            ¿No tienes una cuenta?{" "}
            <TrialAuthAlternate href="/auth/registro" className="font-medium text-primary hover:underline">
              Regístrate
            </TrialAuthAlternate>
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
