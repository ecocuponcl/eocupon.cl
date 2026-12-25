"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CreativeVideo } from "@/components/creative-video"

type Piece = { id:string; format:"square"|"feed"|"story" }
type Preview = { pieces:Piece[]; saved:boolean; live:boolean }
const labels = { square:"1:1",feed:"4:5",story:"9:16" }
const api="/api/creative/"
async function call(path:string, options?:RequestInit) {
  const res=await fetch(api+path,options)
  const data=await res.json()
  if(!res.ok) throw Error(data.error || "Intenta nuevamente")
  return data
}

export function Creative({couponId}:{couponId:string}) {
  const [file,setFile]=useState<File>()
  const [balance,setBalance]=useState<{remaining:number;demo:boolean}>()
  const [view,setView]=useState<Preview>()
  const [index,setIndex]=useState(0)
  const [url,setUrl]=useState("")
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const job=useRef({key:"",photo:"",id:""})
  const current=view?.pieces[index]
  const piece="pieces/"+current?.id
  async function run(fn:()=>Promise<void>) {
    setError("")
    setBusy(true)
    try { await fn() }
    catch(e) { setError(e instanceof Error ? e.message : "Error de conexión") }
    finally { setBusy(false) }
  }
  async function generate() {
    if(!file) return
    if(file.size>10485760) throw Error("La foto supera 10 MiB")
    if(view) {
      job.current={key:"",photo:job.current.photo,id:""}
      setView(undefined)
      setUrl("")
    }
    const j=job.current
    j.key ||= crypto.randomUUID()
    j.photo ||= (await call("photos/"+couponId,{method:"POST",body:file})).photoId
    const result=await call("generations",{method:"POST",headers:{"Idempotency-Key":j.key,"Content-Type":"application/json"},
      body:JSON.stringify({photoId:j.photo})})
    j.id=result.id
    setBalance(old=>old && {...old,remaining:result.remaining})
    setView(await call("generations/"+j.id))
    setIndex(0)
  }
  const videoEnabled = process.env.NEXT_PUBLIC_VIDEO_ENABLED === "true"
  return <Dialog onOpenChange={open=>{if(open) void run(async()=>setBalance(await call("balance")))}}>
    <DialogTrigger asChild><Button className="w-full" variant="outline">Crear publicidad con IA</Button></DialogTrigger>
    <DialogContent className="max-h-[92vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Publicidad para tu cupón</DialogTitle>
        <DialogDescription>Genera imágenes o video con IA para tu campaña.</DialogDescription>
      </DialogHeader>
      <Tabs defaultValue="images">
        <TabsList className="w-full">
          <TabsTrigger value="images" className="flex-1">Imágenes</TabsTrigger>
          {videoEnabled && <TabsTrigger value="video" className="flex-1">Video · Wan 2.2</TabsTrigger>}
        </TabsList>

        <TabsContent value="images" className="flex flex-col gap-3 mt-3">
          {balance && <p>{balance.demo?"Simulación local · ":""}Saldo mensual de {balance.remaining} unidades</p>}
          <input aria-label="Foto del producto" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={e=>{setFile(e.target.files?.[0]);setView(undefined);setUrl("");job.current={key:"",photo:"",id:""}}}/>
          <Button disabled={busy||!file||!balance||!balance.remaining}
            onClick={()=>run(generate)}>{busy?"Procesando…":view?"Regenerar · 1 unidad":"Generar · 1 unidad"}</Button>
          {view && current && <>
            <div className="flex gap-2 justify-center">{view.pieces.map((p,i)=>
              <Button key={p.id} variant={index===i?"default":"outline"} disabled={busy}
                onClick={()=>{setIndex(i);setUrl("")}}>{labels[p.format]}</Button>)}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="mx-auto max-h-[42vh] rounded-lg" src={api+piece+"/preview"} alt="Vista previa del anuncio"/>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy||view.saved} onClick={()=>run(async()=>setView(await call("generations/"+job.current.id+"/save",{method:"POST"})))}>
                {view.saved?"Guardado":"Guardar los tres"}</Button>
              {view.live ? <a className="underline self-center" href={api+piece+"/download"} download>Descargar</a> : <p>Borrador privado o vencido</p>}
              {view.live && view.saved && <>
                <Button variant="outline" disabled={busy} onClick={()=>run(async()=>{
                  const link=(await call(piece+"/links",{method:"POST"})).url
                  setUrl(link)
                  await navigator.clipboard.writeText(link)
                })}>Copiar enlace</Button>
                <Button variant="ghost" disabled={busy} onClick={()=>run(async()=>{
                  await call(piece+"/revoke",{method:"POST"});setUrl("")
                })}>Revocar enlaces del formato</Button>
              </>}
            </div>
            {url && <input aria-label="Enlace para compartir" readOnly value={url} onFocus={e=>e.target.select()}/>}
          </>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </TabsContent>

        {videoEnabled && (
          <TabsContent value="video" className="mt-3">
            <CreativeVideo couponId={couponId} />
          </TabsContent>
        )}
      </Tabs>
    </DialogContent>
  </Dialog>
}
