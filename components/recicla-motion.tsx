"use client"

import { gsap, SplitText, useGSAP } from "@/lib/gsap"

const RISE = 18

/**
 * Movimiento de la portada SDR.
 *
 * El scope no se le pasa a useGSAP porque el scope en texto se resuelve
 * durante el render, y ahí no hay DOM (el servidor revienta). En vez de eso se
 * resuelve `main#top` dentro del efecto y todos los selectores pasan por
 * `gsap.utils.selector`, así que ninguno alcanza otras páginas del sitio.
 *
 * Reglas que se respetan a propósito:
 * - `prefers-reduced-motion` desactiva todo el bloque; matchMedia revierte lo
 *   creado si el usuario cambia de preferencia.
 * - Sólo se animan transform y `autoAlpha`; nunca width/height/top/left.
 * - El titular sube por líneas desde detrás de una máscara (`mask: "lines"`).
 *   Eso retrasa el LCP: el texto no se pinta hasta que la línea sale de la
 *   máscara. Si algún día importan los Core Web Vitals, la versión barata es
 *   sacar la máscara y dejar sólo el desplazamiento.
 * - La foto del héroe sólo se desvanece en la entrada: el parallax es el único
 *   tween que escribe su transform, así no se pisan entre ellos.
 * - La demo del recorrido se anima sola (`DemoRecorrido`); acá sólo entra.
 */
export function ReciclaMotion() {
  useGSAP(() => {
    const root = document.getElementById("top")
    if (!root) return

    const q = gsap.utils.selector(root)
    const one = (selector: string) => q(selector)[0]

    const mm = gsap.matchMedia()

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const rise = (targets: string, trigger: string, vars: gsap.TweenVars = {}) => {
        const elements = q(targets)
        if (!elements.length) return
        gsap.from(elements, {
          y: RISE,
          autoAlpha: 0,
          duration: 0.55,
          ease: "power2.out",
          stagger: 0.09,
          ...vars,
          scrollTrigger: { trigger: one(trigger), start: "top 85%", once: true },
        })
      }

      // Titular por líneas. `autoSplit` vuelve a partir el texto al cambiar el
      // ancho: sin eso las máscaras quedan con las medidas anteriores y el
      // titular se recorta al rotar el teléfono.
      //
      // `onSplit` va como función normal a propósito: envolverlo en el
      // `contextSafe` de useGSAP crea un ciclo de contextos (el contexto raíz
      // entra al de matchMedia y viceversa) y `getTweens()` revienta por
      // recursión. El tween y el propio SplitText quedan igual dentro del
      // contexto de matchMedia, así que se revierten con él.
      const title = one(".hero-copy h1")
      if (title) {
        SplitText.create(title, {
          type: "lines",
          mask: "lines",
          autoSplit: true,
          onSplit: (self: SplitText) =>
            gsap.from(self.lines, {
              yPercent: 110,
              duration: 0.55,
              stagger: 0.06,
              ease: "power3.out",
            }),
        })
      }

      // Héroe: entra al cargar, sin ScrollTrigger porque ya está en pantalla.
      gsap
        .timeline({ defaults: { duration: 0.6, ease: "power3.out" } })
        .from(
          q(".hero-copy .eyebrow, .hero-copy .lede, .hero-copy .lede-sub, .hero-copy .hero-ctas, .hero-note"),
          { y: RISE, autoAlpha: 0, stagger: 0.08 },
          0.12,
        )
        .from(q(".hero-media"), { autoAlpha: 0, duration: 0.75 }, 0.2)

      // Parallax de la foto: se queda atrás mientras la portada sale de pantalla.
      gsap.to(q(".hero-media"), {
        yPercent: -10,
        ease: "none",
        scrollTrigger: {
          trigger: one(".hero"),
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      })

      rise("#sticker .head", "#sticker .head", { stagger: 0 })
      rise(".demo > *", ".demo", { stagger: 0.1 })

      rise("#software .soft-copy > *", "#software", { stagger: 0.07 })
      rise(".panel-fig", ".panel-fig", { stagger: 0, y: RISE + 8 })

      rise(".state-intro", ".state-band", { stagger: 0 })
      rise(".state", ".state-row", { stagger: 0.08 })

      rise("#servicio .head", "#servicio .head", { stagger: 0 })
      rise(".svc", ".svc-row", { stagger: 0.08 })
      rise(".svc-cta", ".svc-cta", { stagger: 0 })

      rise(".band__inner > *", ".band", { stagger: 0.08 })

      rise("#comercios .ec-split__fig", "#comercios", { stagger: 0, y: RISE + 8 })
      rise("#comercios .ec-split__copy > *", "#comercios", { stagger: 0.07 })

      rise("#preguntas .head", "#preguntas .head", { stagger: 0 })
      rise(".qa", ".faq3", { stagger: 0.08 })

      rise("#piloto .pilot-copy > *", ".pilot-grid", { stagger: 0.07 })
      rise("#piloto form.card", "#piloto", { stagger: 0, y: RISE + 8 })
    })
  })

  return null
}