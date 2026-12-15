import { QrMark } from "./qr-mark"

/**
 * Ilustración del producto: un contenedor de punto de reciclaje con el sticker
 * QR aplicado. No es una foto de una instalación real; el texto que la acompaña
 * la rotula como representación conceptual.
 */
export function StickerQR() {
  return (
    <div className="sticker-stage">
      <svg
        className="sticker-svg"
        viewBox="0 0 320 380"
        role="img"
        aria-label="Ilustración conceptual de un contenedor de reciclaje con un sticker QR aplicado"
      >
        <ellipse className="bin-shadow" cx="160" cy="352" rx="104" ry="14" />
        <rect className="bin-body" x="66" y="118" width="188" height="220" rx="20" />
        <rect className="bin-lid" x="50" y="94" width="220" height="34" rx="14" />
        <rect className="bin-slot" x="108" y="104" width="104" height="8" rx="4" />
        <path className="bin-rib" d="M96 150v168M224 150v168" />

        <g transform="translate(120 156) rotate(-6 48 48)">
          <rect className="sticker-paper" width="96" height="96" rx="12" />
          <g transform="translate(9 9) scale(2.69)">
            <rect width="29" height="29" fill="#FBF8EC" />
            <g className="sticker-qr">
              <rect x="1" y="1" width="7" height="7" /><rect x="2.4" y="2.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="3.6" y="3.6" width="1.8" height="1.8" />
              <rect x="21" y="1" width="7" height="7" /><rect x="22.4" y="2.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="23.6" y="3.6" width="1.8" height="1.8" />
              <rect x="1" y="21" width="7" height="7" /><rect x="2.4" y="22.4" width="4.2" height="4.2" fill="#FBF8EC" /><rect x="3.6" y="23.6" width="1.8" height="1.8" />
              <rect x="10" y="2" width="2" height="2" /><rect x="14" y="1" width="2" height="2" /><rect x="17" y="3" width="2" height="2" /><rect x="10" y="6" width="2" height="2" /><rect x="13" y="8" width="2" height="2" /><rect x="17" y="6" width="2" height="2" />
              <rect x="2" y="11" width="2" height="2" /><rect x="6" y="10" width="2" height="2" /><rect x="9" y="12" width="2" height="2" /><rect x="13" y="11" width="3" height="3" /><rect x="18" y="12" width="2" height="2" /><rect x="22" y="10" width="2" height="2" /><rect x="26" y="11" width="2" height="2" />
              <rect x="2" y="15" width="2" height="2" /><rect x="5" y="17" width="3" height="2" /><rect x="10" y="16" width="2" height="2" /><rect x="15" y="15" width="2" height="2" /><rect x="19" y="17" width="2" height="2" /><rect x="23" y="16" width="3" height="2" />
              <rect x="11" y="21" width="2" height="2" /><rect x="14" y="23" width="3" height="2" /><rect x="18" y="21" width="2" height="2" /><rect x="22" y="22" width="2" height="2" /><rect x="26" y="20" width="2" height="2" /><rect x="10" y="26" width="2" height="2" /><rect x="14" y="27" width="2" height="2" /><rect x="18" y="25" width="2" height="2" /><rect x="23" y="26" width="2" height="2" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  )
}

/** El sticker suelto: la pieza física que se pega en el punto. */
export function QrSticker() {
  return (
    <div className="qr-stick" aria-hidden="true">
      <div className="qr-stick__face">
        <QrMark />
      </div>
      <span className="qr-stick__word">EcoCupon.cl</span>
    </div>
  )
}