"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { Store, ShoppingCart, Package, Check, ArrowRight, Settings2, Image as ImageIcon, Sparkles } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { ONBOARDING_KEY, defaultPreferences, primaryRoute, recommendedPlan, type Preferences, type SalesChannel, type Assistant, type Design } from "@/lib/merchant-onboarding"
import type { PlanType } from "@/lib/plans"

const options = [
  { id:"emprendedor", title:"Emprendedor", description:"Servicios, redes, ferias o tienda física.", Icon:Store },
  { id:"ecommerce", title:"Ecommerce", description:"Tengo una tienda online con productos.", Icon:ShoppingCart },
  { id:"otros", title:"Otros canales", description:"Marketplace, ventas directas o catálogo propio.", Icon:Package },
] as const
const steps = ["Tu comercio", "Tu plan", "Publicidad", "Tu asistente"]
const assistants: {id:Assistant; label:string; hint:string}[] = [
  {id:"chatgpt",label:"ChatGPT",hint:"Conexión personalizada; complemento aún en borrador."},
  {id:"claude",label:"Claude",hint:"Conector personalizado con OAuth."},
  {id:"gemini",label:"Gemini",hint:"Contenido externo, sin sincronización directa."},
  {id:"none",label:"Sin asistente",hint:"Trabaja directamente en EcoCupon."},
]
export function MerchantOnboarding({plan, initial, firstPromotion}: {plan:PlanType; initial:Preferences|null; firstPromotion:boolean}) {
  const router=useRouter()
  const [open,setOpen]=useState(!initial?.completed && firstPromotion && plan !== "business" && plan !== "agencia")
  const [step,setStep]=useState(0)
  const [choice,setChoice]=useState(initial ?? defaultPreferences(plan))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const planName=plan==="business"?"Ecommerce":plan==="agencia"?"Agencia":plan==="pro"?"Emprendedor":"Sin plan activo"
  const recommended=recommendedPlan(choice.channel)
  async function finish(navigate:boolean) {
    setBusy(true); setError("")
    try {
      const committed:Preferences={...choice,completed:true}
      const {error:saveError}=await createClient().auth.updateUser({data:{[ONBOARDING_KEY]:committed}})
      if(saveError) throw saveError
      setChoice(committed);setOpen(false)
      router.refresh()
      if(navigate) router.push(primaryRoute(committed.channel,plan))
    } catch {
      setError("No pudimos guardar tus preferencias. Intenta nuevamente o cierra y continúa.")
    } finally {setBusy(false)}
  }
  function openAgain(){setStep(0);setError("");setOpen(true)}
  return <>
    <div className="flex justify-end"><Button type="button" variant="ghost" size="sm" className="gap-2" onClick={openAgain}><Settings2 className="size-4"/>Personalizar mi comercio</Button></div>
    <Dialog open={open} onOpenChange={(next)=>{if(!busy)setOpen(next)}}>
      <DialogContent className="w-[calc(100%-1rem)] max-h-[90dvh] overflow-y-auto sm:max-w-[640px] p-5 sm:p-8" showCloseButton={!busy}>
        <DialogHeader>
          <div className="flex gap-1" aria-label={`Paso ${step+1} de 4`}>
            {steps.map((name,i)=><span key={name} title={name} className={`h-1.5 flex-1 rounded-full ${i<=step?"bg-emerald-600":"bg-muted"}`}/>)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{step+1} de 4 · {steps[step]}</p>
          <DialogTitle className="text-2xl">{["¿Cómo vendes?","Tu plan recomendado","¿Cómo preparas tu publicidad?","Tu asistente favorito"][step]}</DialogTitle>
          <DialogDescription>{["Personaliza el panel según tu negocio.","Las preferencias no cambian tu plan ni generan cobros.","Elige cómo quieres empezar. Puedes usar todos estos métodos después.","Opcional. Puedes conectar un asistente cuando quieras."][step]}</DialogDescription>
        </DialogHeader>
        {step===0 && <div className="grid gap-2" role="group" aria-label="Modelo comercial">
          {options.map(({id,title,description,Icon})=><button key={id} type="button" aria-pressed={choice.channel===id} onClick={()=>setChoice(c=>({...c,channel:id as SalesChannel}))} className={`flex items-center gap-4 rounded-xl border p-4 text-left hover:bg-muted/50 ${choice.channel===id?"border-emerald-600 ring-1 ring-emerald-600":"border-border"}`}><Icon className="size-6 shrink-0 text-emerald-700"/><span className="flex-1"><strong className="block">{title}</strong><span className="text-sm text-muted-foreground">{description}</span></span>{choice.channel===id&&<Check className="size-5 text-emerald-600"/>}</button>)}
        </div>}
        {step===1 && <div className="rounded-xl border border-emerald-600 p-5 space-y-3">
          <p className="text-sm text-emerald-700 font-medium">Recomendado</p><p className="text-xl font-semibold">{recommended}</p>
          <p className="text-sm">{choice.channel==="ecommerce"?"Catálogo Jumpseller, campañas con productos y canjes.":"Promociones propias, QR, publicidad y métricas."}</p>
          <p className="text-sm font-medium">Tu acceso actual: {planName}</p>
          {choice.channel==="ecommerce"&&plan==="pro"&&<p className="text-sm text-muted-foreground">La primera sincronización elegible de Jumpseller puede activar una prueba Ecommerce de 30 días si aún no la has recibido.</p>}
          {choice.channel==="ecommerce"&&plan==="free"&&<p className="text-sm text-muted-foreground">Para conectar la tienda, consulta los planes en Mi cuenta. Puedes crear una oferta manual mientras tanto.</p>}
        </div>}
        {step===2 && <div role="group" aria-label="Origen de imagen" className="grid gap-2">
          {([{id:"own",title:"Foto propia o catálogo",description:"Crea una pieza dentro de EcoCupon.",Icon:ImageIcon},{id:"canva",title:"Diseño en Canva",description:"Exporta un PNG o JPG e impórtalo al cupón.",Icon:Sparkles}] as const).map(({id,title,description,Icon})=><button key={id} type="button" aria-pressed={choice.design===id} onClick={()=>setChoice(c=>({...c,design:id as Design}))} className={`flex items-center gap-3 rounded-xl border p-4 text-left ${choice.design===id?"border-emerald-600":"border-border"}`}><Icon className="size-5"/><span className="flex-1"><strong className="block">{title}</strong><span className="text-sm text-muted-foreground">{description}</span></span>{choice.design===id&&<Check className="size-5 text-emerald-600"/>}</button>)}
          <p className="text-xs text-muted-foreground">Primero crea tu oferta. Después prepara, revisa y descarga la imagen desde el cupón. No se publica automáticamente.</p>
        </div>}
        {step===3 && <div role="group" aria-label="Asistente preferido" className="grid gap-2">{assistants.map(a=><button key={a.id} type="button" aria-pressed={choice.assistant===a.id} onClick={()=>setChoice(c=>({...c,assistant:a.id}))} className={`flex items-center gap-3 rounded-xl border p-3 text-left ${choice.assistant===a.id?"border-emerald-600":"border-border"}`}><span className="flex-1"><strong className="block">{a.label}</strong><span className="text-sm text-muted-foreground">{a.hint}</span></span>{choice.assistant===a.id&&<Check className="size-5 text-emerald-600"/>}</button>)}</div>}
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={()=>step>0?setStep(s=>s-1):setOpen(false)}>{step>0?"Volver":"Ahora no"}</Button>
          <div className="flex-1"/>
          {step===3&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void finish(false)}>Guardar y cerrar</Button>}
          <Button type="button" disabled={busy} className="gap-2" onClick={()=>step<3?setStep(s=>s+1):void finish(true)}>{busy?"Guardando…":step===3?"Empezar":"Continuar"}<ArrowRight className="size-4"/></Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
}
