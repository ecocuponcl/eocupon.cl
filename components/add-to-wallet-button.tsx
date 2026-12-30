"use client"

/**
 * AddToWalletButton
 *
 * Muestra el botón oficial de Google Wallet para guardar la tarjeta de premios.
 * Llama a /api/wallet/link para obtener el JWT firmado y abre el enlace.
 *
 * Si las credenciales no están configuradas (503) o el cupón no es una tarjeta
 * de premios (400), el componente no se renderiza (retorna null).
 *
 * Uso:
 *   <AddToWalletButton instanceId="uuid-de-la-instancia" />
 */

import { useEffect, useState } from "react"
import Image from "next/image"

interface AddToWalletButtonProps {
  instanceId: string
  className?: string
}

type State =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; url: string }
  | { status: "error" }

export function AddToWalletButton({ instanceId, className = "" }: AddToWalletButtonProps) {
  const [state, setState] = useState<State>({ status: "loading" })

  useEffect(() => {
    if (!instanceId) return
    let mounted = true

    fetch(`/api/wallet/link?instance_id=${encodeURIComponent(instanceId)}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!mounted) return
        if (res.status === 503 || res.status === 400) {
          // Sin credenciales o cupón no es loyalty → no mostrar el botón
          setState({ status: "unavailable" })
          return
        }
        if (!res.ok) {
          setState({ status: "error" })
          return
        }
        const data = (await res.json()) as { url?: string }
        if (data.url) {
          setState({ status: "ready", url: data.url })
        } else {
          setState({ status: "unavailable" })
        }
      })
      .catch(() => {
        if (mounted) setState({ status: "error" })
      })

    return () => { mounted = false }
  }, [instanceId])

  // No renderizar mientras carga o no está disponible
  if (state.status !== "ready") return null

  return (
    <a
      href={state.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-block ${className}`}
      aria-label="Añadir tarjeta a Google Wallet"
    >
      {/*
        Imagen oficial de Google Wallet. Descargada de:
        https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines
        Almacenada localmente para cumplir con la política de CSP (img-src 'self').
        Si la imagen no existe aún, se muestra el texto como fallback.
      */}
      <Image
        src="/integrations/google-wallet-badge.png"
        alt="Añadir a Google Wallet"
        width={180}
        height={48}
        className="h-12 w-auto"
        onError={(e) => {
          // Fallback: si la imagen no existe, mostrar enlace de texto
          const target = e.currentTarget as HTMLImageElement
          target.style.display = "none"
          const link = target.closest("a")
          if (link && !link.querySelector("span")) {
            const span = document.createElement("span")
            span.textContent = "Añadir a Google Wallet"
            span.className =
              "inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm font-medium text-white"
            link.appendChild(span)
          }
        }}
      />
    </a>
  )
}
