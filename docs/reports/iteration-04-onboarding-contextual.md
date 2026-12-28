# Iteración onboarding contextual — 28-12-2026
No se cambia producción, planes, cuotas ni permisos. Las preferencias son metadatos de UX del usuario, nunca autorización. El acceso real sigue validado por el servidor.
- Dashboard: modal de 4 pasos, preferencias persistentes, acceso a personalizar; cuentas con campañas existentes o Ecommerce/Agencia no bloqueadas. "Ahora no" descarta el modal durante la sesión; Guardar persiste preferencias.
- Plan pro puede llegar al start/sync Jumpseller (la API ya lo permite); la prueba está condicionada al backend. El catálogo conserva el gate Ecommerce.
- Integraciones: no repetir selección comercial en sesión autenticada; comandos, petición de ejemplo, Agencia y cuponera siguen accesibles.
- Creative no se elimina ni se modifica: fotografía propia/catálogo, importación de diseño externo Canva, QR, descarga, formatos y métricas.
## Aceptación en staging aislado antes de merge
1. Nueva cuenta pro: seleccionar Emprendedor, probar persistencia y salida; crear cupón borrador, subir foto propia; descargar y comprobar QR, publicar solo con autorización.
2. Nueva cuenta pro: elegir Ecommerce, conectar Jumpseller de prueba; validar sync y otorgamiento de prueba elegible exactamente una vez. No usar credenciales del comercio real.
3. Cuenta Ecommerce existente: no mostrar onboarding automáticamente; abrir Personalizar, mantener plan y catálogo.
4. Canva: usar cuenta propia, exportar PNG/JPG, importar en el cupón; comprobar composición con código y QR; no afirmar integración automática.
5. Kaggle: mantener notebook y worker; staging únicamente, validar GPU + heartbeat + trabajo real + MP4 y QR; no habilitar video comercial antes de evidencia.
6. Publora: preservar conexión; probar API key propia de staging, aislamiento y publicación autorizada en cuenta de prueba; Metricool sigue como investigación sin integración implementada.
7. OAuth MCP: reautorizar cuenta de prueba, verificar get_account, list_catalog y métricas; no publicar el complemento aún.
No usar preview con base productiva para pruebas que escriban datos. No ejecutar pagos ni generación IA de pago sin permiso.
