const NAV = ["Puntos", "Participantes", "Recompensas", "Canjes", "Reportes"]
const POINTS = ["Punto 01", "Punto 02", "Punto 03", "Punto 04"]

/**
 * Maqueta del panel con la estructura real y sin cifras. Se muestra vacía a
 * propósito: no hay datos del programa que publicar todavía.
 */
export function PanelMockup() {
  return (
    <figure className="panel-fig">
      <div
        className="pane"
        role="img"
        aria-label="Vista del panel de Ecocupon.cl: navegación por puntos, participantes, recompensas, canjes y reportes. La tabla de puntos aparece vacía a propósito."
      >
        <div className="pane__side">
          <span className="pane__brand">
            <i aria-hidden="true" /> Ecocupon.cl
          </span>
          <ul>
            {NAV.map((item, index) => (
              <li key={item} className={index === 0 ? "is-on" : undefined}>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="pane__main">
          <div className="pane__bar">
            <span className="pane__prog">Programa piloto</span>
            <span className="pane__chip">Sin actividad</span>
          </div>

          <div className="pane__head">
            <h3>Puntos de reciclaje</h3>
            <span className="pane__btn">Nuevo punto</span>
          </div>

          <div className="pane__body">
            <table className="pane__table">
              <thead>
                <tr>
                  <th>Punto</th>
                  <th>Comuna</th>
                  <th>Materiales</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {POINTS.map((point) => (
                  <tr key={point}>
                    <td>{point}</td>
                    <td>—</td>
                    <td>—</td>
                    <td>
                      <span className="pane__state">Sin configurar</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <aside className="pane__rail">
              <span className="pane__railTitle">Recompensas</span>
              <span className="pane__slot">Sin recompensas cargadas</span>
              <span className="pane__slot">Sin recompensas cargadas</span>
            </aside>
          </div>
        </div>
      </div>

      <figcaption className="panel-cap">
        Estructura del panel con el programa recién creado. Las secciones son las reales; no publicamos
        cifras de un programa que todavía no tiene actividad.
      </figcaption>
    </figure>
  )
}