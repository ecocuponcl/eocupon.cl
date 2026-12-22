# Importes de referencia

La fuente de importes para el sitio, los datos estructurados y el checkout es `lib/pricing.ts`. El monto de CLP configurado se envía sin multiplicador a Flow. A la fecha no se ha decidido si es neto, exento o incluye IVA. Se retiraron ambas afirmaciones contradictorias de la interfaz y el SEO. Los importes siguientes son referencias técnicas. El responsable comercial y contable debe aprobar por escrito importe a cobrar, tratamiento tributario, documento de venta y vigencia. Bloquear ventas hasta entonces. No se modificaron contratos ni variables alojadas.

| Oferta | CLP predeterminado | Contratación |
| --- | ---: | --- |
| Instagram mensual | 9.000 | Panel |
| Instagram anual | 80.000 | API |
| Jumpseller mensual | 29.900 | Panel |
| Agencia mensual | 59.900 | Consulta |

Verificar las variables de entorno, los identificadores de plan, la periodicidad, la moneda, el callback y las boletas en sandbox. Reconstruir el sitio al modificar precios para que el contenido prerenderizado coincida con el cobro. Los contratos anteriores sin instantánea de importe requieren conciliación antes de cambiar precios.
