import { test } from "node:test"
import assert from "node:assert/strict"
import { oauthLoginReturnTo } from "../lib/oauth/login-return.mjs"
const id="12345678-1234-1234-1234-123456789abc"
test("retorna al consentimiento exacto tras autenticarse",()=>{
  assert.equal(oauthLoginReturnTo("/oauth/consent?authorization_id="+id),"/oauth/consent?authorization_id="+id)
  const input="/oauth/authorize?authorization_id="+id+"&state=abc%2Bdef&redirect_uri=https%3A%2F%2Fexample.com%2Fcallback"
  assert.equal(oauthLoginReturnTo(input),input)
})
test("rechaza redirecciones externas, rutas normalizadas e IDs inválidos",()=>{
  for(const bad of ["https://evil.example","//evil.example","/\\evil.example","/a/../oauth/consent?authorization_id="+id,"/oauth/consent?authorization_id=bad","/oauth/authorize?authorization_id="+id+"&authorization_id="+id,"/oauth/consent?authorization_id="+id+"&next=https://evil.example","/oauth/consent?authorization_id="+id+"#fragment","/oauth/authorize?authorization_id="+id+"&state=%0a","/oauth/authorize?authorization_id="+id+"&x=1"]) assert.equal(oauthLoginReturnTo(bad),null,bad)
})
