# Precios de EcoCupón e IVA

Para las altas nuevas se recuperó el criterio del catálogo de `ba35f4c` en `app/precios/page.tsx` y `app/cupones/page.tsx`. Los precios publicados allí eran netos más IVA. Se eligieron los $29.900 del catálogo versionado para Jumpseller. La referencia antigua de $29.990 de Business en los documentos comerciales locales corresponde a otra oferta.

| Oferta | Neto CLP | IVA 19 % | Total CLP | Canal |
| --- | ---: | ---: | ---: | --- |
| Instagram mensual | 9.000 | 1.710 | 10.710 | Panel |
| Instagram anual | 80.000 | 15.200 | 95.200 | API |
| Jumpseller mensual | 29.900 | 5.681 | 35.581 | Panel |
| Agencia mensual | 59.900 | 11.381 | 71.281 | Consulta |

La lógica de `lib/pricing.ts` redondea el IVA al peso y suma una sola vez. Las páginas y el JSON-LD muestran el total con IVA. Las altas de Flow emplean ese mismo importe. La prueba de `tests/commerce.test.mjs` coteja los totales y separa una factura nueva de un contrato anterior.

## Transición de contratos

- Las variables nuevas de netos e identificadores usan los prefijos `FLOW_NET_` y `FLOW_VAT_ID_`, respectivamente, con los sufijos `INSTAGRAM_MONTHLY`, `INSTAGRAM_ANNUAL` y `JUMPSELLER_MONTHLY`. Los valores predeterminados apuntan a identificadores nuevos de planes. Reconstruir la aplicación al cambiar el catálogo.
- Conservar `FLOW_PRICE_*` y `FLOW_PLAN_ID_*` históricos. La conciliación usa primero la instantánea vinculada a la intención y, cuando no existe, `LEGACY_PLANS`. No sustituir contratos existentes ni aplicar el recargo de nuevo a sus pagos.
- Antes de vender, contrastar los contratos históricos en copia autorizada, el total de cada plan, la periodicidad, el callback, la factura y el comprobante. No se cambiaron planes ni credenciales remotos. El cálculo local no acredita emisión tributaria ni cobro en Flow.
