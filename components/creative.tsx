"use client"

import { useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CreativeVideo } from "@/components/creative-video"

type Piece = { id: string; format: "square" | "feed" | "story" }
type Preview = { pieces: Piece[]; saved: boolean; live: boolean; mode?: string }
type Balance = { remaining: number; plan: string | null; ai_available: boolean; local_composition: boolean }
type HistoryEntry = {
  id: string; status: string; mode: string; created_at: string
  pieces: { id: string; format: string; preview_url: string; download_url: string | null; active_link: boolean }[]
}
type CatalogProduct = { id: string; title: string; image_url: string | null }
const labels = { square: "1:1", feed: "4:5", story: "9:16" }
const api = "/api/creative/"

async function call(path: string, options?: RequestInit) {
  const res = await fetch(api + path, options)
  const data = await res.json()
  if (!res.ok) throw Error(data.error || "Intenta nuevamente")
  return data
}

/**
 * Modalidades, diferenciadas explícitamente:
 *  - Composición automática: Sharp con la foto del comercio, sin IA.
 *  - Imagen aportada: fotografía propia, importación externa o catálogo.
 *  - Generación de pago: fondo con proveedor de IA, solo si está configurado.
 */
export function Creative({ couponId, catalogAllowed }: { couponId: string; catalogAllowed?: boolean }) {
  const [file, setFile] = useState<File>()
  const [balance, setBalance] = useState<Balance>()
  const [history, setHistory] = useState<HistoryEntry[]>()
  const [view, setView] = useState<Preview>()
  const [index, setIndex] = useState(0)
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [source, setSource] = useState<"upload" | "catalog" | "import">("upload")
  const [catalog, setCatalog] = useState<CatalogProduct[]>()
  const [productId, setProductId] = useState("")
  const [accent, setAccent] = useState("#18283c")
  const [coverNotice, setCoverNotice] = useState("")
  const [mode, setMode] = useState<"compose" | "ai">("compose")
  const job = useRef({ key: "", photo: "", id: "" })
  const current = view?.pieces[index]
  const piece = "pieces/" + current?.id

  async function run(fn: () => Promise<void>) {
    setError("")
    setBusy(true)
    try { await fn() }
    catch (e) { setError(e instanceof Error ? e.message : "Error de conexión") }
    finally { setBusy(false) }
  }

  async function pickPhoto(): Promise<string> {
    if (source === "catalog") {
      if (!productId) throw Error("Elige la fotografía de un producto del catálogo")
      return (await call("catalog-photos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ couponId, productId }),
      })).photoId
    }
    if (!file) throw Error("Selecciona una imagen primero")
    if (file.size > 10485760) throw Error("La imagen supera 10 MiB")
    return (await call((source === "import" ? "imports/" : "photos/") + couponId, {
      method: "POST", body: file, headers: source === "import"
        ? { "Content-Type": file.type || "application/octet-stream" } : undefined,
    })).photoId
  }

  async function loadCatalog() {
    if (catalog) return
    const res = await fetch("/api/connect/status?page=0")
    const data = await res.json()
    if (!res.ok) throw Error("No se pudo leer el catálogo")
    setCatalog((data.products ?? []).filter((p: CatalogProduct) => p.image_url))
  }

  function chooseSource(next: "upload" | "catalog" | "import") {
    setSource(next)
    reset()
    if (next === "catalog") void run(loadCatalog)
  }

  function reset() {
    setView(undefined); setUrl(""); setCoverNotice(""); setFile(undefined); setProductId("")
    job.current = { key: "", photo: "", id: "" }
  }

  async function generate() {
    if (view) { setView(undefined); setUrl(""); job.current = { key: "", photo: "", id: "" } }
    const j = job.current
    j.key ||= crypto.randomUUID()
    j.photo ||= await pickPhoto()
    const result = await call("generations", {
      method: "POST",
      headers: { "Idempotency-Key": j.key, "Content-Type": "application/json" },
      body: JSON.stringify({ photoId: j.photo, mode, accent }),
    })
    j.id = result.id
    setBalance(old => old && { ...old, remaining: result.remaining })
    setView(await call("generations/" + j.id))
    setIndex(0)
  }

  const videoEnabled = process.env.NEXT_PUBLIC_VIDEO_ENABLED === "true"

  return <Dialog onOpenChange={open => {
    if (open) {
      reset()
      void run(async () => {
        setBalance(await call("balance"))
        setHistory((await call("history/" + couponId)).generations ?? [])
      })
    }
  }}>
    <DialogTrigger asChild><Button className="w-full" variant="outline">Crear pieza gráfica</Button></DialogTrigger>
    <DialogContent className="max-h-[92vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Pieza gráfica para tu promoción</DialogTitle>
        <DialogDescription>
          Elige la fotografía, compón la pieza y descárgala para compartirla por tus canales.
        </DialogDescription>
      </DialogHeader>
      <Tabs defaultValue="images">
        <TabsList className="w-full">
          <TabsTrigger value="images" className="flex-1">Imágenes</TabsTrigger>
          {videoEnabled && <TabsTrigger value="video" className="flex-1">Video · Beta</TabsTrigger>}
        </TabsList>

        <TabsContent value="images" className="flex flex-col gap-3 mt-3">
          {balance && (
            <p>
              Plan {balance.plan ?? "sin suscripción"} · {balance.remaining} composiciones disponibles este mes ·{" "}
              {mode === "ai" ? "fondo con IA" : "composición automática sin IA"}
            </p>
          )}
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="text-sm font-medium">Fotografía del producto</legend>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Origen de la fotografía">
              <Button size="sm" variant={source === "upload" ? "default" : "outline"} onClick={() => chooseSource("upload")}>Subir foto propia</Button>
              {catalogAllowed && <Button size="sm" variant={source === "catalog" ? "default" : "outline"} onClick={() => chooseSource("catalog")}>Elegir del catálogo</Button>}
              <Button size="sm" variant={source === "import" ? "default" : "outline"} onClick={() => chooseSource("import")}>Importar imagen externa</Button>
            </div>
            {source !== "catalog" && (
              <input aria-label={source === "import" ? "Imagen generada externamente" : "Foto del producto"}
                type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => {
                  setFile(e.target.files?.[0]); setView(undefined); setUrl("")
                  job.current = { key: "", photo: "", id: "" }
                }} />
            )}
            {source === "import" && <p className="text-xs text-muted-foreground">Trae la imagen que preparaste en Canva o con tu asistente. Se valida, se asocia a esta promoción y se compone con su QR real.</p>}
            <div className="rounded-md border p-3 text-sm">
              <p className="font-medium">¿Diseñas en Canva?</p>
              <p className="text-xs text-muted-foreground">Abre tu cuenta de Canva, exporta PNG o JPG y vuelve a importar la imagen. No se envían datos automáticamente ni se incluye Canva Pro.</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <a href="https://www.canva.com/" target="_blank" rel="noopener noreferrer" className="underline">Abrir Canva ↗</a>
                {source !== "import" && <Button size="sm" variant="outline" onClick={() => chooseSource("import")}>Importar diseño de Canva</Button>}
              </div>
            </div>
            {source === "catalog" && (
              <label className="flex flex-col gap-1 text-sm">
                Producto del catálogo
                <select className="border rounded px-2 py-1" value={productId} disabled={busy}
                  onChange={e => {setProductId(e.target.value); setView(undefined); job.current = { key: "", photo: "", id: "" }}} aria-label="Producto del catálogo">
                  <option value="">{catalog ? "Selecciona un producto…" : "Cargando catálogo…"}</option>
                  {(catalog ?? []).map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </label>
            )}
          </fieldset>
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="text-sm font-medium">Modalidad</legend>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Modalidad de creación">
              <Button size="sm" variant={mode === "compose" ? "default" : "outline"} onClick={() => {setMode("compose"); job.current = { key: "", photo: "", id: "" }; setView(undefined)}}>Composición automática</Button>
              <Button size="sm" variant={mode === "ai" ? "default" : "outline"} disabled={!balance?.ai_available}
                onClick={() => {setMode("ai"); job.current = { key: "", photo: "", id: "" }; setView(undefined)}}>
                Fondo con IA{balance?.ai_available ? " · 1 unidad" : " · no disponible"}
              </Button>
            </div>
          </fieldset>
          <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
            <input type="color" aria-label="Color de marca" value={accent} disabled={busy} onChange={e => {setAccent(e.target.value); setView(undefined); job.current = { key: "", photo: "", id: "" }}} />
            <span><strong>Color de tu negocio</strong><br />Elige el tono que corresponde a tu marca o tienda. La importación automática del color aún no está disponible.</span>
          </label>
          {source === "import" && file && <Button variant="outline" disabled={busy} onClick={() => run(async () => {
            const photo = await pickPhoto()
            await call("cover-photo/" + photo, {method:"POST"})
            setCoverNotice("Portada publicada sin consumir créditos.")
          })}>Usar mi diseño original como portada · sin créditos</Button>}
          <Button disabled={busy || !balance || !balance.remaining}
            onClick={() => run(generate)}>{busy ? "Procesando…" : view ? "Regenerar · 1 unidad" : "Crear pieza · 1 unidad"}</Button>
          {view && current && <>
            <div className="flex gap-2 justify-center">{view.pieces.map((p, i) =>
              <Button key={p.id} variant={index === i ? "default" : "outline"} disabled={busy}
                onClick={() => { setIndex(i); setUrl("") }}>{labels[p.format]}</Button>)}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="mx-auto max-h-[42vh] rounded-lg" src={api + piece + "/preview"} alt="Vista previa del anuncio" />
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || view.saved} onClick={() => run(async () => setView(await call("generations/" + job.current.id + "/save", { method: "POST" })))}>
                {view.saved ? "Guardado" : "Guardar los tres"}</Button>
              {view.live ? <a className="underline self-center" href={api + piece + "/download"} download>Descargar promoción</a> : <p>Borrador privado o vencido</p>}
              {view.live && view.saved && <>
                <Button variant="outline" disabled={busy} onClick={() => run(async () => {await call("cover-piece/" + current.id,{method:"POST"});setCoverNotice("Portada publicada en la promoción.")})}>Usar como portada</Button>
                <Button variant="outline" disabled={busy} onClick={() => run(async () => {
                  const link = (await call(piece + "/links", { method: "POST" })).url
                  setUrl(link)
                  await navigator.clipboard.writeText(link)
                })}>Copiar enlace</Button>
                <Button variant="ghost" disabled={busy} onClick={() => run(async () => {
                  await call(piece + "/revoke", { method: "POST" }); setUrl("")
                })}>Revocar enlaces del formato</Button>
              </>}
            </div>
            {url && <input aria-label="Enlace para compartir" readOnly value={url} onFocus={e => e.target.select()} />}
          </>}
          {coverNotice && <p role="status">{coverNotice}</p>}
          {history && history.length > 0 && (
            <details className="rounded-md border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Historial de piezas generadas ({history.length})</summary>
              <ul className="mt-2 flex flex-col gap-2">
                {history.map(g => (
                  <li key={g.id} className="rounded border p-2">
                    <p className="text-xs text-muted-foreground">
                      {new Date(g.created_at).toLocaleString("es-CL")} · {g.mode === "ai" ? "fondo IA" : "composición automática"} · estado {g.status}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-3">
                      {g.pieces.map(p => (
                        <span key={p.id} className="flex items-center gap-2">
                          <a className="underline" href={p.preview_url} target="_blank" rel="noopener noreferrer">Ver {labels[p.format as keyof typeof labels] ?? p.format}</a>
                          {p.download_url && <a className="underline" href={p.download_url} download>Descargar</a>}
                          {p.active_link && <span className="text-xs">· enlace activo</span>}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          )}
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
