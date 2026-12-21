import "server-only"

/**
 * Cliente REST de Publora. Documentación consultada el 2026-12-21:
 *   Base:  https://api.publora.com/api/v1
 *   Auth:  header `x-publora-key: sk_...` (REST); MCP usa Bearer en mcp.publora.com)
 *   Listado de conexiones: GET /platform-connections → { connections: [...] }
 *   Crear publicación:     POST /create-post { content, platforms, scheduledTime }
 *                          → { postGroupId }
 *   Estado:                GET /get-post/{postGroupId} → { posts: [{ status }] }
 *   Estados documentados: scheduled | published | failed
 *
 * La API key vive exclusivamente en el entorno del servidor (PUBLORA_API_KEY).
 * Nunca se devuelve al cliente ni se registra; los errores se loguean sin clave.
 *
 * Superficie Agency (Company API): /company/contexts/v2, /company/connections,
 * /company/post-groups con X-Publora-Workspace-Id e Idempotency-Key. Requiere
 * plan Agency de Publora habilitado a solicitud (facturación propia). Se deja
 * detrás de PUBLORA_AGENCY_ENABLED y no se expone hasta validar condiciones.
 */

const DEFAULT_BASE = "https://api.publora.com/api/v1"

export class PubloraError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
    this.name = "PubloraError"
  }
}

/** Validación de formato documentada por Publora antes de gastar una llamada. */
export function isValidPubloraKey(key: string | undefined | null): key is string {
  return (
    typeof key === "string" &&
    key.length >= 20 &&
    key.length <= 200 &&
    key.startsWith("sk_") &&
    key.includes(".") &&
    /^[A-Za-z0-9._-]+$/.test(key)
  )
}

export function publoraReady(): boolean {
  return isValidPubloraKey(process.env.PUBLORA_API_KEY)
}

export function agencyEnabled(): boolean {
  return process.env.PUBLORA_AGENCY_ENABLED === "true" && publoraReady()
}

export interface PubloraConnection {
  platformId: string
  username?: string | null
  displayName?: string | null
}

export interface PubloraPostTarget {
  platform?: string
  status?: "scheduled" | "published" | "failed" | string
}

function base(): string {
  const custom = process.env.PUBLORA_API_BASE?.trim()
  return custom && /^https:\/\/[^\s]+$/.test(custom) ? custom : DEFAULT_BASE
}

async function call<T>(
  path: string,
  init: RequestInit & { idempotencyKey?: string; workspaceId?: string } = {},
): Promise<T> {
  const key = process.env.PUBLORA_API_KEY
  if (!publoraReady()) {
    throw new PubloraError("Publora no está configurado (falta PUBLORA_API_KEY válida)", 503)
  }

  const headers: Record<string, string> = {
    "x-publora-key": key!,
    "content-type": "application/json",
  }
  if (init.workspaceId) headers["X-Publora-Workspace-Id"] = init.workspaceId
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey

  const response = await fetch(`${base()}${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  })

  if (response.status === 401 || response.status === 403) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    throw new PubloraError(body?.error ?? "Publora rechazó la credencial", response.status)
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { error?: string; message?: string }
      | null
    throw new PubloraError(
      body?.error ?? body?.message ?? `HTTP ${response.status}`,
      response.status,
    )
  }
  if (response.status === 204) return {} as T
  return (await response.json()) as T
}

/** Cuentas sociales conectadas en Publora (plataforma). */
export async function listConnections(): Promise<PubloraConnection[]> {
  const data = await call<{ connections?: PubloraConnection[] }>("/platform-connections")
  return Array.isArray(data.connections) ? data.connections : []
}

/**
 * Crea una publicación. `scheduledTime` en ISO UTC; sin valor, Publora la
 * trata como borrador — aquí siempre se envía un instante (inmediato o futuro)
 * para que el post quede creado y programado en un solo paso.
 */
export async function createPost(input: {
  content: string
  platforms: string[]
  scheduledTime: string
}): Promise<string> {
  const data = await call<{ postGroupId?: string }>("/create-post", {
    method: "POST",
    body: JSON.stringify({
      content: input.content,
      platforms: input.platforms,
      scheduledTime: input.scheduledTime,
    }),
  })
  if (!data.postGroupId) throw new PubloraError("Publora no devolvió postGroupId", 502)
  return data.postGroupId
}

/** Estado por objetivo de la publicación (scheduled | published | failed). */
export async function getPost(postGroupId: string): Promise<PubloraPostTarget[]> {
  const data = await call<{ posts?: PubloraPostTarget[] }>(
    `/get-post/${encodeURIComponent(postGroupId)}`,
  )
  return Array.isArray(data.posts) ? data.posts : []
}

/** Contextos Company (Agency). Solo con PUBLORA_AGENCY_ENABLED; no se expone en UI. */
export async function listAgencyContexts(): Promise<unknown> {
  if (!agencyEnabled()) {
    throw new PubloraError("La superficie Agency no está habilitada", 503)
  }
  return call<unknown>("/company/contexts/v2")
}
