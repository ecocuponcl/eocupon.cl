import Link from "next/link"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { AlertCircle } from "lucide-react"

export default function AuthErrorPage() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center">
        <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-6">
          <AlertCircle className="h-8 w-8 text-destructive" />
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-2">No pudimos completar el acceso</h1>
        <p className="text-muted-foreground mb-6">
          El enlace puede haber caducado, haberse utilizado antes o no ser válido. Si ya confirmaste tu correo, inicia sesión con tu correo y contraseña.
        </p>
        <div className="flex flex-col gap-3">
          <Button asChild className="bg-primary hover:bg-primary/90">
            <Link href="/auth/login">Iniciar sesión</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/">Ir al inicio</Link>
          </Button>
        </div>
        <p className="mt-5 text-sm text-muted-foreground">
          ¿Sigues sin poder acceder? Contacta al soporte por{" "}
          <a href="https://wa.me/56979540471" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline">
            WhatsApp +56 9 7954 0471
          </a>.
        </p>
        <div className="mt-8 flex items-center justify-center gap-2 text-muted-foreground">
          <Image src="/icon.svg" alt="" width={20} height={20} />
          <span className="text-sm">EcoCupon.cl</span>
        </div>
      </div>
    </div>
  )
}
