import '../../modules/pedidos/compras-listas.css';
import './CargaModulo.css';

export type TipoCarga = 'tabla' | 'tablero' | 'tarjetas' | 'formulario' | 'telefono' | 'panel';

function Barras() {
  return <>
    <span className="compras-skel carga-modulo-linea corta" />
    <span className="compras-skel carga-modulo-linea larga" />
    <span className="compras-skel carga-modulo-linea media" />
  </>;
}

export function CargaEnLinea({ etiqueta = 'Cargando…' }: { etiqueta?: string }) {
  return <span className="compras-skel carga-modulo-enlinea" role="status" aria-label={etiqueta} />;
}

export function CargaFilas({
  columnas, etiqueta = 'Cargando datos', filas = 3,
}: { columnas: number; etiqueta?: string; filas?: number }) {
  const cantidad = Math.max(1, Number.isFinite(columnas) ? Math.trunc(columnas) : 1);
  return <>
    <tr className="carga-filas-estado"><td colSpan={cantidad}><span role="status">{etiqueta}</span></td></tr>
    {Array.from({ length: filas }, (_, fila) => (
      <tr key={fila} className="carga-filas-fila" aria-hidden="true">
        {Array.from({ length: cantidad }, (_, columna) => (
          <td key={columna}><span className="compras-skel carga-modulo-linea" /></td>
        ))}
      </tr>
    ))}
  </>;
}

export function CargaModulo({
  tipo = 'tabla', etiqueta = 'Cargando datos', pagina = false,
}: { tipo?: TipoCarga; etiqueta?: string; pagina?: boolean }) {
  let cuerpo;
  if (tipo === 'tablero') {
    cuerpo = <div className="compras-skel-board carga-modulo-tablero">
      {[3, 2, 3, 2].map((filas, i) => (
        <div key={i} className="compras-skel-col">
          <span className="compras-skel carga-modulo-linea media" />
          {Array.from({ length: filas }, (_, f) => (
            <div key={f} className="compras-skel-card"><Barras /></div>
          ))}
        </div>
      ))}
    </div>;
  } else if (tipo === 'tabla') {
    cuerpo = <div className="compras-skel-table">
      {Array.from({ length: 5 }, (_, fila) => (
        <div key={fila} className="compras-skel-row">
          {Array.from({ length: 5 }, (_, columna) => (
            <span key={columna} className="compras-skel carga-modulo-linea" />
          ))}
        </div>
      ))}
    </div>;
  } else if (tipo === 'formulario') {
    cuerpo = <div className="compras-skel-col">
      <div className="carga-modulo-campos">
        {[0, 1, 2, 3].map((campo) => (
          <div key={campo}>
            <span className="compras-skel carga-modulo-linea corta" />
            <span className="compras-skel carga-modulo-campo" />
          </div>
        ))}
      </div>
      <span className="compras-skel carga-modulo-boton" />
    </div>;
  } else {
    cuerpo = <div className={`carga-modulo-tarjetas carga-modulo-${tipo}`}>
      {Array.from({ length: tipo === 'panel' ? 4 : 3 }, (_, i) => (
        <div key={i} className="compras-skel-card"><Barras /></div>
      ))}
    </div>;
  }

  return (
    <div className={pagina ? 'carga-modulo carga-modulo-pagina' : 'carga-modulo'} role="status" aria-label={etiqueta}>
      <div aria-hidden="true">
        {pagina && <div className="carga-modulo-cabecera">
          <span className="compras-skel carga-modulo-titulo" />
          <div className="carga-modulo-controles">
            <span className="compras-skel carga-modulo-campo" />
            <span className="compras-skel carga-modulo-boton" />
          </div>
        </div>}
        {cuerpo}
      </div>
    </div>
  );
}
