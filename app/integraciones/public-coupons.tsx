"use client"

import Link from "next/link"
import { useState } from "react"

type Coupon={id:string;title:string;business_name:string;discount_percentage:number}

export function PublicCoupons(){
  const [rows,setRows]=useState<Coupon[]>()
  const [busy,setBusy]=useState(false)
  const [failed,setFailed]=useState(false)
  async function run(){
    setBusy(true)
    setFailed(false)
    try{
      const res=await fetch("/api/mcp",{method:"POST",
        headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},
        body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_public_coupons",arguments:{}}})})
      const list=(await res.json()).result?.structuredContent?.coupons
      if(!Array.isArray(list)) throw Error()
      setRows(list)
    }catch{setFailed(true)}finally{setBusy(false)}
  }
  return <section>
    <button className="eco-btn eco-btn--primary" disabled={busy} onClick={run}>
      {busy?"Consultando…":"Probar MCP · Ver cupones"}
    </button>
    <div aria-live="polite">
      {failed?<p>No pudimos consultar el catálogo. Intenta nuevamente.</p>:rows && <>
        <p>{rows.length ? "Respuesta del MCP · "+rows.length+" promociones" : "Consulta exitosa. No hay promociones públicas vigentes."}</p>
        {rows.map(c=><Link key={c.id} className="block border-t py-4" href={"/cupon/"+c.id}>
          <strong>{c.discount_percentage}% · {c.business_name} ↗</strong>{c.title}
        </Link>)}
      </>}
    </div>
  </section>
}
