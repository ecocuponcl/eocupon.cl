// Obtiene un refresh token de Gmail para una cuenta de Google, con el flujo de
// aplicación de escritorio (loopback). Uso:
//
//   node scripts/gmail-oauth.mjs <ruta-al-client_secret.json> [puerto]
//
// Abre la URL que imprime, autoriza con la cuenta correcta, y el script
// captura el código solo. Al final escribe los valores en
// .env.gmail.generated (gitignored, permisos 0600) SIN imprimirlos en la
// terminal: el historial de shell y los logs de sesión no deben contener
// secretos. Mueve los valores a Vercel (producción) por canal privado.
import http from "node:http"
import { readFileSync, writeFileSync, chmodSync } from "node:fs"

const [file, portArg] = process.argv.slice(2)
if (!file) {
  console.error("Falta la ruta del client_secret.json")
  process.exit(1)
}

const port = Number(portArg) || 8765
const redirectUri = `http://localhost:${port}`
const scope = "https://www.googleapis.com/auth/gmail.send"

const secret = JSON.parse(readFileSync(file, "utf8"))
const cfg = secret.installed || secret.web
if (!cfg) {
  console.error("El JSON no tiene 'installed' ni 'web'")
  process.exit(1)
}

const authUrl =
  "https://accounts.google.com/o/oauth2/v2/auth?" +
  new URLSearchParams({
    client_id: cfg.client_id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope,
    access_type: "offline",
    prompt: "consent",
  }).toString()

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, redirectUri)
  const code = url.searchParams.get("code")
  const error = url.searchParams.get("error")

  if (error) {
    res.end("Error: " + error + " (puedes cerrar esta pestaña)")
    console.error("\nGoogle devolvió error:", error)
    server.close()
    process.exit(1)
  }
  if (!code) {
    res.end("Esperando el código…")
    return
  }

  res.end("Listo. Puedes cerrar esta pestaña y volver a la terminal.")
  server.close()

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cfg.client_id,
        client_secret: cfg.client_secret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    })
    const json = await tokenRes.json()
    if (!tokenRes.ok) {
      console.error("\nFallo el canje del código:", JSON.stringify(json))
      process.exit(1)
    }
    if (!json.refresh_token) {
      console.error("Google no devolvió refresh_token: repite con prompt=consent (ya lo pide el script).")
      process.exit(1)
    }
    // Nunca imprimir secretos en la terminal: quedan en scrollback, logs de
    // sesión y capturas. Se escriben a un archivo local restringido.
    const outFile = new URL("../../.env.gmail.generated", import.meta.url).pathname
    const mask = (v) => String(v).slice(0, 4) + "…" + String(v).slice(-3)
    writeFileSync(outFile,
      "# Generado por scripts/gmail-oauth.mjs — NO versionar. Mover a Vercel y borrar.\n" +
      "GMAIL_CLIENT_ID=" + cfg.client_id + "\n" +
      "GMAIL_CLIENT_SECRET=" + cfg.client_secret + "\n" +
      "GMAIL_REFRESH_TOKEN=" + json.refresh_token + "\n",
      { mode: 0o600 })
    chmodSync(outFile, 0o600)
    console.log("\n==================== RESULTADO ====================")
    console.log("Valores escritos en " + outFile + " (permisos 0600, fuera de git).")
    console.log("GMAIL_CLIENT_ID=" + mask(cfg.client_id))
    console.log("GMAIL_CLIENT_SECRET=" + mask(cfg.client_secret))
    console.log("GMAIL_REFRESH_TOKEN=" + mask(json.refresh_token))
    console.log("===================================================")
  } catch (err) {
    console.error("\nError de red:", err.message)
    process.exit(1)
  }
})

server.listen(port, () => {
  console.log("\n1) Abre esta URL en el navegador (con la cuenta correcta):\n")
  console.log(authUrl + "\n")
  console.log(`2) Autoriza. La respuesta llegará sola a ${redirectUri}.\n`)
})
