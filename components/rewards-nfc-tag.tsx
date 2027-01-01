"use client"

import { useEffect, useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Radio } from "lucide-react"

type NdefWriter = { write: (message: {records: {recordType: "url"; data: string}[]}, options: {overwrite: boolean; signal: AbortSignal}) => Promise<void> }

export function RewardsNfcTag({ enrollmentUrl }: { enrollmentUrl: string }) {
  const [supported, setSupported] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    setSupported(window.isSecureContext && "NDEFReader" in window)
    return () => controller.current?.abort()
  }, [])
  async function write() {
    if (busy || !supported) return
    const Constructor = (window as unknown as { NDEFReader?: new () => NdefWriter }).NDEFReader
    if (!Constructor) return
    const abort = new AbortController()
    controller.current = abort
    setBusy(true); setMessage("Acerca una etiqueta NFC vacía al teléfono.")
    try {
      await new Constructor().write({records:[{recordType:"url",data:enrollmentUrl}]}, {overwrite:false,signal:abort.signal})
      setMessage("Etiqueta grabada. Acércala a otro teléfono para comprobar la inscripción.")
    } catch {
      setMessage(abort.signal.aborted ? "Operación cancelada." : "No se pudo grabar. Revisa NFC, permisos y utiliza una etiqueta vacía compatible.")
    } finally { setBusy(false); controller.current = null }
  }
  return <div className="space-y-2 text-sm">
    {supported ? <div className="flex flex-wrap items-center gap-2"><Button variant="outline" disabled={busy} onClick={write}><Radio className="size-4"/> Grabar etiqueta NFC de inscripción</Button>{busy && <Button variant="ghost" onClick={()=>controller.current?.abort()}>Cancelar</Button>}</div> : <p className="text-xs text-muted-foreground">NFC de inscripción disponible en Android compatible; el QR funciona sin NFC.</p>}
    {message && <p role="status" className="text-xs">{message}</p>}
  </div>
}
