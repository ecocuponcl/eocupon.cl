import test from "node:test"
import assert from "node:assert/strict"
import { commercialPrompts, stockGuidance } from "../lib/commercial-guide.ts"

test("catálogo solo se sugiere cuando el plan lo admite", () => {
  assert.match(commercialPrompts(true)[1].title, /catálogo/)
  assert.doesNotMatch(commercialPrompts(false)[1].prompt, /catálogo/)
  assert.equal(commercialPrompts(true).length, 4)
})

test("los ejemplos no prometen publicar, modificar checkout ni inventar resultados", () => {
  const ecommerce = commercialPrompts(true).map(p => p.prompt).join(" ")
  assert.match(ecommerce, /no publiques ni cambies el checkout/)
  assert.match(ecommerce, /confirma el consumo de cupo/)
  assert.match(ecommerce, /compras verificadas/)
})

test("stock bajo es una señal, no un descuento automático", () => {
  assert.match(stockGuidance(0), /Sin stock/)
  assert.match(stockGuidance(1), /Pocas unidades/)
  assert.match(stockGuidance(5), /margen/)
  for (const stock of [6, 100, null, -1, NaN, Infinity, 0.5]) assert.equal(stockGuidance(stock), null)
})
