"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Gift, QrCode } from "lucide-react"
import { Button } from "@/components/ui/button"
import { readCardsOnDevice, forgetCardOnDevice, type SavedRewardCard } from "@/lib/rewards-device"
import { SiteHeader } from "@/components/site-header"

export default function MyRewardsPage() {
  const [cards,setCards]=useState<SavedRewardCard[]>([])
  const [loaded,setLoaded]=useState(false)
  const [message,setMessage]=useState("")
  useEffect(()=>{setCards(readCardsOnDevice());setLoaded(true)},[])
  return <div className="min-h-dvh bg-background"><SiteHeader action={<Button variant="outline" asChild><Link href="/dashboard">Soy comercio</Link></Button>} />
    <main className="mx-auto max-w-lg space-y-5 px-4 py-8">
      <header className="rounded-2xl bg-[#123b31] p-6 text-white"><Gift className="mb-3 size-7 text-[#ccf27f]"/><h1 className="text-3xl font-bold">Mis premios</h1><p className="mt-2 text-white/80">Abre tu tarjeta y muestra tu QR al pagar.</p></header>
      {!loaded ? <p>Cargando…</p> : cards.length===0 ? <div className="rounded-xl border border-dashed p-5 text-sm">Aún no guardas tarjetas en este dispositivo. Escanea el QR de inscripción de un comercio y guarda la tarjeta personal.</div> : cards.map(card=><div key={card.instanceId} className="rounded-xl border p-4">
        <p className="text-sm text-muted-foreground">{card.business}</p><h2 className="text-lg font-semibold">{card.title}</h2>
        <div className="mt-3 flex flex-wrap gap-2"><Button asChild><Link href={`/cupon/${card.couponId}/activar/${card.instanceId}`}><QrCode className="size-4"/> Mostrar QR y sellos</Link></Button><Button variant="ghost" onClick={()=>{if(forgetCardOnDevice(card.instanceId))setCards(readCardsOnDevice());else setMessage("No se pudo quitar la tarjeta.")}}>Quitar del dispositivo</Button></div>
      </div>)}
      {message && <p role="alert">{message}</p>}
      <p className="text-xs text-muted-foreground">Estas tarjetas se guardan únicamente en este navegador. Quitar una no elimina los sellos ni invalida la tarjeta. Conserva tus enlaces en privado. Agrega EcoCupon a la pantalla de inicio desde el menú de tu navegador.</p>
    </main></div>
}
