import { test } from "node:test"
import assert from "node:assert/strict"
import sharp from "sharp"
import {render,background,formats,normalize,publishable,fingerprint} from "../lib/creative/renderer.ts"

const offer={business_name:"Taller & Sur",title:"Taladro",id:"demo",discount_percentage:15,is_public:true,expires_campaign_at:null}
test("three PNGs from one background",async()=>{
  process.env.CREATIVE_PROVIDER="demo"
  const bg=await background("test")
  for(const height of Object.values(formats)){
    const image=await sharp(await render(offer,bg,bg,height,"https://example.com")).metadata()
    assert.deepEqual([image.width,image.height,image.format],[1080,height,"png"])
  }
  await assert.rejects(normalize(bg,"image/jpeg"))
})
test("commercial changes invalidate the asset",()=>{
  assert.notEqual(fingerprint(offer),fingerprint({...offer,discount_percentage:20}))
  assert(!publishable({...offer,is_public:false}))
  assert(!publishable({...offer,expires_campaign_at:"2020-01-01"}))
})
