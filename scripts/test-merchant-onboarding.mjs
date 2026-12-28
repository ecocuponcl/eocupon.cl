import test from "node:test"
import assert from "node:assert/strict"
import { readPreferences, defaultPreferences, recommendedPlan, primaryRoute } from "../lib/merchant-onboarding.ts"
test("preferences accept only known UI fields",()=>{assert.equal(readPreferences(undefined),null);assert.equal(readPreferences({channel:"ecommerce",assistant:"chatgpt",design:"own",completed:true,plan:"agencia"})?.channel,"ecommerce");assert.equal(readPreferences({channel:"invalid",assistant:"none",design:"own",completed:true}),null)})
test("current Ecommerce and Agency default to product workflow",()=>{assert.equal(defaultPreferences("business").channel,"ecommerce");assert.equal(defaultPreferences("agencia").channel,"ecommerce");assert.equal(defaultPreferences("pro").channel,"emprendedor")})
test("recommendation is separate from actual entitlements",()=>{assert.equal(recommendedPlan("ecommerce"),"Ecommerce");assert.equal(primaryRoute("ecommerce","free"),"/dashboard/crear");assert.equal(primaryRoute("ecommerce","pro"),"/integraciones?onboarding=jumpseller#comercios");assert.equal(primaryRoute("otros","business"),"/dashboard/crear")})
