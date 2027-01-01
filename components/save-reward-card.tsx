"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Bookmark, RefreshCw } from "lucide-react"
import { useRouter } from "next/navigation"
import { saveCardOnDevice } from "@/lib/rewards-device"

export function SaveRewardCard({ couponId, instanceId, title, business }: {couponId: string; instanceId:string; title:string; business:string}) {
  const [message,setMessage]=useState("")
  const router = useRouter()
  return <div className="mt-4 space-y-2">
    <div className="flex flex-col gap-2">
      <Button variant="outline" onClick={() => {
        setMessage(saveCardOnDevice({couponId,instanceId,title,business}) ? "Tarjeta guardada en este dispositivo." : "No se pudo guardar. Conserva el enlace privado.")
      }}><Bookmark className="size-4"/> Guardar en Mis premios</Button>
      <Button variant="outline" onClick={()=>router.refresh()}><RefreshCw className="size-4"/> Actualizar sellos</Button>
      <Button variant="ghost" asChild><Link href="/mis-premios">Abrir Mis premios</Link></Button>
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>
}
