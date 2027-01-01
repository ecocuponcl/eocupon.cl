import assert from "node:assert/strict"
import { test } from "node:test"
import QRCode from "qrcode"
import sharp from "sharp"
import jsQR from "jsqr"
import { extractInstanceQr } from "../lib/rewards-qr.ts"
import { isSavedCard, readCardsOnDevice, saveCardOnDevice, forgetCardOnDevice } from "../lib/rewards-device.ts"
const coupon = "aaaaaaaa-0000-4000-8000-000000000001"
const instance = "bbbbbbbb-0000-4000-8000-000000000001"
test("QR personal y enlace histórico devuelven la instancia, no el programa",()=>{
  assert.equal(extractInstanceQr(instance),instance)
  assert.equal(extractInstanceQr(`https://www.ecocupon.cl/cupon/${coupon}/activar/${instance}`),instance)
  assert.equal(extractInstanceQr(`https://www.ecocupon.cl/cupon/${coupon}`),null)
  assert.equal(extractInstanceQr("https://example.com/foo/"+instance),null)
  assert.equal(extractInstanceQr("javascript:"+instance),null)
})
test("QR generado puede decodificarse por el mismo lector de cámara",async()=>{
  const png = await QRCode.toBuffer(instance,{width:320,margin:4,errorCorrectionLevel:"M"})
  const {data,info} = await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  const result = jsQR(new Uint8ClampedArray(data),info.width,info.height)
  assert.ok(result)
  assert.equal(extractInstanceQr(result.data),instance)
})
test("Tarjetas guardadas localmente: deduplicar, validar y retirar sin modificar el servidor",()=>{
  const storage = new Map()
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}})
  const card={couponId:coupon,instanceId:instance,title:"Premio",business:"Comercio"}
  assert.equal(isSavedCard(card),true)
  assert.equal(isSavedCard({...card,couponId:"https://evil.invalid"}),false)
  assert.equal(saveCardOnDevice(card),true)
  assert.equal(saveCardOnDevice(card),true)
  assert.equal(readCardsOnDevice().length,1)
  assert.equal(forgetCardOnDevice(instance),true)
  assert.equal(readCardsOnDevice().length,0)
})
