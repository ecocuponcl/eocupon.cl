# Prueba local · 1.0.0-beta.1

Ejecutar con Node 22 o superior. Desde el directorio mcp usar npm ci y node server.mjs --check para validar las 11 operaciones con un cliente MCP. Usar node server.mjs --demo como comando de servidor stdio para conversar con un agente. El modo demo ignora credenciales, genera un QR de prueba, simula los formatos, devuelve enlaces ficticios y borra el estado al salir. No contiene generación de IA real. No es una URL MCP remota.

# Ecocupon MCP 1.0 · piloto local

Servidor MCP por stdio para un comercio y una sesión. Requiere Node 22 o superior. Instalar desde la raíz de la rama con `npm ci --prefix mcp --ignore-scripts`. Probar con `node --test mcp/server.test.mjs`. Las pruebas lanzan el servidor por stdio y simulan la API sin credenciales reales.

## Configuración

1. Desplegar la rama en un entorno de prueba con Supabase aislado y ECOCUPON_MCP_ENABLED=true en el servidor. Usar la URL final HTTPS sin redirecciones. Para desarrollo se admite http://localhost:3000.
2. Para Creative aplicar 0023–0026 y configurar las variables de docs/creative-pilot.md. Comenzar con CREATIVE_PROVIDER=demo. La lista de cupones, los borradores y las métricas no requieren Creative.
3. Configurar un proceso por usuario. Inyectar ECOCUPON_URL y ECOCUPON_ACCESS_TOKEN desde el gestor de secretos del cliente. Usar exclusivamente el access_token temporal de sesión de Supabase del comercio en ese entorno. Nunca pasar claves de servicio, refresh tokens ni cookies al modelo. Al expirar renovar la sesión e iniciar el proceso con el token nuevo. No hay OAuth automático.
4. Ejemplo para Codex con las variables ya configuradas en el proceso padre. Ajustar la ruta a una copia permanente del repositorio.

```toml
[mcp_servers.Ecocupon]
command = "node"
args = ["/ruta/absoluta/eocupon.cl/mcp/server.mjs"]
env_vars = ["ECOCUPON_URL", "ECOCUPON_ACCESS_TOKEN", "ECOCUPON_SCOPES"]
tool_timeout_sec = 110
```

## Operaciones

Por defecto list_coupons devuelve 25 cupones por página con offset desde 0. get_metrics recibe couponId y cuenta canjes mediante las instancias. get_balance devuelve unidades. get_creative recibe generationId y preview_creative recibe pieceId.

ECOCUPON_SCOPES es una lista separada por comas que controla las herramientas locales. El token conserva los permisos completos de la sesión del usuario. No exponer este proceso como servicio compartido.

- draft habilita create_coupon. Crea un cupón privado con canje único. Verificar el resultado antes de repetir una solicitud interrumpida.
- generate habilita upload_photo, import_photo, create_photo_reference, register_import, generate_creative y save_creative. Subir base64 sin prefijo con mime y couponId, o pedir antes una URL de carga firmada con create_photo_reference y cerrarla con register_import: el archivo no pasa por el modelo y el recorrido web del panel sigue disponible como alternativa. En generate_creative usa mode compose (composición automática sin IA) o mode ai solo si el comercio contrató la generación de pago. Usar el photoId y un requestId UUID por intención. Conservarlo en reintentos. Consultar el id devuelto con get_creative y revisar las piezas antes de guardar. Para fotos grandes conviene usar la web y evitar enviar base64 al modelo.
- share habilita share_creative y revoke_creative por pieceId. El enlace requiere una oferta pública vigente y una pieza guardada. Revocar invalida todos los enlaces de ese formato.

Antes del piloto real verificar dos cuentas con RLS, cuotas concurrentes, enlaces revocados y vencimiento de sesión. Las métricas son agregadas por cupón. La atribución por canal sigue pendiente. Para desactivar el acceso por token apagar ECOCUPON_MCP_ENABLED y detener el proceso.
