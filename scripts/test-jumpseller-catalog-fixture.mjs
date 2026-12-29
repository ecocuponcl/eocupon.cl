import { parsePublicHttpsUrl } from '../lib/security/url.mjs';
import assert from 'node:assert/strict';

function httpsUrl(raw) {
  const p = raw ? parsePublicHttpsUrl(raw) : null;
  return p ? p.toString().slice(0, 500) : null;
}
function plainDescription(raw) {
  if (!raw) return null;
  const t = raw.replace(/<(br|\/p|\/li|\/div)[^>]*>/gi,' ').replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<')
    .replace(/&gt;/gi,'>').replace(/&quot;/gi,'\"').replace(/\s+/g,' ').trim();
  return t ? t.slice(0, 500) : null;
}
function products(rows, account_id, batch) {
  return rows.flatMap(({ product: p }) => {
    const sortedImages = [...(p.images||[])].sort((a,b)=>(a.position??0)-(b.position??0));
    const productImage = httpsUrl(sortedImages[0]?.url);
    const description = plainDescription(p.description);
    const permalink = p.permalink ? String(p.permalink).trim().slice(0,300) : null;
    return (p.variants?.length ? p.variants : [p]).map((v) => ({
      account_id, external_id: String(p.id), variant: v===p?'':String(v.id),
      title: p.name, sku: v.sku??null, price: v.price??p.price??null,
      image_url: httpsUrl(v.image?.url) || productImage, description, permalink
    }));
  });
}
// Caso Motul
const r = products([{product:{id:7100,name:'Motul 7100 4T 10W-40',
  description:'<p>Aceite sintético</p>',permalink:'https://4timerepuestos.cl/motul-7100',
  images:[{url:'https://cdnx.jumpseller.com/4time/motul.jpg',position:1}],
  variants:[{id:7101,sku:'MOT-1L',price:29990},{id:7102,sku:'MOT-4L',price:89990}]
}}],'acc','b');
assert.equal(r.length,2);
assert.equal(r[0].image_url,'https://cdnx.jumpseller.com/4time/motul.jpg');
assert.equal(r[1].image_url,'https://cdnx.jumpseller.com/4time/motul.jpg');
assert.equal(r[0].description,'Aceite sintético');
assert.equal(r[0].permalink,'https://4timerepuestos.cl/motul-7100');
console.log('OK Motul: imagen, descripción y URL se propagan a 2 variantes');
