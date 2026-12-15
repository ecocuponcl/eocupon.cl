import assert from "node:assert/strict"
import test from "node:test"
import { couponBackLink } from "../../lib/coupon-navigation.ts"

test("la vista previa vuelve al mismo panel que abrió el cupón", () => {
  assert.deepEqual(couponBackLink("panel"), {
    href: "/dashboard",
    label: "Volver a Mis cupones",
  })
  assert.deepEqual(couponBackLink("mis-cupones"), {
    href: "/dashboard/mis-cupones",
    label: "Volver a Mis cupones",
  })
})

test("el enlace público y otros orígenes vuelven a la cuponera pública", () => {
  for (const source of [undefined, "otro", ["panel", "mis-cupones"]]) {
    assert.deepEqual(couponBackLink(source), {
      href: "/cuponera",
      label: "Volver a la cuponera",
    })
  }
})
