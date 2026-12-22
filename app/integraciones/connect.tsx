"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import s from "./connect.module.css";
import { SITE_URL } from "@/lib/site-url";
import { PLAN_RANK, type PlanType } from "@/lib/plans";

const channels = {
  instagram: "Instagram",
  publora:"Publora",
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
  showOmnisend:boolean;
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
  coupons: { id: string; title: string; coupon_code: string; updated_at:string; is_public:boolean }[];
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

const PLAN_DISPLAY: Record<PlanType, string> = {
  free: "Básica",
  pro: "Instagram",
  business: "Jumpseller",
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
  const [publoraKey,setPubloraKey]=useState("")
  const [creativeUrl, setCreativeUrl] = useState("")
  const [destination,setDestination]=useState("")
  const [social,setSocial]=useState<{channels:{id:string;name:string}[];posts:{coupon_id:string;channel_key:string;delivery:string}[]}>()
  const [omnisendKey, setOmnisendKey] = useState("");
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const u = new URL(location.href);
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
      path.startsWith("publora/") ? "¿Aprobar el cupón seleccionado y programarlo en dos minutos en " + destination + "?" :
        "¿Publicar ahora esta promoción en Instagram? El código y el enlace serán públicos.",
    )) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/connect/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coupon, product, apiKey, channel:destination, creativeUrl:path==="publora/publish" ? creativeUrl.trim() : undefined, approved:path==="publora/publish", version:data?.coupons.find(c=>c.id===coupon)?.updated_at }),
      });
      const result = await r.json();
      if (!r.ok) throw Error(result.error);
      if (result.url) { location.assign(result.url); return; }
      setNotice(
        path.endsWith("/disconnect")
          ? "Conexión eliminada en Ecocupon. Puedes retirar el permiso en el proveedor."
          : "Cambios guardados.",
      );
      if (path === "publora/connect") setPubloraKey("")
      if (path==="publora/channels") setSocial(result)
      else if (path.startsWith("publora/")) {setSocial(undefined);setDestination("");setCreativeUrl("")}
      if (path === "omnisend/connect") setOmnisendKey("");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Intenta nuevamente");
    } finally {
      setBusy(false);
      refresh((v) => v + 1);
    }
  }

  const userPlan: PlanType = data?.plan ?? "free";
  const account = data?.accounts.find((a) => a.provider === "instagram");
  const post = data?.posts.find((x) => x.coupon_id === coupon);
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
    isLoggedOut ? anonymous :
    data.accounts.filter(a =>
      (a.provider==="omnisend" && data.showOmnisend) || VISIBLE_PROVIDERS.includes(a.provider as typeof VISIBLE_PROVIDERS[number])
    );

  return (
    <section className={s.panel} id="comercios">
      <div className={s.top}>
        <b>INTEGRACIONES</b>
        <a href="#asistentes">Asistentes IA y MCP ↓</a>
      </div>
      <h1>Ecocupon</h1>
      <p>
        Convierte productos de tu catálogo en promociones digitales. Jumpseller
        conserva tus productos y stock; Ecocupon administra los cupones, la
        difusión y los canjes.
      </p>
      <ol className={s.flow} aria-label="Flujo de una promoción">
        <li><span>1</span><strong>Conecta</strong><small>Autoriza tu tienda</small></li>
        <li><span>2</span><strong>Elige</strong><small>Importa y selecciona un producto</small></li>
        <li><span>3</span><strong>Promociona</strong><small>Crea el cupón y compártelo</small></li>
      </ol>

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
              {userPlan === "free" ? "Suscribirme al plan Instagram" : "Cambiar a Jumpseller o Agencia"}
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
          const allowed = planAllows(userPlan, required);
          // Bloquear por plan solo cuando hay sesión real (not null/undefined)
          const planGated = !isLoggedOut && !isLoading && !allowed;

          return (
            <article key={a.provider} className={s.card}>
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
                    title={allowed
                      ? `Incluido en tu plan ${PLAN_DISPLAY[userPlan]}`
                      : `Incluido en el plan ${PLAN_DISPLAY[required]}`}
                  >
                    {PLAN_DISPLAY[required]}
                  </span>
                )}
              </div>

              <p className={s.description}>
                {shop
                  ? "Importa productos, precios y variantes. Los descuentos se gestionan en Ecocupon."
                  : pub
                    ? "Publica tus cupones en Instagram y otras redes desde Ecocupon, sin salir del panel."
                    : omn
                      ? "Envía eventos de activación y canje a tu cuenta Omnisend respetando el consentimiento."
                      : "Vincula tu cuenta profesional para publicar cupones y consultar el alcance."}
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
                      ? "Conectar Jumpseller es parte del plan Jumpseller o Agencia."
                      : pub
                        ? "Publicar con Publora requiere el plan Instagram o superior."
                        : "Conectar Instagram requiere el plan Instagram o superior."}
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
                /* Publora: conexión por API key (igual que Omnisend en backend) */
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
                  <small>Se cifra en el servidor. Genera tu clave en publora.com → API y pégala aquí.</small>
                  <button
                    disabled={busy || (!!publoraKey && publoraKey.trim().length < 16)}
                    onClick={() => run("publora/connect", undefined, publoraKey.trim())}
                  >
                    Usar canales autorizados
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
              onChange={(e) => {choose(e.target.value); setCreativeUrl("")}}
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
          {data.accounts.some(a=>a.provider==="publora" && a.label) && (
            <div className={s.row}>
              <button disabled={busy} onClick={()=>run("publora/channels")}>Consultar canales y estados de Publora</button>
              {social && <>
                <select aria-label="Destino Publora" value={destination} onChange={e=>setDestination(e.target.value)}>
                  <option value="">Selecciona la cuenta social</option>
                  {social.channels.map(c=><option key={c.id} value={c.id}>{c.name} · {c.id}</option>)}
                </select>
                <label>Enlace público de Creative (opcional)
                  <input type="url" value={creativeUrl} onChange={e=>setCreativeUrl(e.target.value)}
                    placeholder="Sin enlace se usa la imagen del cupón" />
                </label>
                <button disabled={busy || !destination || !data.coupons.some(c=>c.id===coupon && c.is_public)}
                  onClick={()=>run("publora/publish")}>Aprobar y publicar cupón público</button>
                {social.posts.filter(p=>p.coupon_id===coupon).map((p,index)=><p key={index}>{p.channel_key} · {p.delivery}</p>)}
              </>}
            </div>
          )}
          {coupon && (
            <>
              {offer && <p>Producto asociado · {offer.connect_products.title}</p>}
              <div className={s.row}>
                <Link href={"/cupon/" + coupon}>Ver promoción</Link>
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
                ) : (
                  account?.label && account.enabled && planAllows(userPlan, "pro") ? (
                    <button disabled={busy} onClick={() => run("instagram/publish")}>
                      Publicar imagen en Instagram
                    </button>
                  ) : account?.label && !planAllows(userPlan, "pro") ? (
                    <span className={s.inlineGate}>
                      Publicar en Instagram requiere plan Pro.{" "}
                      <Link href="/precios">Ver planes →</Link>
                    </span>
                  ) : null
                )}
              </div>
              <div className={s.row}>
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
              </div>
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
          {(data.count > 0 || productSearch.trim().length > 0) && (
            <>
              <h2>Catálogo de la tienda</h2>
              <p>Selecciona un producto para crear un cupón con el título, precio y descripción precargados, o asócialo a un cupón existente.</p>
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
