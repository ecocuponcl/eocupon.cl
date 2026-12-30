"use client"

export function ReloadButton() {
  return (
    <button
      onClick={() => window.location.reload()}
      className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
    >
      Reintentar
    </button>
  )
}
