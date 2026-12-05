const N = 21

/** Matriz determinista: el mismo patrón en servidor y cliente, sin hidratar distinto. */
function buildMatrix() {
  let seed = 20261
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }

  const cells: boolean[][] = Array.from({ length: N }, () => Array<boolean>(N).fill(false))

  const finder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4
        cells[oy + y][ox + x] = edge || core
      }
    }
  }

  finder(0, 0)
  finder(N - 7, 0)
  finder(0, N - 7)

  for (let i = 8; i < N - 8; i++) {
    cells[6][i] = i % 2 === 0
    cells[i][6] = i % 2 === 0
  }

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nearFinder = (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8)
      if (nearFinder || x === 6 || y === 6) continue
      cells[y][x] = random() > 0.52
    }
  }

  return cells
}

const CELLS = buildMatrix()

/** Glifo de QR decorativo. No es un código real ni se ofrece para escanear. */
export function QrMark() {
  return (
    <svg className="qr-mark" viewBox={`0 0 ${N} ${N}`} shapeRendering="crispEdges" aria-hidden="true">
      <rect width={N} height={N} className="qr-mark__paper" />
      {CELLS.flatMap((row, y) =>
        row.map((on, x) =>
          on ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" className="qr-mark__cell" /> : null,
        ),
      )}
    </svg>
  )
}