# Creative · Piloto P0

La función se entrega apagada. Aplicar 0023–0026 en orden en Supabase de prueba. Confirmar que las políticas existentes de storage.objects no conceden acceso global. Verificar con dos usuarios antes de habilitar. Nunca usar claves reales en CI.

- NEXT_PUBLIC_CREATIVE_ENABLED=true en build y CREATIVE_ENABLED=true en servidor.
- CREATIVE_MONTHLY_LIMIT entero positivo por usuario y mes UTC. Sin valor, API desactivada.
- CREATIVE_PROVIDER=demo para pruebas. La simulación usa saldo de la base de pruebas.
- Para IA configurar CREATIVE_PROVIDER_URL (HTTPS), CREATIVE_PROVIDER_KEY y quitar demo. El adaptador espera POST JSON con prompt y size, Idempotency-Key y Bearer, y respuesta binaria PNG. Usar un endpoint confiable limitado en costo y tamaño. No se transmite la fotografía.
- NEXT_PUBLIC_SITE_URL del entorno para links y QR. Verificar límite HTTP del alojamiento para cargas de hasta 10 MiB.
- Node 22.18+ · node --experimental-strip-types --test tests/creative.test.mjs

El MVP usa POST síncrono y consulta por ID. En caso de caída revisar pending y reconciling con el proveedor antes de liberar reservas. Los enlaces duran 30 días y devuelven la imagen con QR. Revocar mediante POST /api/creative/pieces/{id}/revoke. Al apagar CREATIVE_ENABLED se deshabilitan también los enlaces.

Pendiente antes de producción: cola durable y conciliación de costos, limpieza de objetos, límites por plan y carga, historial de versiones, pruebas RLS y de concurrencia en PostgreSQL, prueba móvil y prueba real del proveedor. P1 y P2 siguen en el PRD.
