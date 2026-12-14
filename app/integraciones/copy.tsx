"use client"

import { useState } from "react"
import s from "./guide.module.css"

export function Copy({value}:{value:string}) {
  const [label,setLabel]=useState("Copiar")
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setLabel("Copiado ✓")
      setTimeout(()=>setLabel("Copiar"),2500)
    } catch { setLabel("Selecciona el texto y copia manualmente") }
  }
  return <div className={s.copy}>
    <code>{value}</code>
    <button type="button" aria-live="polite" onClick={copy}>{label}</button>
  </div>
}
