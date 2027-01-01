"use client"
import { useEffect, useState } from "react"
import QRCode from "qrcode"

// La capacidad personal se renderiza localmente; no se envía al endpoint de imágenes ni se cachea.
export function PersonalRewardQr({ data }: {data:string}) {
  const [src,setSrc] = useState("")
  const [failed,setFailed] = useState(false)
  useEffect(()=>{
    let active=true
    QRCode.toDataURL(data,{width:320,margin:4,errorCorrectionLevel:"M"}).then(url=>{if(active)setSrc(url)}).catch(()=>{if(active)setFailed(true)})
    return ()=>{active=false}
  },[data])
  if (failed) return <p className="text-sm text-destructive">QR no disponible. Usa el código manual.</p>
  if (!src) return <div className="h-36 w-36" role="status">Preparando QR…</div>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR personal de la tarjeta" width={192} height={192} className="h-44 w-44 sm:h-48 sm:w-48"/>
}
