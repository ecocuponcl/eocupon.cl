export class PubloraConnectionError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/** Verify the merchant's own dashboard-issued credential. No publishing or global key. */
export async function verifyPublora(apiKey: string, fetcher: typeof fetch = fetch) {
  if (!/^sk_[a-zA-Z0-9_-]{4,100}\.[a-zA-Z0-9]{20,128}$/.test(apiKey))
    throw new PubloraConnectionError("Ingresa una API key válida de Publora", 400);
  let response: Response;
  try {
    response = await fetcher("https://api.publora.com/api/v1/platform-connections", {
      headers: { "x-publora-key": apiKey, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new PubloraConnectionError("Publora no respondió. Intenta nuevamente.", 502);
  }
  if (response.status === 401 || response.status === 403)
    throw new PubloraConnectionError("Publora rechazó la credencial", 401);
  if (!response.ok) throw new PubloraConnectionError("Error temporal de Publora", 502);
  const body = await response.json().catch(() => null);
  if (body?.success !== true || !Array.isArray(body.connections))
    throw new PubloraConnectionError("Respuesta de Publora no válida", 502);
  const connections = body.connections.filter(
    (c: unknown) => c && typeof c === "object" &&
      "platformId" in c && typeof c.platformId === "string" && c.platformId.length > 0 &&
      (!("connectionStatus" in c) || c.connectionStatus !== "reconnect_required"),
  );
  if (!connections.length)
    throw new PubloraConnectionError("Conecta al menos una cuenta social en Publora primero", 409);
  return { count: connections.length };
}
