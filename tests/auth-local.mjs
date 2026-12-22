import assert from "node:assert/strict"
import { setTimeout as wait } from "node:timers/promises"
const url = "http://127.0.0.1:9999/"
for (let i=0;i<90;i++) {
  if (await fetch(url+"health").then(r=>r.ok,()=>false)) break
  await wait(300)
}
const post=(path,data,token)=>fetch(url+path,{
  method:"POST",headers:{"Content-Type":"application/json",...(token&&{authorization:"Bearer "+token})},
  body:JSON.stringify(data)
})
for (const name of ["alpha","beta"]) {
  const signup=await post("signup",{email:name+"@example.org",password:crypto.randomUUID()})
  assert.equal(signup.status,200)
  const session=await signup.json()
  const refresh=await post("token?grant_type=refresh_token",{refresh_token:session.refresh_token})
  assert.equal(refresh.status,200)
  const next=await refresh.json()
  assert.equal(next.user.id,session.user.id)
  assert.notEqual(next.refresh_token,session.refresh_token)
  const profiles=await fetch("http://127.0.0.1:3000/profiles?select=id",{
    headers:{authorization:"Bearer "+next.access_token}
  })
  assert.deepEqual(await profiles.json(),[{id:session.user.id}])
  assert.equal((await post("logout",{},next.access_token)).status,204)
  assert.equal((await post("token?grant_type=refresh_token",{refresh_token:next.refresh_token})).status,400)
}
console.log("OK GoTrue, dos altas, rotación, lectura propia y revocación de refresh")
