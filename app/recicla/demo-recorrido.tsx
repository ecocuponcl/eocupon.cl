"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Pause, Play } from "lucide-react"
import { QrMark } from "./qr-mark"
import { StickerQR } from "./sticker-qr"
import styles from "./demo-recorrido.module.css"

const DURATION = 14000

const VIEWS = ["escanea", "participa", "recibe", "vuelve"] as const
type View = (typeof VIEWS)[number]

const SCENES = [
  { at: 0, view: "escanea" },
  { at: 3600, view: "participa" },
  { at: 7600, view: "recibe" },
  { at: 11000, view: "vuelve" },
] as const satisfies ReadonlyArray<{ at: number; view: View }>

const STEPS = ["Escanea el sticker", "Participa", "Recibe la recompensa"]

/**
 * Recorrido del participante en una demo animada. No es un video: un reloj
 * único avanza el estado y el CSS hace las transiciones, así que respeta
 * `prefers-reduced-motion` y no reproduce nada sin que la persona lo pida.
 */
export function DemoRecorrido() {
  const [view, setView] = useState<View>("escanea")
  const [playing, setPlaying] = useState(false)
  const barRef = useRef<HTMLSpanElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  const apiRef = useRef<{ play: () => void; pause: () => void } | null>(null)

  useEffect(() => {
    let time = 0
    let running = false
    let frame = 0
    let lastStamp = 0

    const paint = (ms: number) => {
      time = Math.min(Math.max(ms, 0), DURATION)
      if (barRef.current) barRef.current.style.width = `${((time / DURATION) * 100).toFixed(2)}%`
      if (timeRef.current) timeRef.current.textContent = `${(time / 1000).toFixed(1).replace(".", ",")} s`

      let next: View = "escanea"
      for (const scene of SCENES) if (time >= scene.at) next = scene.view
      setView((current) => (current === next ? current : next))
    }

    const stop = () => {
      running = false
      setPlaying(false)
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }

    const tick = (stamp: number) => {
      frame = 0
      if (!running) return
      const delta = lastStamp ? stamp - lastStamp : 16.7
      lastStamp = stamp
      const next = time + delta
      if (next >= DURATION) {
        paint(DURATION)
        stop()
        return
      }
      paint(next)
      frame = requestAnimationFrame(tick)
    }

    const start = () => {
      if (time >= DURATION - 1) paint(0)
      running = true
      setPlaying(true)
      lastStamp = 0
      if (!frame) frame = requestAnimationFrame(tick)
    }

    apiRef.current = { play: start, pause: stop }

    paint(0)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      apiRef.current = null
    }
  }, [])

  const active = VIEWS.indexOf(view)
  const done = active === VIEWS.length - 1

  return (
    <div className={styles.demo}>
      <div className={styles.copy}>
        <ol className={styles.steps} aria-label="Recorrido del participante">
          {STEPS.map((step, index) => (
            <li
              key={step}
              className={styles.step}
              data-on={index === (done ? 2 : active) || undefined}
              data-done={(done || index < active) || undefined}
              aria-current={index === active ? "step" : undefined}
            >
              <span className={styles.stepNum}>{String(index + 1).padStart(2, "0")}</span>
              <span className={styles.stepTitle}>{step}</span>
            </li>
          ))}
        </ol>
        <p className={styles.note}>
          Demo animada del recorrido. El vecino entra desde el link del sticker: no hay app que descargar.
        </p>
        <p className={styles.limit}>
          <b>Qué no hace</b>
          El QR identifica el punto y abre la experiencia; no mide peso ni certifica la entrega. En el
          piloto, Recicla-Ya valida el tipo y los kilos.
        </p>
      </div>

      <div className={styles.stage}>
        <div className={styles.bin} aria-hidden="true">
          <StickerQR />
        </div>

        <div className={styles.phone}>
          <span className={styles.speaker} aria-hidden="true" />
          <div className={styles.screen}>
            <div className={styles.appBar} aria-hidden="true">
              <span className={styles.appName}>EcoCupon.cl</span>
              <span className={styles.appTag}>Demo</span>
            </div>

            <div className={styles.view} data-on={view === "escanea" || undefined}>
              <div className={styles.scanBox}>
                <QrMark />
                <span className={styles.scanSweep} aria-hidden="true" />
              </div>
              <p className={styles.h}>Apunta al sticker del punto</p>
              <p className={styles.p}>Se abre en el navegador del teléfono. Sin descargar nada.</p>
            </div>

            <div className={styles.view} data-on={view === "participa" || undefined}>
              <span className={styles.check}>
                <Check size={16} strokeWidth={3} aria-hidden="true" />
              </span>
              <p className={styles.h}>Entrega registrada</p>
              <div className={styles.rows}>
                <div className={styles.row}>
                  <span>Punto</span>
                  <b>Punto de reciclaje</b>
                </div>
                <div className={styles.row}>
                  <span>Validación</span>
                  <b>Operador</b>
                </div>
                <div className={styles.row}>
                  <span>Puntos</span>
                  <b>+10</b>
                </div>
              </div>
              <p className={styles.p}>La actividad queda asociada al punto donde entregaste.</p>
            </div>

            <div className={styles.view} data-on={view === "recibe" || undefined}>
              <p className={styles.h}>Tu recompensa</p>
              <div className={styles.coupon}>
                <span className={styles.couponOff}>10%</span>
                <span className={styles.couponShop}>Comercio local</span>
                <span className={styles.couponCode}>DEMO2026</span>
              </div>
              <p className={styles.p}>El comercio confirma el canje; queda registrado en el programa.</p>
              <span className={styles.cta}>Canjear</span>
            </div>

            <div className={styles.view} data-on={view === "vuelve" || undefined}>
              <p className={styles.h}>Vuelve al mismo punto</p>
              <div className={styles.dots} aria-hidden="true">
                <i /> <i /> <i />
              </div>
              <p className={styles.p}>
                Cada devolución suma puntos y desbloquea la recompensa del período.
              </p>
            </div>

            <div className={styles.tabBar} aria-hidden="true">
              <span className={styles.tabOn}>Punto</span>
              <span>Puntos</span>
              <span>Premios</span>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.play}
          onClick={() => (playing ? apiRef.current?.pause() : apiRef.current?.play())}
          aria-label={playing ? "Pausar la demo" : "Reproducir la demo"}
        >
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          <span>{playing ? "Pausar" : "Reproducir"}</span>
        </button>

        <span ref={timeRef} className={styles.time}>
          0,0 s
        </span>

        <div className={styles.bar} aria-hidden="true">
          <span ref={barRef} className={styles.barFill} />
        </div>
      </div>
    </div>
  )
}