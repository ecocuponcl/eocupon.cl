import test from "node:test"
import assert from "node:assert/strict"
import { catalogQuery, linkedProductId, productsWithPhotos } from "../lib/creative/catalog.ts"

test("recupera el producto vinculado aunque no aparezca en la página inicial", () => {
  const p042 = {id:"p042", title:"Foco Yamaha FZ-25", sku:"P042", image_url:"https://example.com/photo.png"}
  assert.equal(linkedProductId([{coupon_id:"otro",product_id:"p1"},{coupon_id:"c1",product_id:"p042"}],"c1"), "p042")
  assert.deepEqual(productsWithPhotos([{id:"p1",title:"Otro",image_url:null}],p042),[p042])
})
test("no duplica el producto vinculado ni presenta opciones sin foto",()=>{
  const selected={id:"p1",title:"Producto",image_url:"https://example.com/a.png"}
  assert.deepEqual(productsWithPhotos([selected,{id:"x",title:"X",image_url:null}],selected),[selected])
  assert.equal(linkedProductId([{coupon_id:"otro",product_id:"p1"}],"c1"),"")
})
test("paginación, búsquedas por SKU y selección exacta usan parámetros escapados",()=>{
  const q=new URLSearchParams(catalogQuery(8," P042 + 10% ","p042"))
  assert.equal(q.get("page"),"8")
  assert.equal(q.get("q"),"P042 + 10%")
  assert.equal(q.get("product"),"p042")
})
