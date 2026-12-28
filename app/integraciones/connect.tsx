"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import s from "./connect.module.css";
import { SITE_URL } from "@/lib/site-url";
import type { PlanType } from "@/lib/plans";

const channels = {
  instagram: "Instagram",
  jumpseller: "Jumpseller",
  qr: "QR físico",
  whatsapp: "WhatsApp",
  direct: "Directo",
};
type Channel = keyof typeof channels;
type Account = {
  provider: "jumpseller" | "instagram" | "omnisend" | "publora";
  label?: string;
  enabled: boolean;
  synced?: string;
  busy?: boolean;
  issue?: string;
};
type Data = {
  plan: PlanType;
  accounts: Account[];
  products: {
    id: string;
    title: string;
    sku: string | null;
    variant: string;
    price: number | null;
    discount_price?: number | null;
    stock: number | null;
    image_url?: string | null;
    description?: string | null;
    permalink?: string | null;
  }[];
  count: number;
  coupons: {
    id: string;
    title: string;
    coupon_code: string;
    is_public: boolean;
    expires_campaign_at: string | null;
    publishable: boolean;
  }[];
  offers: { coupon_id: string; product_id: string; connect_products: { title: string } }[];
  posts: {
    coupon_id: string;
    status: string;
    reach: number | null;
    created_at: string;
  }[];
  metrics: {
    coupon_id: string;
    channel: Channel;
    visits: number;
    claims: number;
    redeemed: number;
  }[];
};

/** Tarjetas visibles: Publora, Instagram, Jumpseller. Omnisend oculto en UI. */
const VISIBLE_PROVIDERS: Array<"jumpseller" | "instagram" | "publora"> = [
  "instagram",
  "jumpseller",
  "publora",
];
const PROVIDER_PLAN_REQUIRED: Record<string, PlanType | null> = {
  instagram: "pro",
  jumpseller: "business",
  publora: "pro",
  omnisend: null,
};
const PLAN_RANK: Record<PlanType, number> = { free: 0, pro: 1, business: 2, agencia: 3 };
const PLAN_DISPLAY: Record<PlanType, string> = {
  free: "Sin plan activo",
  pro: "Emprendedor",
  business: "Ecommerce",
  agencia: "Agencia",
};
function planAllows(userPlan: PlanType, required: PlanType | null) {
  if (!required) return true;
  return PLAN_RANK[userPlan] >= PLAN_RANK[required];
}

const anonymous: Account[] = [
  { provider: "instagram", enabled: false },
  { provider: "jumpseller", enabled: false },
  { provider: "publora", enabled: false },
];

export default function Connect() {
  const [data, setData] = useState<Data | null>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [coupon, choose] = useState("");
  const [channel, setChannel] = useState<Channel>("direct");
  const [productSearch, setProductSearch] = useState("");
  const [omnisendKey, setOmnisendKey] = useState("");
  const [publoraKey, setPubloraKey] = useState("");
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [onboardingProvider, setOnboardingProvider] = useState<"instagram" | "jumpseller" | null>(null);

  useEffect(() => {
    const u = new URL(location.href);
    const requested = u.searchParams.get("onboarding");
    if (requested === "instagram" || requested === "jumpseller") queueMicrotask(() => setOnboardingProvider(requested));
    if (u.searchParams.has("error")) {
      const error = u.searchParams.get("error");
      queueMicrotask(() =>
        setNotice(
          error === "Autoriza una sola cuenta profesional"
            ? error
            : "No pudimos conectar. Revisa la cuenta, sus permisos y si ya está vinculada.",
        ),
      );
      history.replaceState(null, "", "/integraciones#comercios");
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const params = new URLSearchParams({ page: String(page) });
        if (productSearch.trim()) params.set("q", productSearch.trim());
        const r = await fetch("/api/connect/status?" + params.toString(), {
          cache: "no-store",
        });
        if (!active) return;
        if (r.status === 401) { setData(null); return; }
        if (!r.ok) throw Error();
        const d: Data = await r.json();
        if (!active) return;
        setData(d);
        if (d.accounts.some((a) => a.provider !== "omnisend" && (a.busy || (a.label && !a.synced && !a.issue))))
          timer = setTimeout(load, 4000);
      } catch {
        if (active) setNotice("No se pudo consultar el estado. Recarga la página.");
      }
    }
    const debounce = setTimeout(load, productSearch.trim() ? 250 : 0);
    return () => { active = false; clearTimeout(debounce); clearTimeout(timer); };
  }, [page, productSearch, revision]);

  async function run(path: string, product?: string, apiKey?: string) {
    if (busy) return;
    if (path.endsWith("/disconnect") && !confirm(
      path.startsWith("omnisend/")
        ? "Se borrará de Ecocupon la API key cifrada de Omnisend. Los contactos que ya se enviaron a Omnisend se conservarán en esa cuenta."
        : "Se borrarán las credenciales, los productos importados y el historial local de publicaciones de esta conexión. Tus cupones se conservarán. Para revocar el permiso externo, elimina también la app en el proveedor.",
    )) return;
    if (path.endsWith("/publish") && !confirm(
      "¿Publicar ahora esta promoción en Instagram? El código y el enlace serán públicos.",
    )) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/connect/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coupon, product, apiKey }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      if (result.url) { location.assign(result.url); return; }
      setNotice(
        path.endsWith("/disconnect")
          ? "Conexión eliminada en Ecocupon. Puedes retirar el permiso en el proveedor."
          : "Cambios guardados.",
      );
      if (path === "omnisend/connect") setOmnisendKey("");
      if (path === "publora/connect") setPubloraKey("");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Intenta nuevamente");
    } finally {
      setBusy(false);
      refresh((v) => v + 1);
    }
  }

  const userPlan: PlanType = data?.plan ?? "free";
  const post = data?.posts.find((x) => x.coupon_id === coupon);
  const selectedCoupon = data?.coupons.find((x) => x.id === coupon);
  const publicCoupon = !!selectedCoupon?.publishable;
  const url = SITE_URL + "/cupon/" + coupon + "?canal=" + channel;
  const offer = data?.offers.find((x) => x.coupon_id === coupon);
  const products = data?.products ?? [];

  // data === undefined: cargando — no mostrar tarjetas aún para no engañar
  // data === null:      sin sesión — mostrar tarjetas en modo anónimo
  // data !== null/undefined: sesión activa con estado real
  const isLoading = data === undefined;
  const isLoggedOut = data === null;
  const visibleAccounts =
    isLoading ? [] :
    isLoggedOut ? anonymous.filter(a => a.provider !== "publora") :
    data.accounts.filter(a => {
      if (!VISIBLE_PROVIDERS.includes(a.provider as typeof VISIBLE_PROVIDERS[number])) return false;
      if (onboardingProvider) return a.provider === onboardingProvider;
      if (a.provider === "publora") return Boolean(a.label);
      if (a.provider === "jumpseller") return planAllows(userPlan, "pro") || Boolean(a.label);
      return true;
    });

  return (
    <section className={s.panel} id="comercios">
      <div className={s.top}>
        <b>INTEGRACIONES</b>
        <a href="#asistentes">Asistentes IA y MCP ↓</a>
      </div>
      <h2>{onboardingProvider === "instagram" ? "Configura tu Instagram" : onboardingProvider === "jumpseller" ? "Conecta tu tienda" : "Conexiones de tu comercio"}</h2>
      <p>{onboardingProvider === "instagram" || userPlan === "pro" ? "Instagram es opcional. Crea tu promoción y comparte la imagen y el enlace manualmente, incluso si todavía no tienes una cuenta profesional." : "Sincroniza tu catálogo Jumpseller: tu tienda conserva productos y stock, EcoCupon administra la promoción y los canjes."}</p>
      <ol className={s.flow} aria-label="Flujo de una promoción">
        <li><span>1</span><strong>{onboardingProvider === "instagram" || userPlan === "pro" ? "Prepara tu canal" : "Conecta"}</strong><small>{onboardingProvider === "instagram" || userPlan === "pro" ? "Opcional: conecta Instagram" : "Autoriza tu tienda"}</small></li>
        <li><span>2</span><strong>Promociona</strong><small>Crea una oferta y su publicidad</small></li>
        <li><span>3</span><strong>Comparte</strong><small>Enlace y QR, visitas y canjes</small></li>
      </ol>
      {data && <div className={s.row}>
        <Link href="/dashboard">← Volver al panel</Link>
        <Link href="/dashboard/crear">Crear promoción →</Link>
        {onboardingProvider && <Link href="/integraciones#comercios" onClick={() => setOnboardingProvider(null)}>Ver mis conexiones</Link>}
      </div>}

      {/* Plan activo del comercio autenticado */}
      {data && (
        <div className={s.planBar}>
          <span className={s.planLabel}>
            Plan:{" "}
            <strong>{PLAN_DISPLAY[userPlan]}</strong>
          </span>
          {userPlan === "free" && (
            <Link href="/dashboard/cuenta" className={s.planUpgradeLink}>
              Ver planes →
            </Link>
          )}
          {(userPlan === "pro" || userPlan === "free") && (
            <Link href="/dashboard/cuenta" className={s.planUpgradeLink}>
              {userPlan === "free" ? "Conocer Emprendedor" : "Conocer Ecommerce o Agencia"}
            </Link>
          )}
        </div>
      )}

      {isLoading && (
        <p className={s.loadingMsg}>Consultando estado de tu cuenta…</p>
      )}

      <div className={s.grid}>
        {visibleAccounts.map((a) => {
          const shop = a.provider === "jumpseller";
          const pub = a.provider === "publora";
          const omn = a.provider === "omnisend";
          const required = PROVIDER_PLAN_REQUIRED[a.provider];
          const trialEligible = shop && userPlan === "pro";
          const allowed = trialEligible || planAllows(userPlan, required);
          // Bloquear por plan solo cuando hay sesión real (not null/undefined)
          const planGated = !isLoggedOut && !isLoading && !allowed;

          return (
            <article key={a.provider} id={"conexion-" + a.provider} className={s.card}>
              <div className={s.providerHead}>
                {shop ? (
                  <Image src="/integrations/jumpseller.svg" alt="Jumpseller" width={142} height={34} className={s.wordmark} />
                ) : pub ? (
                  <span className={s.publoraWordmark}>Publora</span>
                ) : omn ? (
                  <Image src="/integrations/omnisend.svg" alt="Omnisend" width={124} height={34} className={s.wordmark} />
                ) : (
                  <div className={`${s.providerLogo} ${s.instagramLogo}`} aria-hidden="true">
                    <Image src="/integrations/instagram.svg" alt="" width={21} height={21} />
                  </div>
                )}
                <h2 className={(shop || pub || omn) ? s.srOnly : undefined}>
                  {shop ? "Jumpseller" : pub ? "Publora" : omn ? "Omnisend" : "Instagram"}
                </h2>
                {required && (
                  <span
                    className={allowed ? s.badgeAllowed : s.badgeLocked}
                    title={trialEligible ? "Puedes iniciar la conexión y solicitar la prueba elegible" : allowed
                      ? `Incluido en tu plan ${PLAN_DISPLAY[userPlan]}`
                      : `Incluido en el plan ${PLAN_DISPLAY[required]}`}
                  >
                    {trialEligible ? "Conexión habilitada" : PLAN_DISPLAY[required]}
                  </span>
                )}
              </div>

              <p className={s.description}>
                {shop
                  ? "Importa productos, precios y variantes. Los descuentos se gestionan en Ecocupon."
                  : pub
                    ? "Conexión avanzada para publicación automatizada; pendiente de certificación comercial."
                    : omn
                      ? "Envía eventos de activación y canje a tu cuenta Omnisend respetando el consentimiento."
                      : "Consulta la conexión de tu cuenta profesional. Para preparar publicidad, descarga y comparte la pieza de forma manual desde el panel."}
              </p>

              {/* Tarjeta conectada */}
              {a.label ? (
                <div className={s.connection}>
                  <strong className={s.connected}>
                    {a.label} ·{" "}
                    {a.busy
                      ? "Sincronizando"
                      : a.issue
                        ? "Requiere atención"
                        : omn && !a.synced
                          ? "API key guardada · verificación pendiente"
                          : "Conectada"}
                  </strong>
                  <p className={s.syncInfo}>
                    {shop
                      ? data?.count + " productos y variantes"
                      : pub || omn
                        ? "Publicaciones y eventos de contenido"
                        : data?.posts.filter((p) => p.status === "published").length + " publicaciones"}{" "}
                    ·{" "}
                    {a.synced
                      ? (pub || omn ? "Verificada " : "Última sincronización ") +
                        new Date(a.synced).toLocaleString("es-CL")
                      : pub || omn
                        ? "Las credenciales se usan solo desde el servidor"
                        : "Primera sincronización pendiente"}
                  </p>
                  {a.issue && <p role="alert">{a.issue}</p>}
                  <div className={`${s.row} ${s.cardActions}`}>
                    <button disabled={busy || a.busy} onClick={() => run(a.provider + "/sync")}>
                      {pub || omn ? "Verificar" : "Sincronizar"}
                    </button>
                    <button disabled={busy || a.busy} onClick={() => run(a.provider + "/disconnect")}>
                      Desconectar
                    </button>
                  </div>
                </div>

              ) : isLoading ? (
                <span className={s.loadingCard}>Consultando…</span>

              ) : isLoggedOut ? (
                <Link href="/auth/login">Iniciar sesión para gestionar →</Link>

              /* Bloqueado por plan */
              ) : planGated ? (
                <div className={s.planGate}>
                  <p className={s.planGateMsg}>
                    {shop
                      ? "Conectar Jumpseller requiere Emprendedor o superior. El catálogo completo requiere Ecommerce o Agencia."
                      : pub
                        ? "Publora está pendiente de certificación."
                        : "Conectar Instagram requiere Emprendedor o superior."}
                  </p>
                  <Link href="/precios" className={s.planGateLink}>
                    Ver planes y precios →
                  </Link>
                </div>

              ) : a.enabled && !omn && !pub ? (
                <button
                  disabled={busy}
                  className={s.primaryAction}
                  onClick={() => run(a.provider + "/start")}
                >
                  {shop ? "Conectar tienda" : "Conectar Instagram"}
                </button>

              ) : pub && a.enabled ? (
                /* Publora: verificación de conexión; publicación P1 */
                <div className={s.search}>
                  <label htmlFor="publora-key">API key de Publora</label>
                  <input
                    id="publora-key"
                    type="password"
                    autoComplete="new-password"
                    value={publoraKey}
                    onChange={(event) => setPubloraKey(event.target.value)}
                    placeholder="Pega la API key desde publora.com → API"
                  />
                  <small>Se cifra en el servidor. Conecta los canales y genera tu clave en Publora. La publicación desde Ecocupon aún no está habilitada.</small>
                  <button
                    disabled={busy || publoraKey.trim().length < 16}
                    onClick={() => run("publora/connect", undefined, publoraKey.trim())}
                  >
                    Guardar conexión
                  </button>
                </div>

              ) : a.enabled && omn ? null

              : (
                <>
                  <strong className={s.pending}>Pendiente de configuración</strong>
                  {!omn && !shop && !pub && (
                    <p>
                      El inicio de sesión oficial de Meta se habilitará cuando termine la configuración de la aplicación Ecocupon.
                    </p>
                  )}
                </>
              )}

              {/* Formulario Omnisend */}
              {omn && data && !a.label && a.enabled && (
                <div className={s.search}>
                  <label htmlFor="omnisend-key">API key de Omnisend</label>
                  <input
                    id="omnisend-key"
                    type="password"
                    autoComplete="new-password"
                    value={omnisendKey}
                    onChange={(event) => setOmnisendKey(event.target.value)}
                    placeholder="Pega la API key generada para Ecocupon"
                  />
                  <small>Se cifra y almacena en el servidor. Usa permisos de lectura y escritura para contactos y eventos.</small>
                  <button
                    disabled={busy || omnisendKey.trim().length < 16}
                    onClick={() => run("omnisend/connect", undefined, omnisendKey.trim())}
                  >
                    Guardar conexión
                  </button>
                </div>
              )}

              {a.provider === "instagram" && !a.label && <p>¿No tienes Instagram? <a href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">Crea tu cuenta ↗</a><br /><small>También puedes <Link href="/dashboard/crear">crear tu promoción sin Instagram</Link>.</small></p>}

              {/* Enlace para crear tienda en Jumpseller si no tiene */}
              {shop && !a.label && (
                <p>
                  ¿Aún no tienes tienda?{" "}
                  <a
                    href="https://jumpseller.com?ref=eded027841"
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                  >
                    Crear tienda en Jumpseller ↗
                  </a>
                  <br />
                  <small>Ecocupon puede recibir una comisión por este enlace.</small>
                </p>
              )}
            </article>
          );
        })}
      </div>

      <div role="status">{busy ? "Procesando…" : notice}</div>

      {data && (
        <>
          <h2>Promociones</h2>
          <p>Los descuentos y sus condiciones se administran en Ecocupon. No se aplican automáticamente en el checkout de Jumpseller.</p>
          <div className={s.row}>
            <select
              aria-label="Cupón"
              value={coupon}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Selecciona un cupón</option>
              {data.coupons.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.title} · {c.coupon_code}
                </option>
              ))}
            </select>
            <Link href="/dashboard/crear">Crear cupón</Link>
          </div>
          {coupon && (
            <>
              {offer && <p>Producto asociado · {offer.connect_products.title}</p>}
              <div className={s.row}>
                {publicCoupon ? <Link href={"/cupon/" + coupon}>Ver promoción</Link> : <span>Promoción privada o vencida · no publicar</span>}
                {post ? (
                  <span>
                    {post.status === "published"
                      ? "Publicado el " +
                        new Date(post.created_at).toLocaleDateString("es-CL") +
                        " · Alcance " +
                        (post.reach ?? "pendiente")
                      : post.status === "review"
                        ? "Confirma el resultado en Instagram"
                        : "Preparando imagen"}
                  </span>
                ) : publicCoupon ? <Link href="/dashboard/mis-cupones">Preparar publicidad y compartir manualmente</Link> : null}
              </div>
              {publicCoupon && <div className={s.row}>
                <select
                  aria-label="Canal de difusión"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as Channel)}
                >
                  {Object.entries(channels).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <button
                  onClick={() =>
                    navigator.clipboard.writeText(url).then(
                      () => setNotice("Enlace copiado."),
                      () => setNotice(url),
                    )
                  }
                >
                  Copiar enlace
                </button>
                <a download="ecocupon.png" href={"/api/qr?data=" + encodeURIComponent(url)}>
                  Descargar QR
                </a>
              </div>}
              <h3>Resultados por enlace</h3>
              <table>
                <thead>
                  <tr>
                    <th>Origen</th>
                    <th>Visitas</th>
                    <th>Obtenidos</th>
                    <th>Canjes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.metrics.filter((m) => m.coupon_id === coupon).map((m) => (
                    <tr key={m.channel}>
                      <td>{channels[m.channel]}</td>
                      <td>{m.visits}</td>
                      <td>{m.claims}</td>
                      <td>{m.redeemed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.metrics.some((m) => m.coupon_id === coupon) && (
                <p>Aún no hay visitas registradas desde Integraciones.</p>
              )}
            </>
          )}
          {planAllows(userPlan, "business") && (data.count > 0 || productSearch.trim().length > 0) && (
            <>
              <h2>Catálogo de la tienda</h2>
              <p>Selecciona un producto para crear un cupón con el título, precio, descripción y referencia de imagen, o asócialo a un cupón existente. Revisa los datos antes de generar tu publicidad.</p>
              <label className={s.search}>
                <span>Buscar producto o SKU</span>
                <input
                  type="search"
                  value={productSearch}
                  onChange={(event) => { setProductSearch(event.target.value); setPage(0); }}
                  placeholder="Ej.: filtro de aceite o SKU"
                />
              </label>
              {products.length === 0 && <p>No hay productos que coincidan con esa búsqueda.</p>}
              {products.map((p) => (
                <div className={s.item} key={p.id}>
                  <div>
                    {p.image_url && /^https:\/\//i.test(p.image_url) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt={p.title} width={84} height={84} loading="lazy" referrerPolicy="no-referrer" style={{ objectFit: "contain", borderRadius: 8, marginBottom: 6 }} />
                    )}
                    <strong>{p.title}</strong>
                    <br />
                    {p.sku || p.variant || "Producto"} · Precio{" "}
                    {p.discount_price ?? p.price ?? "—"} · Stock{" "}
                    {p.stock ?? "—"}
                  </div>
                  <div className={s.row}>
                    <Link
                      href={"/dashboard/crear?" + new URLSearchParams({
                        producto: p.id,
                        titulo: p.title,
                        ...(p.sku ? { sku: p.sku } : {}),
                      })}
                    >
                      Crear cupón
                    </Link>
                    {coupon && (
                      <button disabled={busy} onClick={() => run("jumpseller/link", p.id)}>
                        Asociar al cupón elegido
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {page > 0 && <button onClick={() => setPage(page - 1)}>Anterior</button>}{" "}
              {(page + 1) * 50 < data.count && <button onClick={() => setPage(page + 1)}>Siguiente</button>}
            </>
          )}
        </>
      )}
    </section>
  );
}
