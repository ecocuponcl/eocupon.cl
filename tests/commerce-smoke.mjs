import { chromium } from "@playwright/test"
import assert from "node:assert/strict"

const origin = "http://127.0.0.1:38419"
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route("**/*", route => route.request().url().startsWith(origin+"/") ? route.continue() : route.abort())
  for (const width of [375, 1440]) {
    await page.setViewportSize({width,height:900})
    for (const path of ["/","/stickers","/creative","/integraciones","/reciclaje","/recicla","/planes"]) {
      const res = await page.goto(origin + path, {waitUntil:"domcontentloaded"})
      assert.equal(res.status(),200,path)
      if(path==="/") {
        assert.match(await page.locator("h1").innerText(), /sticker/i)
        assert.equal(await page.locator('main a[href="/cuponera"] svg').count(),1)
      }
      if(path.startsWith("/recicla")) assert.equal(await page.locator("#piloto").count(),1)
      if(path==="/planes") assert.equal(new URL(page.url()).pathname,"/precios")
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)
      assert(overflow<=1,path+" overflow "+overflow)
      console.log(width,path,res.status())
    }
  }
} finally { await browser.close() }
