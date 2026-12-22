# Importes de referencia

La fuente de importes para el sitio y el checkout es `lib/pricing.ts`. Los valores se muestran como precios finales. Se conservaron los montos configurados y se retiró el recargo anunciado por separado. Esta decisión requiere confirmación comercial y tributaria antes de la primera venta. No se cambiaron planes de Flow ni variables alojadas.

| Oferta | Total CLP predeterminado | Contratación |
| --- | ---: | --- |
| Instagram mensual | 9.000 | Panel |
| Instagram anual | 80.000 | API |
| Jumpseller mensual | 29.900 | Panel |
| Agencia mensual | 59.900 | Consulta |

Verificar las variables de entorno, los identificadores de plan, la periodicidad, la moneda, el callback y las boletas en sandbox. Reconstruir el sitio al modificar precios para que el contenido prerenderizado coincida con el cobro. Los contratos anteriores sin instantánea de importe requieren conciliación antes de cambiar precios.
