/* ============================================================
   Control de Maquinaria · Modal de Reporte Dinámico de Bitácora
   - Dos reportes moldeables en formato ficha técnica (1 a 1 o todos):
       1) MANTENIMIENTO Y SERVICIO (correlativo SRV-001, SRV-002…)
       2) REPUESTOS E INSUMOS estilo factura (correlativo COD-001, COD-002…)
   - Buscador multi-término por código (SRV/COD) y todas las características
   - Carga / edición / eliminación de data histórica con sincronización
     automática de los correlativos siguientes
   - Ajuste directo del correlativo en cualquier registro (en vivo o histórico)
   - Visor de facturas en vista previa y exportación a PDF
   ============================================================ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useSession } from '@/modules/auth/authStore';
import { Modal } from '@/shared/ui/Modal';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { toast } from '@/shared/ui/Toast';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import { TIPOS_MANTENIMIENTO } from './maquinariaMant.repository';
import {
  FILTRO_REPORTE_DINAMICO_INICIAL,
  ensamblarFichasReporteDinamico,
  fmtFechaCorta,
  fmtMontoMoneda,
  formatearCodigoCorrelativo,
  formatearLineaFacturaRepuesto,
  formatearTotalesPorMoneda,
  parsearNumeroCorrelativo,
  prefijoDeReporte,
  previsualizarCorrelativoNuevo,
  recolectarRegistrosSincronizados,
  sumarTotalesPorMoneda,
  type ContextoEnsamblajeBitacora,
  type FacturaAdjunto,
  type FiltroReporteDinamicoBitacora,
  type HistoricoBitacoraCrudo,
  type RegistroMantenimientoServicio,
  type RegistroRepuestosInsumos,
  type TipoReporteBitacora,
} from './reporteDinamicoBitacora';
import {
  actualizarCorrelativoRegistro,
  cargarContextoReporteDinamicoBitacora,
  eliminarHistoricoBitacora,
  guardarHistoricoBitacora,
  obtenerUrlFacturaBitacora,
  subirFacturaHistoricoBitacora,
} from './reporteDinamicoBitacora.repository';
import { generarReporteDinamicoBitacoraPdf } from './reporteDinamicoBitacoraPdf';
import {
  adjuntarDocumentosATexto,
  adjuntarManoObraATexto,
  extraerDocumentosDeTexto,
  extraerManoObraDeTexto,
  type DocumentoHistorico,
} from './bitacoraRepuestos';

function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function diasAtrasVE(dias: number): string {
  const d = new Date(`${hoyVE()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

function primerDiaMesVE(): string {
  return `${hoyVE().slice(0, 7)}-01`;
}

function esPdfNombre(nombre: string): boolean {
  return /\.pdf$/i.test(nombre.trim());
}

function fmtMontoDual(monto: number | null | undefined, moneda: string, montoBs?: number | null): string {
  const partes: string[] = [];
  if (monto != null) partes.push(fmtMontoMoneda(monto, moneda));
  if (montoBs != null && (monto == null || moneda !== 'Bs')) {
    partes.push(fmtMontoMoneda(montoBs, 'Bs'));
  }
  return partes.length ? partes.join(' · ') : '—';
}

/** Placa metálica + matrícula visual en la vista previa, replicando el estilo del módulo. */
function PlacaEquipoPreview({ equipo }: { equipo: MaquinariaEquipo }) {
  const eqExt = equipo as MaquinariaEquipo & { motor_serial?: string | null; estado_operativo?: string | null };
  const placaVal = (equipo.placa && equipo.placa.trim() && !/^(n\/a|s\/n)$/i.test(equipo.placa.trim()))
    ? equipo.placa.trim().toUpperCase()
    : (equipo.serial?.trim().toUpperCase() || 'SIN PLACA');
  const etiqueta = (equipo.placa && equipo.placa.trim() && !/^(n\/a|s\/n)$/i.test(equipo.placa.trim()))
    ? 'PLACA'
    : (equipo.serial?.trim() ? 'SERIAL / PIN' : 'PLACA');

  const serialesLinea = [
    equipo.serial ? `NIV: ${equipo.serial}` : '',
    eqExt.motor_serial ? `Motor: ${eqExt.motor_serial}` : '',
    equipo.combustible ? `Comb.: ${equipo.combustible}` : '',
    equipo.encargado_responsable ? `Resp.: ${equipo.encargado_responsable}` : '',
  ].filter(Boolean).join(' · ');

  return (
    <div
      className="flo-plate"
      style={{
        margin: 0,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '1rem',
        flexWrap: 'wrap',
        padding: '.75rem 1.05rem',
      }}
    >
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div className="fila">
          <span className="marca">{equipo.marca || 'Sin marca'}</span>
          <span className="prop">{equipo.propietario || ''}</span>
        </div>
        <div
          style={{
            fontFamily: 'var(--flo-display, inherit)',
            fontWeight: 800,
            fontSize: '1.25rem',
            lineHeight: 1.05,
            textTransform: 'uppercase',
            marginTop: '.12rem',
          }}
        >
          {equipo.equipo}
        </div>
        <div className="modelo" style={{ fontSize: '.86rem', marginTop: '.1rem' }}>
          {[equipo.modelo, equipo.anio, equipo.tipo, equipo.ubicacion].filter(Boolean).join(' · ') || '—'}
        </div>
        {serialesLinea && (
          <div className="mono" style={{ fontSize: '.72rem', opacity: 0.78, marginTop: '.15rem' }}>
            {serialesLinea}
          </div>
        )}
      </div>

      {/* Matrícula visual tipo placa vehicular */}
      <div
        style={{
          minWidth: 142,
          borderRadius: 8,
          border: '2.5px solid #1e3a5f',
          background: '#ffffff',
          boxShadow: '0 2px 6px rgba(15,23,42,.22), inset 0 0 0 1px rgba(30,58,95,.18)',
          overflow: 'hidden',
          textAlign: 'center',
          flexShrink: 0,
        }}
      >
        <div
          style={{
            background: '#1e3a5f',
            color: '#fff',
            fontSize: '.62rem',
            fontWeight: 800,
            letterSpacing: '.14em',
            padding: '2px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#cbd5e1', display: 'inline-block' }} />
          <span>{etiqueta}</span>
          <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#cbd5e1', display: 'inline-block' }} />
        </div>
        <div
          className="mono"
          style={{
            color: '#0f172a',
            fontWeight: 800,
            fontSize: '1.15rem',
            letterSpacing: '.09em',
            padding: '5px 12px 6px',
            lineHeight: 1.1,
          }}
        >
          {placaVal}
        </div>
      </div>
    </div>
  );
}

/** Visor interno para abrir la factura o comprobante en vista previa. */
function VisorFacturaModal({ adj, onClose }: { adj: FacturaAdjunto; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    obtenerUrlFacturaBitacora(adj)
      .then((u) => { if (vivo) setUrl(u); })
      .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar la factura.'); });
    return () => { vivo = false; };
  }, [adj]);

  const esPdf = esPdfNombre(adj.nombre) || esPdfNombre(adj.path);

  return (
    <Modal
      title={`${adj.tipo === 'factura' ? '📄 Factura' : '🧾 Comprobante'} · ${adj.nombre}`}
      size="xl"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', width: '100%' }}>
          {url && (
            <a className="btn btn-ghost" href={url} target="_blank" rel="noopener noreferrer">
              ↗ Abrir en pestaña nueva
            </a>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>Cerrar</button>
        </div>
      }
    >
      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
      {!error && !url && <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>Cargando vista previa…</p>}
      {url && (
        esPdf ? (
          <iframe
            src={url}
            title={adj.nombre}
            style={{ width: '100%', height: '68vh', border: '1px solid var(--border)', borderRadius: 8, background: '#fff' }}
          />
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center', background: 'var(--bg-1)', borderRadius: 8, padding: '.75rem', maxHeight: '70vh', overflow: 'auto' }}>
            <img
              src={url}
              alt={adj.nombre}
              style={{ maxWidth: '100%', maxHeight: '66vh', objectFit: 'contain', borderRadius: 6 }}
            />
          </div>
        )
      )}
    </Modal>
  );
}

/* ───────────── Modal rápido para modificar un correlativo y sincronizar los siguientes ───────────── */

interface EditarCorrelativoState {
  registroKey: string;
  historicoId: string | null;
  tipoReporte: TipoReporteBitacora;
  codigoActual: string;
  correlativoActual: number;
  correlativoFijo: boolean;
  resumen: string;
}

function EditarCorrelativoModal({
  target,
  updatedBy,
  onClose,
  onSaved,
}: {
  target: EditarCorrelativoState;
  updatedBy: string;
  onClose: () => void;
  onSaved: (ctxNuevo: ContextoEnsamblajeBitacora, msg: string) => void;
}) {
  const prefijo = prefijoDeReporte(target.tipoReporte);
  const [valor, setValor] = useState(String(target.correlativoActual));
  const [guardando, setGuardando] = useState(false);

  const numParsed = parsearNumeroCorrelativo(valor);
  const previewCodigo = numParsed != null ? formatearCodigoCorrelativo(prefijo, numParsed) : null;

  async function guardar(numero: number | null) {
    setGuardando(true);
    try {
      const nuevoCtx = await actualizarCorrelativoRegistro({
        registroKey: target.registroKey,
        historicoId: target.historicoId,
        tipoReporte: target.tipoReporte,
        correlativoNum: numero,
        updatedBy,
      });
      const msg = numero != null
        ? `Correlativo actualizado a ${formatearCodigoCorrelativo(prefijo, numero)} y registros siguientes sincronizados.`
        : 'Correlativo restablecido a orden cronológico automático y registros siguientes sincronizados.';
      onSaved(nuevoCtx, msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo actualizar el correlativo', 'error');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      title={`🔢 Modificar correlativo · ${target.codigoActual}`}
      size="md"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', width: '100%', flexWrap: 'wrap' }}>
          {target.correlativoFijo ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={guardando}
              onClick={() => void guardar(null)}
            >
              ↺ Automático
            </button>
          ) : <span />}
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={guardando || numParsed == null}
              onClick={() => numParsed != null && void guardar(numParsed)}
            >
              {guardando ? 'Sincronizando…' : 'Guardar y sincronizar'}
            </button>
          </div>
        </div>
      }
    >
      <p style={{ fontSize: '.83rem', marginTop: 0 }}>
        <strong>{target.resumen}</strong>
      </p>
      <div className="form-row">
        <label>Nuevo número correlativo ({prefijo}-XXX)</label>
        <input
          className="input mono"
          type="number"
          min={1}
          step={1}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="Ej. 1, 5, 10"
        />
      </div>
      {previewCodigo && (
        <div
          style={{
            marginTop: '.5rem',
            padding: '.55rem .7rem',
            borderRadius: 8,
            background: 'var(--bg-1)',
            border: '1px solid var(--border)',
            fontSize: '.8rem',
          }}
        >
          Nuevo código: <strong className="mono">{previewCodigo}</strong>. Todos los registros siguientes en la secuencia se sincronizarán automáticamente a partir de{' '}
          <strong className="mono">{formatearCodigoCorrelativo(prefijo, numParsed! + 1)}</strong>.
        </div>
      )}
    </Modal>
  );
}

/* ───────────── Modal de carga / edición de data histórica ───────────── */

interface ItemFormRow {
  descripcion: string;
  categoria: string;
  marca: string;
  numeroFactura: string;
  cantidad: string;
  unidad: string;
  precioUnitario: string;
  precioUnitarioBs: string;
}

const ITEM_VACIO: ItemFormRow = {
  descripcion: '',
  categoria: '',
  marca: '',
  numeroFactura: '',
  cantidad: '1',
  unidad: 'UND',
  precioUnitario: '',
  precioUnitarioBs: '',
};

function CargarHistoricoBitacoraModal({
  tipoInicial,
  equipoIdInicial,
  equipos,
  existentesMant,
  existentesRep,
  anclasMant,
  anclasRep,
  editando,
  actor,
  actorName,
  onClose,
  onSaved,
}: {
  tipoInicial: TipoReporteBitacora;
  equipoIdInicial: string;
  equipos: MaquinariaEquipo[];
  existentesMant: RegistroMantenimientoServicio[];
  existentesRep: RegistroRepuestosInsumos[];
  anclasMant: Map<string, number>;
  anclasRep: Map<string, number>;
  editando: HistoricoBitacoraCrudo | null;
  actor: string;
  actorName: string | null;
  onClose: () => void;
  onSaved: (ctxNuevo: ContextoEnsamblajeBitacora, msg: string) => void;
}) {
  const [tipoReporte, setTipoReporte] = useState<TipoReporteBitacora>(editando?.tipo_reporte ?? tipoInicial);
  const [equipoId, setEquipoId] = useState<string>(editando?.equipo_id ?? equipoIdInicial ?? equipos[0]?.id ?? '');
  const [fecha, setFecha] = useState<string>(editando?.fecha?.slice(0, 10) ?? hoyVE());
  const [usarCorrManual, setUsarCorrManual] = useState<boolean>(Boolean(editando?.correlativo_fijo && editando?.correlativo_num));
  const [corrManual, setCorrManual] = useState<string>(editando?.correlativo_num ? String(editando.correlativo_num) : '');

  // Campos de Mantenimiento y Servicio (SRV)
  const [tipoMantenimiento, setTipoMantenimiento] = useState<string>(editando?.tipo_mantenimiento ?? '');
  const [servicioRealizado, setServicioRealizado] = useState<string>(editando?.servicio_realizado ?? '');
  const [tallerOMecanico, setTallerOMecanico] = useState<string>(editando?.taller_o_mecanico ?? '');
  const [costo, setCosto] = useState<string>(editando?.costo != null ? String(editando.costo) : '');
  const [costoBs, setCostoBs] = useState<string>(editando?.costo_bs != null ? String(editando.costo_bs) : '');
  const [kilometraje, setKilometraje] = useState<string>(editando?.kilometraje != null ? String(editando.kilometraje) : '');
  const [horometro, setHorometro] = useState<string>(editando?.horometro != null ? String(editando.horometro) : '');
  const [fechaProximo, setFechaProximo] = useState<string>(editando?.fecha_proximo_mantenimiento?.slice(0, 10) ?? '');

  // Campos de Repuestos e Insumos (COD)
  const [proveedor, setProveedor] = useState<string>(editando?.proveedor ?? '');
  const [items, setItems] = useState<ItemFormRow[]>(() => {
    const crudos = Array.isArray(editando?.items) ? editando.items : [];
    if (!crudos.length) return [{ ...ITEM_VACIO }];
    return crudos.map((it) => ({
      descripcion: it.descripcion ?? '',
      categoria: it.categoria ?? '',
      marca: it.marca ?? '',
      numeroFactura: it.numeroFactura ?? '',
      cantidad: it.cantidad != null ? String(it.cantidad) : '1',
      unidad: it.unidad || 'UND',
      precioUnitario: it.precioUnitario != null ? String(it.precioUnitario) : '',
      precioUnitarioBs: it.precioUnitarioBs != null ? String(it.precioUnitarioBs) : '',
    }));
  });

  // Campos comunes
  const [moneda, setMoneda] = useState<string>(editando?.moneda ?? 'USD');
  const [solicitadoPor, setSolicitadoPor] = useState<string>(editando?.solicitado_por ?? '');
  const [analistaSolicitud, setAnalistaSolicitud] = useState<string>(editando?.analista_solicitud ?? '');
  const [datosPago, setDatosPago] = useState<string>(editando?.datos_pago ?? '');
  const docsInicial = useMemo(() => extraerDocumentosDeTexto(editando?.notas ?? null), [editando?.notas]);
  const moInicial = useMemo(() => extraerManoObraDeTexto(docsInicial.textoLimpio, null, null), [docsInicial.textoLimpio]);
  const [numeroComprobante, setNumeroComprobante] = useState<string>(editando?.numero_comprobante ?? '');
  const [numeroFactura, setNumeroFactura] = useState<string>(editando?.numero_factura ?? '');
  const [manoObraCosto, setManoObraCosto] = useState<string>(moInicial.manoObra?.costo != null ? String(moInicial.manoObra.costo) : '');
  const [manoObraDesc, setManoObraDesc] = useState<string>(moInicial.manoObra?.descripcion ?? '');
  const [notas, setNotas] = useState<string>(moInicial.textoLimpio ?? '');
  const [archivosDocs, setArchivosDocs] = useState<Record<'factura' | 'comprobante' | 'solicitud', File | null>>({
    factura: null,
    comprobante: null,
    solicitud: null,
  });
  const [docsExistentes, setDocsExistentes] = useState<DocumentoHistorico[]>(() => {
    const lista: DocumentoHistorico[] = [...docsInicial.documentos];
    if (editando?.factura_path && !lista.some((d) => d.path === editando.factura_path)) {
      lista.unshift({
        tipo: 'factura',
        bucket: editando.factura_bucket || 'maquinaria-bitacora-facturas',
        path: editando.factura_path,
        nombre: editando.factura_nombre || 'Factura adjunta',
      });
    }
    return lista;
  });
  const [guardando, setGuardando] = useState(false);

  const esMant = tipoReporte === 'mantenimiento_servicio';
  const prefijo = prefijoDeReporte(tipoReporte);

  const opcionesEquipos = useMemo(
    () =>
      [...equipos]
        .sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'))
        .map((e) => ({
          value: e.id,
          label: `${e.equipo}${e.placa ? ` · ${e.placa}` : ''}${e.marca ? ` (${e.marca})` : ''}`,
        })),
    [equipos],
  );

  const previewCorr = useMemo(() => {
    const base = esMant ? existentesMant : existentesRep;
    const filtrados = editando ? base.filter((x) => x.historicoId !== editando.id) : base;
    const anclas = esMant ? anclasMant : anclasRep;
    const manualNum = usarCorrManual ? parsearNumeroCorrelativo(corrManual) : null;
    return previsualizarCorrelativoNuevo(filtrados, prefijo, fecha, anclas, manualNum);
  }, [esMant, existentesMant, existentesRep, editando, anclasMant, anclasRep, usarCorrManual, corrManual, prefijo, fecha]);

  const totalItemsCalculado = useMemo(() => {
    let acc = 0;
    for (const it of items) {
      const c = Number(it.cantidad);
      const p = Number(it.precioUnitario);
      if (Number.isFinite(c) && c > 0 && Number.isFinite(p) && p > 0) acc += c * p;
    }
    return Math.round(acc * 100) / 100;
  }, [items]);

  const totalItemsBsCalculado = useMemo(() => {
    let acc = 0;
    for (const it of items) {
      const c = Number(it.cantidad);
      const p = Number(it.precioUnitarioBs);
      if (Number.isFinite(c) && c > 0 && Number.isFinite(p) && p > 0) acc += c * p;
    }
    return Math.round(acc * 100) / 100;
  }, [items]);

  const actualizarItem = (idx: number, campo: keyof ItemFormRow, val: string) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: val } : row)));
  };

  async function guardar() {
    if (!equipoId) {
      toast('Selecciona un equipo o vehículo.', 'error');
      return;
    }
    if (!fecha) {
      toast('Indica la fecha del registro histórico.', 'error');
      return;
    }
    const itemsLimpios = items
      .map((it) => {
        const desc = it.descripcion.trim();
        if (!desc) return null;
        const cant = Number(it.cantidad) > 0 ? Number(it.cantidad) : 1;
        const pUnit = it.precioUnitario.trim() !== '' && Number.isFinite(Number(it.precioUnitario))
          ? Math.round(Number(it.precioUnitario) * 100) / 100
          : null;
        const sub = pUnit != null ? Math.round(cant * pUnit * 100) / 100 : null;
        const pUnitBs = it.precioUnitarioBs.trim() !== '' && Number.isFinite(Number(it.precioUnitarioBs))
          ? Math.round(Number(it.precioUnitarioBs) * 100) / 100
          : null;
        const subBs = pUnitBs != null ? Math.round(cant * pUnitBs * 100) / 100 : null;
        return {
          descripcion: desc,
          categoria: it.categoria.trim() || null,
          marca: it.marca.trim() || null,
          numeroFactura: it.numeroFactura.trim() || null,
          cantidad: cant,
          unidad: (it.unidad || (esMant ? 'SRV' : 'UND')).trim().toUpperCase(),
          precioUnitario: pUnit,
          subtotal: sub,
          precioUnitarioBs: pUnitBs,
          subtotalBs: subBs,
          moneda,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (esMant && !servicioRealizado.trim() && !itemsLimpios.length) {
      toast('Describe el servicio realizado o agrega al menos una reparación/trabajo.', 'error');
      return;
    }

    if (!esMant && !itemsLimpios.length) {
      toast('Agrega al menos un repuesto o insumo.', 'error');
      return;
    }

    const numManual = usarCorrManual ? parsearNumeroCorrelativo(corrManual) : null;
    if (usarCorrManual && numManual == null) {
      toast('Indica un número correlativo válido mayor a 0.', 'error');
      return;
    }

    setGuardando(true);
    try {
      const docsFinales: DocumentoHistorico[] = [...docsExistentes];
      const tiposSlot: Array<'factura' | 'comprobante' | 'solicitud'> = ['factura', 'comprobante', 'solicitud'];
      for (const tipoDoc of tiposSlot) {
        const file = archivosDocs[tipoDoc];
        if (!file) continue;
        const subida = await subirFacturaHistoricoBitacora(equipoId, file);
        const idxExistente = docsFinales.findIndex((d) => d.tipo === tipoDoc);
        const nuevoDoc: DocumentoHistorico = {
          tipo: tipoDoc,
          bucket: subida.bucket,
          path: subida.path,
          nombre: subida.nombre,
        };
        if (idxExistente >= 0) docsFinales[idxExistente] = nuevoDoc;
        else docsFinales.push(nuevoDoc);
      }

      const docPrincipal = docsFinales.find((d) => d.tipo === 'factura') ?? docsFinales[0] ?? null;
      const facBucket = docPrincipal?.bucket ?? null;
      const facPath = docPrincipal?.path ?? null;
      const facNombre = docPrincipal?.nombre ?? null;

      const costoManualNum = costo.trim() !== '' && Number.isFinite(Number(costo)) ? Math.round(Number(costo) * 100) / 100 : null;
      const costoFinal = esMant
        ? (costoManualNum != null && costoManualNum > 0 ? costoManualNum : (totalItemsCalculado > 0 ? totalItemsCalculado : costoManualNum))
        : (totalItemsCalculado > 0 ? totalItemsCalculado : costoManualNum);

      const costoBsManualNum = costoBs.trim() !== '' && Number.isFinite(Number(costoBs)) ? Math.round(Number(costoBs) * 100) / 100 : null;
      const costoBsFinal = esMant
        ? (costoBsManualNum != null && costoBsManualNum > 0 ? costoBsManualNum : (totalItemsBsCalculado > 0 ? totalItemsBsCalculado : costoBsManualNum))
        : (costoBsManualNum != null ? costoBsManualNum : (totalItemsBsCalculado > 0 ? totalItemsBsCalculado : null));

      const servicioFinal = esMant
        ? (servicioRealizado.trim() || itemsLimpios.map((i) => i.descripcion).join(' · '))
        : null;

      const kmNum = kilometraje.trim() !== '' && Number.isFinite(Number(kilometraje)) ? Number(kilometraje) : null;
      const hrNum = horometro.trim() !== '' && Number.isFinite(Number(horometro)) ? Number(horometro) : null;

      const notasConMo = adjuntarManoObraATexto(notas.trim() || null, {
        costo: manoObraCosto.trim() !== '' && Number.isFinite(Number(manoObraCosto)) ? Number(manoObraCosto) : null,
        moneda,
        descripcion: manoObraDesc.trim() || null,
      });
      const notasFinales = adjuntarDocumentosATexto(notasConMo, docsFinales);

      const nuevoCtx = await guardarHistoricoBitacora({
        id: editando?.id,
        tipo_reporte: tipoReporte,
        equipo_id: equipoId,
        fecha,
        correlativo_num: numManual,
        correlativo_fijo: Boolean(usarCorrManual && numManual != null),
        tipo_mantenimiento: esMant ? (tipoMantenimiento.trim() || 'MANTENIMIENTO HISTÓRICO') : null,
        servicio_realizado: servicioFinal,
        taller_o_mecanico: esMant ? (tallerOMecanico.trim() || null) : null,
        proveedor: !esMant ? (proveedor.trim() || null) : null,
        solicitado_por: solicitadoPor.trim() || null,
        analista_solicitud: analistaSolicitud.trim() || null,
        costo: costoFinal,
        costo_bs: costoBsFinal,
        moneda,
        datos_pago: datosPago.trim() || null,
        numero_comprobante: numeroComprobante.trim() || null,
        numero_factura: numeroFactura.trim() || null,
        kilometraje: esMant ? kmNum : null,
        horometro: esMant ? hrNum : null,
        fecha_proximo_mantenimiento: esMant ? (fechaProximo || null) : null,
        items: itemsLimpios,
        factura_bucket: facBucket,
        factura_path: facPath,
        factura_nombre: facNombre,
        notas: notasFinales,
        created_by: actor,
        actor_name: actorName,
      });

      const msg = editando
        ? `Histórico actualizado (${previewCorr.codigoAsignado}) y correlativos sincronizados.`
        : `Histórico guardado como ${previewCorr.codigoAsignado}${previewCorr.desplazados > 0 ? ` (${previewCorr.desplazados} correlativo(s) siguientes sincronizados)` : ''}.`;
      onSaved(nuevoCtx, msg);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar el registro histórico', 'error');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      title={editando ? `✎ Editar histórico · ${editando.codigo || prefijo}` : '📥 Cargar data histórica (SRV / COD)'}
      size="lg"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.5rem', width: '100%' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={guardando}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? 'Guardando y sincronizando…' : `💾 Guardar ${previewCorr.codigoAsignado}`}
          </button>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: '.7rem' }}>
        {/* Selector de tipo de histórico (solo editable al crear) */}
        {!editando && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.5rem' }}>
            <button
              type="button"
              className={`btn ${esMant ? 'btn-primary' : 'btn-ghost'}`}
              style={{ justifyContent: 'center', fontWeight: 700 }}
              onClick={() => setTipoReporte('mantenimiento_servicio')}
            >
              🔧 Mantenimiento y Servicio (SRV)
            </button>
            <button
              type="button"
              className={`btn ${!esMant ? 'btn-primary' : 'btn-ghost'}`}
              style={{ justifyContent: 'center', fontWeight: 700 }}
              onClick={() => setTipoReporte('repuestos_insumos')}
            >
              🔩 Repuestos e Insumos (COD)
            </button>
          </div>
        )}

        {/* Banda en vivo de correlativo + sincronización */}
        <div
          style={{
            padding: '.6rem .8rem',
            borderRadius: 8,
            background: 'color-mix(in srgb, var(--primary) 10%, var(--bg-1))',
            border: '1px solid color-mix(in srgb, var(--primary) 35%, var(--border))',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '.75rem',
            flexWrap: 'wrap',
            fontSize: '.82rem',
          }}
        >
          <div>
            Código correlativo a asignar:{' '}
            <strong className="mono" style={{ fontSize: '.96rem', color: 'var(--primary)' }}>
              {previewCorr.codigoAsignado}
            </strong>
            {previewCorr.desplazados > 0 && (
              <span className="muted" style={{ marginLeft: '.5rem' }}>
                · Se sincronizarán automáticamente <strong>{previewCorr.desplazados}</strong> registro(s) siguientes.
              </span>
            )}
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer', fontSize: '.78rem' }}>
            <input
              type="checkbox"
              checked={usarCorrManual}
              onChange={(e) => {
                setUsarCorrManual(e.target.checked);
                if (e.target.checked && !corrManual) setCorrManual(String(previewCorr.numeroAsignado));
              }}
            />
            <span>Fijar número correlativo manual</span>
          </label>
        </div>

        {/* Equipo + Fecha + Correlativo opcional */}
        <div style={{ display: 'grid', gridTemplateColumns: usarCorrManual ? '2fr 1fr 1fr' : '2fr 1fr', gap: '.55rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Equipo / Vehículo *</label>
            <SearchSelect
              value={equipoId}
              onChange={setEquipoId}
              options={opcionesEquipos}
              placeholder="Buscar equipo o placa…"
            />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Fecha *</label>
            <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>
          {usarCorrManual && (
            <div className="form-row" style={{ margin: 0 }}>
              <label>Correlativo ({prefijo}-#)</label>
              <input
                className="input mono"
                type="number"
                min={1}
                step={1}
                value={corrManual}
                onChange={(e) => setCorrManual(e.target.value)}
                placeholder="Ej. 1"
              />
            </div>
          )}
        </div>

        {esMant ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.55rem' }}>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Tipo de mantenimiento</label>
                <input
                  className="input"
                  list="tipos-mant-historico"
                  value={tipoMantenimiento}
                  onChange={(e) => setTipoMantenimiento(e.target.value)}
                  placeholder="Ej. PREVENTIVO, CAMBIO DE ACEITE, REPARACIÓN…"
                />
                <datalist id="tipos-mant-historico">
                  {TIPOS_MANTENIMIENTO.map((t) => (
                    <option key={t.value} value={t.label.toUpperCase()} />
                  ))}
                </datalist>
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Taller o mecánico</label>
                <input
                  className="input"
                  value={tallerOMecanico}
                  onChange={(e) => setTallerOMecanico(e.target.value)}
                  placeholder="Nombre del taller o mecánico"
                />
              </div>
            </div>

            <div className="form-row" style={{ margin: 0 }}>
              <label>Servicio realizado (resumen general)</label>
              <textarea
                className="input"
                rows={2}
                value={servicioRealizado}
                onChange={(e) => setServicioRealizado(e.target.value)}
                placeholder="Detalle general del servicio (opcional si agregas reparaciones abajo)…"
              />
            </div>

            {/* Múltiples reparaciones / mantenimientos en una sola orden (como en Repuestos) */}
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '.55rem .65rem', background: 'var(--bg-1)', display: 'grid', gap: '.45rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.4rem' }}>
                <strong style={{ fontSize: '.82rem' }}>Detalle de reparaciones / mantenimientos (varios en una sola orden)</strong>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setItems((prev) => [...prev, { ...ITEM_VACIO, unidad: 'SRV' }])}
                >
                  + Agregar reparación / trabajo
                </button>
              </div>
              {items.map((it, idx) => {
                const sub = Number(it.cantidad) > 0 && it.precioUnitario !== '' && Number.isFinite(Number(it.precioUnitario))
                  ? Number(it.cantidad) * Number(it.precioUnitario)
                  : null;
                const subBs = Number(it.cantidad) > 0 && it.precioUnitarioBs !== '' && Number.isFinite(Number(it.precioUnitarioBs))
                  ? Number(it.cantidad) * Number(it.precioUnitarioBs)
                  : null;
                return (
                  <div key={idx} style={{ display: 'grid', gap: '.28rem', paddingBottom: '.35rem', borderBottom: idx < items.length - 1 ? '1px dashed var(--border)' : undefined }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '2.2fr .65fr .65fr .9fr .9fr auto', gap: '.3rem', alignItems: 'center' }}>
                      <input
                        className="input"
                        value={it.descripcion}
                        onChange={(e) => actualizarItem(idx, 'descripcion', e.target.value)}
                        placeholder="Ej. Reparación de frenos, cambio de compresor…"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.cantidad}
                        onChange={(e) => actualizarItem(idx, 'cantidad', e.target.value)}
                        placeholder="Cant."
                      />
                      <input
                        className="input"
                        value={it.unidad}
                        onChange={(e) => actualizarItem(idx, 'unidad', e.target.value)}
                        placeholder="SRV"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.precioUnitario}
                        onChange={(e) => actualizarItem(idx, 'precioUnitario', e.target.value)}
                        placeholder="Unit. $"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.precioUnitarioBs}
                        onChange={(e) => actualizarItem(idx, 'precioUnitarioBs', e.target.value)}
                        placeholder="Unit. Bs"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={items.length <= 1}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        title="Quitar línea"
                      >
                        ✕
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr .9fr 1fr', gap: '.3rem', alignItems: 'center' }}>
                      <input
                        className="input"
                        value={it.categoria}
                        onChange={(e) => actualizarItem(idx, 'categoria', e.target.value)}
                        placeholder="Tipo / Categoría (ej. FRENOS)"
                        style={{ fontSize: '.78rem' }}
                      />
                      <input
                        className="input"
                        value={it.marca}
                        onChange={(e) => actualizarItem(idx, 'marca', e.target.value)}
                        placeholder="Equipo / Ref. / Taller (opcional)"
                        style={{ fontSize: '.78rem' }}
                      />
                      <input
                        className="input mono"
                        value={it.numeroFactura}
                        onChange={(e) => actualizarItem(idx, 'numeroFactura', e.target.value)}
                        placeholder="N° Factura (opc.)"
                        style={{ fontSize: '.78rem' }}
                      />
                      <div className="mono muted" style={{ fontSize: '.75rem', textAlign: 'right' }}>
                        {sub != null ? `${moneda} ${sub.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
                        {sub != null && subBs != null ? ' · ' : ''}
                        {subBs != null ? `Bs ${subBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
              {(totalItemsCalculado > 0 || totalItemsBsCalculado > 0) && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.75rem', fontSize: '.8rem', fontWeight: 700 }}>
                  {totalItemsCalculado > 0 && (
                    <span>Total reparaciones ({moneda}): <span className="mono" style={{ color: 'var(--primary)' }}>{totalItemsCalculado.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
                  )}
                  {totalItemsBsCalculado > 0 && (
                    <span>Total Bs: <span className="mono">Bs {totalItemsBsCalculado.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></span>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 100px 1fr', gap: '.55rem' }}>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Costo ($ / principal)</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  value={costo}
                  onChange={(e) => setCosto(e.target.value)}
                  placeholder={totalItemsCalculado > 0 ? String(totalItemsCalculado) : '0.00'}
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Costo en Bs (opcional)</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  value={costoBs}
                  onChange={(e) => setCostoBs(e.target.value)}
                  placeholder={totalItemsBsCalculado > 0 ? String(totalItemsBsCalculado) : '0.00'}
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Moneda</label>
                <select className="input" value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bs</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="USDT">USDT</option>
                </select>
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Próximo mant. (opcional)</label>
                <input className="input" type="date" value={fechaProximo} onChange={(e) => setFechaProximo(e.target.value)} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '.55rem' }}>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Km al servicio (opcional)</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.1"
                  value={kilometraje}
                  onChange={(e) => setKilometraje(e.target.value)}
                  placeholder="Ej. 7976.5"
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Horómetro (opcional)</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.1"
                  value={horometro}
                  onChange={(e) => setHorometro(e.target.value)}
                  placeholder="Ej. 1250"
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>N° de Factura</label>
                <input
                  className="input mono"
                  value={numeroFactura}
                  onChange={(e) => setNumeroFactura(e.target.value)}
                  placeholder="Ej. 5751, 3374…"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 1fr 100px 1fr', gap: '.55rem' }}>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Proveedor</label>
                <input
                  className="input"
                  value={proveedor}
                  onChange={(e) => setProveedor(e.target.value)}
                  placeholder="Nombre del proveedor o casa de repuestos"
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>N° de Factura</label>
                <input
                  className="input mono"
                  value={numeroFactura}
                  onChange={(e) => setNumeroFactura(e.target.value)}
                  placeholder="Ej. 5768, 95…"
                />
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Moneda</label>
                <select className="input" value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                  <option value="USD">USD ($)</option>
                  <option value="Bs">Bs</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="USDT">USDT</option>
                </select>
              </div>
              <div className="form-row" style={{ margin: 0 }}>
                <label>Total Bs (opcional)</label>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="0.01"
                  value={costoBs}
                  onChange={(e) => setCostoBs(e.target.value)}
                  placeholder={totalItemsBsCalculado > 0 ? String(totalItemsBsCalculado) : '0.00'}
                />
              </div>
            </div>

            {/* Tabla dinámica de ítems estilo factura (soporta categoría, marca, N° fact., $ y Bs) */}
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '.55rem .65rem', background: 'var(--bg-1)', display: 'grid', gap: '.45rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '.82rem' }}>Descripción de los repuestos e insumos *</strong>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setItems((prev) => [...prev, { ...ITEM_VACIO }])}
                >
                  + Agregar ítem
                </button>
              </div>
              {items.map((it, idx) => {
                const sub = Number(it.cantidad) > 0 && it.precioUnitario !== '' && Number.isFinite(Number(it.precioUnitario))
                  ? Number(it.cantidad) * Number(it.precioUnitario)
                  : null;
                const subBs = Number(it.cantidad) > 0 && it.precioUnitarioBs !== '' && Number.isFinite(Number(it.precioUnitarioBs))
                  ? Number(it.cantidad) * Number(it.precioUnitarioBs)
                  : null;
                return (
                  <div key={idx} style={{ display: 'grid', gap: '.28rem', paddingBottom: '.35rem', borderBottom: idx < items.length - 1 ? '1px dashed var(--border)' : undefined }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '2.2fr .65fr .65fr .9fr .9fr auto', gap: '.3rem', alignItems: 'center' }}>
                      <input
                        className="input"
                        value={it.descripcion}
                        onChange={(e) => actualizarItem(idx, 'descripcion', e.target.value)}
                        placeholder="Ej. GOMA, FILTRO DE ACEITE…"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.cantidad}
                        onChange={(e) => actualizarItem(idx, 'cantidad', e.target.value)}
                        placeholder="Cant."
                      />
                      <input
                        className="input"
                        value={it.unidad}
                        onChange={(e) => actualizarItem(idx, 'unidad', e.target.value)}
                        placeholder="UND"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.precioUnitario}
                        onChange={(e) => actualizarItem(idx, 'precioUnitario', e.target.value)}
                        placeholder="Unit. $"
                      />
                      <input
                        className="input mono"
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.precioUnitarioBs}
                        onChange={(e) => actualizarItem(idx, 'precioUnitarioBs', e.target.value)}
                        placeholder="Unit. Bs"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        disabled={items.length <= 1}
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        title="Quitar línea"
                      >
                        ✕
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr .9fr 1fr', gap: '.3rem', alignItems: 'center' }}>
                      <input
                        className="input"
                        value={it.categoria}
                        onChange={(e) => actualizarItem(idx, 'categoria', e.target.value)}
                        placeholder="Categoría (Frenos, Lubricantes…)"
                        style={{ fontSize: '.78rem' }}
                      />
                      <input
                        className="input"
                        value={it.marca}
                        onChange={(e) => actualizarItem(idx, 'marca', e.target.value)}
                        placeholder="Marca (Motul…)"
                        style={{ fontSize: '.78rem' }}
                      />
                      <input
                        className="input mono"
                        value={it.numeroFactura}
                        onChange={(e) => actualizarItem(idx, 'numeroFactura', e.target.value)}
                        placeholder="N° Fact. ítem"
                        style={{ fontSize: '.78rem' }}
                      />
                      <div className="mono" style={{ textAlign: 'right', fontSize: '.77rem', fontWeight: 700 }}>
                        {fmtMontoDual(sub, moneda, subBs)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.75rem', borderTop: '1px dashed var(--border)', paddingTop: '.35rem', fontSize: '.86rem' }}>
                <span className="muted">Total calculado:</span>
                <strong className="mono" style={{ color: 'var(--primary)' }}>
                  {fmtMontoDual(
                    totalItemsCalculado > 0 ? totalItemsCalculado : null,
                    moneda,
                    costoBs.trim() !== '' && Number.isFinite(Number(costoBs)) ? Number(costoBs) : (totalItemsBsCalculado > 0 ? totalItemsBsCalculado : null),
                  )}
                </strong>
              </div>
            </div>
          </>
        )}

        {/* Solicitante + Analista */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.55rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Solicitado por</label>
            <input
              className="input"
              value={solicitadoPor}
              onChange={(e) => setSolicitadoPor(e.target.value)}
              placeholder="Quién pidió el servicio o repuesto"
            />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Analista de solicitud</label>
            <input
              className="input"
              value={analistaSolicitud}
              onChange={(e) => setAnalistaSolicitud(e.target.value)}
              placeholder="Analista que procesó la solicitud"
            />
          </div>
        </div>

        {/* Mano de obra (costo opcional para ambos reportes) */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '.55rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>👷 Mano de obra (costo)</label>
            <input
              className="input mono"
              type="number"
              min={0}
              step="0.01"
              value={manoObraCosto}
              onChange={(e) => setManoObraCosto(e.target.value)}
              placeholder="0.00 (opcional)"
            />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Detalle de mano de obra (opcional)</label>
            <input
              className="input"
              value={manoObraDesc}
              onChange={(e) => setManoObraDesc(e.target.value)}
              placeholder="Ej. Instalación, desmontaje, servicio mecánico…"
            />
          </div>
        </div>

        {/* Comprobante + Datos de pago */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.55rem' }}>
          <div className="form-row" style={{ margin: 0 }}>
            <label>N° Comprobante de pago (Tesorería)</label>
            <input
              className="input mono"
              value={numeroComprobante}
              onChange={(e) => setNumeroComprobante(e.target.value)}
              placeholder="Ej. Ref. Bs 123456 · ID Binance…"
            />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Datos del pago</label>
            <input
              className="input"
              value={datosPago}
              onChange={(e) => setDatosPago(e.target.value)}
              placeholder="Ej. Transferencia Banesco / Efectivo USD / Zelle…"
            />
          </div>
        </div>

        {/* Documentos adjuntos (hasta 3: Factura / Pago / Cap. solicitud) + Notas */}
        <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '.55rem .65rem', background: 'var(--bg-1)', display: 'grid', gap: '.45rem' }}>
          <strong style={{ fontSize: '.82rem' }}>Documentos adjuntos (PDF o imagen, máx. 10 MB c/u)</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.55rem' }}>
            {([
              { tipo: 'factura', label: '1. Factura' },
              { tipo: 'comprobante', label: '2. Comprobante de pago' },
              { tipo: 'solicitud', label: '3. Cap. de la solicitud' },
            ] as const).map((slot) => {
              const fileSel = archivosDocs[slot.tipo];
              const existente = docsExistentes.find((d) => d.tipo === slot.tipo);
              return (
                <div key={slot.tipo} className="form-row" style={{ margin: 0 }}>
                  <label>{slot.label}</label>
                  <input
                    className="input"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setArchivosDocs((prev) => ({ ...prev, [slot.tipo]: f }));
                    }}
                  />
                  {!fileSel && existente && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '.74rem', marginTop: '.2rem', gap: '.3rem' }}>
                      <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Actual: {existente.nombre}</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setDocsExistentes((prev) => prev.filter((d) => d.path !== existente.path))}
                      >
                        Quitar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Observaciones / notas</label>
            <input
              className="input"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Referencia histórica, N° factura física, etc."
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ───────────── Modal principal del Reporte Dinámico ───────────── */

export interface ReporteDinamicoBitacoraModalProps {
  /** Si se abre desde un equipo específico (ej. BitacoraModal), arranca en modo 1 a 1 con ese equipo. */
  equipoInicial?: MaquinariaEquipo | null;
  tipoInicial?: TipoReporteBitacora;
  onClose: () => void;
}

export function ReporteDinamicoBitacoraModal({
  equipoInicial = null,
  tipoInicial = 'mantenimiento_servicio',
  onClose,
}: ReporteDinamicoBitacoraModalProps) {
  const { can, appUser } = usePermissions();
  const { user } = useSession();
  const canWrite = can('maquinaria', 'escritura');
  const actor = user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;

  const [filtro, setFiltro] = useState<FiltroReporteDinamicoBitacora>(() => ({
    ...FILTRO_REPORTE_DINAMICO_INICIAL,
    tipoReporte: tipoInicial,
    alcance: equipoInicial ? 'equipo' : 'todos',
    equipoId: equipoInicial?.id ?? '',
  }));
  const [incluirImagenesFacturas, setIncluirImagenesFacturas] = useState(false);
  const [ctx, setCtx] = useState<ContextoEnsamblajeBitacora | null>(null);
  const [cargando, setCargando] = useState(true);
  const [exportando, setExportando] = useState(false);
  const [visorFactura, setVisorFactura] = useState<FacturaAdjunto | null>(null);
  const [modalHistorico, setModalHistorico] = useState<{ abierto: boolean; editando: HistoricoBitacoraCrudo | null }>({
    abierto: false,
    editando: null,
  });
  const [editCorrelativo, setEditCorrelativo] = useState<EditarCorrelativoState | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const datos = await cargarContextoReporteDinamicoBitacora();
      setCtx(datos);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la información del reporte', 'error');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const setCampo = <K extends keyof FiltroReporteDinamicoBitacora>(k: K, v: FiltroReporteDinamicoBitacora[K]) => {
    setFiltro((prev) => ({ ...prev, [k]: v }));
  };

  const coleccion = useMemo(
    () => (ctx ? recolectarRegistrosSincronizados(ctx) : null),
    [ctx],
  );

  const historicosPorId = useMemo(
    () => new Map((ctx?.historicos ?? []).map((h) => [h.id, h])),
    [ctx?.historicos],
  );

  const fichas = useMemo(() => {
    if (!ctx) return [];
    return ensamblarFichasReporteDinamico(ctx, filtro);
  }, [ctx, filtro]);

  const opcionesEquipos = useMemo(() => {
    const lista = [...(ctx?.equipos ?? (equipoInicial ? [equipoInicial] : []))]
      .sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'));
    return lista.map((e) => ({
      value: e.id,
      label: `${e.equipo}${e.placa ? ` · ${e.placa}` : ''}`,
    }));
  }, [ctx?.equipos, equipoInicial]);

  const opcionesTipoMant = useMemo(() => {
    if (!ctx) return [];
    const base = ensamblarFichasReporteDinamico(ctx, { ...filtro, tipoMantenimiento: '' });
    const set = new Set<string>();
    for (const f of base) for (const m of f.mantenimientos) set.add(m.tipoMantenimiento);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [ctx, filtro]);

  const opcionesProvOTaller = useMemo(() => {
    if (!ctx) return [];
    const base = ensamblarFichasReporteDinamico(ctx, { ...filtro, proveedorOTaller: '' });
    const set = new Set<string>();
    for (const f of base) {
      if (filtro.tipoReporte === 'mantenimiento_servicio') {
        for (const m of f.mantenimientos) if (m.tallerOMecanico) set.add(m.tallerOMecanico);
      } else {
        for (const r of f.repuestos) if (r.proveedor) set.add(r.proveedor);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [ctx, filtro]);

  const esMant = filtro.tipoReporte === 'mantenimiento_servicio';

  const kpis = useMemo(() => {
    const registros = fichas.reduce((a, f) => a + (esMant ? f.mantenimientos.length : f.repuestos.length), 0);
    const conFactura = fichas.reduce(
      (a, f) => a + (esMant
        ? f.mantenimientos.filter((x) => x.facturas.length > 0 || Boolean(x.numeroFactura)).length
        : f.repuestos.filter((x) => x.facturas.length > 0 || Boolean(x.numeroFactura) || x.items.some((i) => Boolean(i.numeroFactura))).length),
      0,
    );
    const montos = fichas.flatMap((f) =>
      esMant
        ? f.mantenimientos.flatMap((m) => {
            const arr: Array<{ monto: number | null; moneda: string }> = [];
            if (m.costoServicio != null) arr.push({ monto: m.costoServicio, moneda: m.moneda });
            if (m.manoObraCosto != null && m.manoObraCosto > 0) arr.push({ monto: m.manoObraCosto, moneda: m.moneda });
            if (m.costoServicioBs != null && (m.costoServicio == null || m.moneda !== 'Bs')) arr.push({ monto: m.costoServicioBs, moneda: 'Bs' });
            return arr;
          })
        : f.repuestos.flatMap((r) => {
            const arr: Array<{ monto: number | null; moneda: string }> = [];
            if (r.total != null) arr.push({ monto: r.total, moneda: r.moneda });
            if (r.manoObraCosto != null && r.manoObraCosto > 0) arr.push({ monto: r.manoObraCosto, moneda: r.moneda });
            if (r.totalBs != null && (r.total == null || r.moneda !== 'Bs')) arr.push({ monto: r.totalBs, moneda: 'Bs' });
            return arr;
          }),
    );
    return {
      equipos: fichas.length,
      registros,
      conFactura,
      totales: sumarTotalesPorMoneda(montos),
    };
  }, [fichas, esMant]);

  const subtituloFiltros = useMemo(() => {
    const partes = [
      filtro.alcance === 'equipo'
        ? (fichas[0]?.equipo.equipo ?? 'Equipo seleccionado')
        : `Todos los equipos (${fichas.length})`,
      filtro.desde || filtro.hasta
        ? `${filtro.desde ? fmtFechaCorta(filtro.desde) : 'Inicio'} al ${filtro.hasta ? fmtFechaCorta(filtro.hasta) : 'Presente'}`
        : 'Todo el historial',
      filtro.tipoMantenimiento ? `Tipo: ${filtro.tipoMantenimiento}` : '',
      filtro.proveedorOTaller ? `${esMant ? 'Taller/Mecánico' : 'Proveedor'}: ${filtro.proveedorOTaller}` : '',
      filtro.busqueda.trim() ? `Búsqueda: «${filtro.busqueda.trim()}»` : '',
    ].filter(Boolean);
    return partes.join(' · ');
  }, [filtro, fichas, esMant]);

  const atajoRango = (modo: 'hoy' | 'mes' | '30d' | '90d' | 'todo') => {
    const hoy = hoyVE();
    if (modo === 'todo') setFiltro((p) => ({ ...p, desde: '', hasta: '' }));
    else if (modo === 'hoy') setFiltro((p) => ({ ...p, desde: hoy, hasta: hoy }));
    else if (modo === 'mes') setFiltro((p) => ({ ...p, desde: primerDiaMesVE(), hasta: hoy }));
    else if (modo === '30d') setFiltro((p) => ({ ...p, desde: diasAtrasVE(29), hasta: hoy }));
    else setFiltro((p) => ({ ...p, desde: diasAtrasVE(89), hasta: hoy }));
  };

  async function exportarPdf() {
    setExportando(true);
    try {
      await generarReporteDinamicoBitacoraPdf({
        tipoReporte: filtro.tipoReporte,
        fichas,
        subtituloFiltros,
        incluirImagenesFacturas,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(false);
    }
  }

  async function borrarHistorico(historicoId: string, codigo: string, tipoReporte: TipoReporteBitacora) {
    if (!window.confirm(`¿Eliminar el registro histórico ${codigo}? Los correlativos siguientes se sincronizarán automáticamente.`)) {
      return;
    }
    try {
      const nuevoCtx = await eliminarHistoricoBitacora(historicoId, tipoReporte);
      setCtx(nuevoCtx);
      toast(`Registro ${codigo} eliminado y correlativos sincronizados.`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo eliminar el registro histórico', 'error');
    }
  }

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', width: '100%', flexWrap: 'wrap' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem', fontSize: '.8rem', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={incluirImagenesFacturas}
          onChange={(e) => setIncluirImagenesFacturas(e.target.checked)}
        />
        <span>Anexar imágenes de facturas al final del PDF</span>
      </label>
      <div style={{ display: 'flex', gap: '.5rem' }}>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={cargando || exportando || !fichas.length}
          onClick={() => void exportarPdf()}
        >
          {exportando ? 'Generando PDF…' : '📄 Vista previa / Descargar PDF'}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Modal title="📊 Reporte Dinámico · Bitácora de Maquinaria" size="xl" onClose={onClose} footer={footer}>
        {/* 1. Ámbito (2 reportes principales con código SRV / COD + botón de carga histórica) */}
        <div style={{ display: 'flex', gap: '.5rem', marginBottom: '.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${esMant ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: '1 1 230px', justifyContent: 'center', padding: '.65rem .9rem', fontWeight: 700 }}
            onClick={() => setFiltro((p) => ({ ...p, tipoReporte: 'mantenimiento_servicio', proveedorOTaller: '' }))}
          >
            🔧 MANTENIMIENTO Y SERVICIO (SRV)
          </button>
          <button
            type="button"
            className={`btn ${!esMant ? 'btn-primary' : 'btn-ghost'}`}
            style={{ flex: '1 1 230px', justifyContent: 'center', padding: '.65rem .9rem', fontWeight: 700 }}
            onClick={() => setFiltro((p) => ({ ...p, tipoReporte: 'repuestos_insumos', tipoMantenimiento: '', proveedorOTaller: '' }))}
          >
            🔩 REPUESTOS E INSUMOS (COD)
          </button>
          {canWrite && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ fontWeight: 700, border: '1px dashed var(--primary)', color: 'var(--primary)' }}
              disabled={cargando || !ctx}
              onClick={() => setModalHistorico({ abierto: true, editando: null })}
              title="Cargar registros históricos (SRV / COD) y sincronizar automáticamente los correlativos siguientes"
            >
              📥 Cargar histórico
            </button>
          )}
        </div>

        {/* 2. Buscador global + Alcance (1 a 1 vs Todos) + Filtros */}
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', background: 'var(--bg-1)', display: 'grid', gap: '.6rem' }}>
          {/* Buscador destacado por código y por todas sus características */}
          <div className="form-row" style={{ margin: 0 }}>
            <label>Buscador por código (SRV-001, COD-001) o cualquier característica</label>
            <div style={{ display: 'flex', gap: '.35rem' }}>
              <input
                className="input"
                type="search"
                value={filtro.busqueda}
                onChange={(e) => setCampo('busqueda', e.target.value)}
                placeholder={
                  esMant
                    ? '🔍 Ej: SRV-001 · placa · marca · modelo · serial · tipo · servicio · taller · solicitante · analista · comprobante · fecha…'
                    : '🔍 Ej: COD-001 · placa · marca · modelo · repuesto (GOMA) · proveedor · solicitante · comprobante · factura · fecha…'
                }
                style={{ flex: 1 }}
              />
              {filtro.busqueda && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCampo('busqueda', '')} title="Limpiar búsqueda">
                  ✕
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', gap: '.3rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${filtro.alcance === 'equipo' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFiltro((p) => ({
                  ...p,
                  alcance: 'equipo',
                  equipoId: p.equipoId || equipoInicial?.id || opcionesEquipos[0]?.value || '',
                }))}
              >
                🚜 Uno a uno
              </button>
              <button
                type="button"
                className={`btn btn-sm ${filtro.alcance === 'todos' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setCampo('alcance', 'todos')}
              >
                📋 Todos los equipos
              </button>
            </div>

            {filtro.alcance === 'equipo' && (
              <div className="form-row" style={{ margin: 0, flex: '2 1 250px' }}>
                <label>Equipo / Vehículo</label>
                <SearchSelect
                  value={filtro.equipoId}
                  onChange={(v) => setCampo('equipoId', v)}
                  options={opcionesEquipos}
                  placeholder="Buscar por nombre o placa…"
                />
              </div>
            )}

            <div className="form-row" style={{ margin: 0, flex: '1 1 130px' }}>
              <label>Desde</label>
              <input className="input" type="date" value={filtro.desde} max={filtro.hasta || undefined} onChange={(e) => setCampo('desde', e.target.value)} />
            </div>
            <div className="form-row" style={{ margin: 0, flex: '1 1 130px' }}>
              <label>Hasta</label>
              <input className="input" type="date" value={filtro.hasta} min={filtro.desde || undefined} onChange={(e) => setCampo('hasta', e.target.value)} />
            </div>

            <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap', paddingBottom: '.15rem' }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('hoy')}>Hoy</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('mes')}>Mes</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('30d')}>30 días</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('90d')}>90 días</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => atajoRango('todo')}>Todo</button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {esMant && (
              <div className="form-row" style={{ margin: 0, flex: '1 1 180px' }}>
                <label>Tipo de mantenimiento</label>
                <select className="input" value={filtro.tipoMantenimiento} onChange={(e) => setCampo('tipoMantenimiento', e.target.value)}>
                  <option value="">Todos los tipos</option>
                  {opcionesTipoMant.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            )}

            <div className="form-row" style={{ margin: 0, flex: '1 1 180px' }}>
              <label>{esMant ? 'Taller o mecánico' : 'Proveedor'}</label>
              <select className="input" value={filtro.proveedorOTaller} onChange={(e) => setCampo('proveedorOTaller', e.target.value)}>
                <option value="">Todos</option>
                {opcionesProvOTaller.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            {esMant && filtro.alcance === 'equipo' && (
              <div className="form-row" style={{ margin: 0, flex: '1 1 170px' }}>
                <label>Fecha próximo mant. (opcional)</label>
                <input
                  className="input"
                  type="date"
                  value={filtro.fechaProximoManual}
                  onChange={(e) => setCampo('fechaProximoManual', e.target.value)}
                  title="Si indicas una fecha aquí, saldrá exactamente esa fecha centrada y en negrita al final del PDF"
                />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '.8rem', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={filtro.soloConCosto} onChange={(e) => setCampo('soloConCosto', e.target.checked)} />
                <span>Solo con costo registrado</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={filtro.soloConFactura} onChange={(e) => setCampo('soloConFactura', e.target.checked)} />
                <span>Solo con factura adjunta</span>
              </label>
            </div>
            {canWrite && (
              <span className="muted" style={{ fontSize: '.74rem' }}>
                💡 Haz clic en cualquier código <strong>SRV-XXX</strong> / <strong>COD-XXX</strong> para ajustarlo y sincronizar los siguientes.
              </span>
            )}
          </div>
        </div>

        {/* 3. KPIs resumen */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem', marginBottom: '.85rem' }}>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>EQUIPOS EN REPORTE</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.equipos}</div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>{esMant ? 'SERVICIOS / MANT. (SRV)' : 'REPUESTOS E INSUMOS (COD)'}</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.registros}</div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>TOTAL ACUMULADO</div>
            <div className="mono" style={{ fontSize: '1.02rem', fontWeight: 700, color: 'var(--primary)' }}>
              {formatearTotalesPorMoneda(kpis.totales)}
            </div>
          </div>
          <div className="card" style={{ margin: 0, padding: '.5rem .75rem' }}>
            <div className="muted" style={{ fontSize: '.68rem' }}>CON FACTURA EN VISTA PREVIA</div>
            <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 700 }}>{kpis.conFactura}</div>
          </div>
        </div>

        {/* 4. Vista previa en vivo formato Ficha Técnica */}
        <div style={{ maxHeight: '50vh', overflowY: 'auto', display: 'grid', gap: '1rem', paddingRight: '.2rem' }}>
          {cargando && <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>Cargando datos de Bitácora, Compras, Tesorería e Históricos…</p>}
          {!cargando && !fichas.length && (
            <p className="muted" style={{ textAlign: 'center', padding: '2rem 0' }}>
              No hay registros de {esMant ? 'Mantenimiento y Servicio (SRV)' : 'Repuestos e Insumos (COD)'} con los filtros actuales.
            </p>
          )}

          {!cargando && fichas.map((ficha) => (
            <section
              key={ficha.equipo.id}
              className="card"
              style={{ margin: 0, padding: '.85rem', display: 'grid', gap: '.7rem', border: '1px solid var(--border-strong, var(--border))' }}
            >
              <PlacaEquipoPreview equipo={ficha.equipo} />

              {/* Resumen consolidado por unidad (paridad con hoja de Control de Flota) */}
              {(Object.keys(ficha.totalesMantPorMoneda).length > 0 || Object.keys(ficha.totalesRepPorMoneda).length > 0) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                    gap: '.45rem',
                    fontSize: '.76rem',
                  }}
                >
                  <div style={{ padding: '.35rem .6rem', borderRadius: 6, background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                    <span className="muted">Gasto Acum. Mantenimiento: </span>
                    <strong className="mono">{formatearTotalesPorMoneda(ficha.totalesMantPorMoneda)}</strong>
                  </div>
                  <div style={{ padding: '.35rem .6rem', borderRadius: 6, background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                    <span className="muted">Gasto Acum. Repuestos: </span>
                    <strong className="mono">{formatearTotalesPorMoneda(ficha.totalesRepPorMoneda)}</strong>
                  </div>
                  <div style={{ padding: '.35rem .6rem', borderRadius: 6, background: 'color-mix(in srgb, var(--primary) 10%, var(--bg-1))', border: '1px solid color-mix(in srgb, var(--primary) 35%, var(--border))' }}>
                    <span className="muted">Total Unidad: </span>
                    <strong className="mono" style={{ color: 'var(--primary)' }}>{formatearTotalesPorMoneda(ficha.totalesConsolidadosPorMoneda)}</strong>
                  </div>
                </div>
              )}

              {esMant ? (
                <>
                  {!ficha.mantenimientos.length ? (
                    <p className="muted" style={{ margin: '.25rem 0', fontSize: '.85rem' }}>Sin mantenimientos ni servicios en este rango.</p>
                  ) : (
                    ficha.mantenimientos.map((reg) => (
                      <article
                        key={reg.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderLeft: '4px solid var(--primary)',
                          borderRadius: 8,
                          padding: '.65rem .8rem',
                          background: 'var(--bg-1)',
                          display: 'grid',
                          gap: '.45rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="mono"
                              disabled={!canWrite}
                              onClick={() => canWrite && setEditCorrelativo({
                                registroKey: reg.id,
                                historicoId: reg.historicoId,
                                tipoReporte: 'mantenimiento_servicio',
                                codigoActual: reg.codigo,
                                correlativoActual: reg.correlativoNum,
                                correlativoFijo: reg.correlativoFijo,
                                resumen: `${ficha.equipo.equipo} · ${reg.tipoMantenimiento} (${fmtFechaCorta(reg.fecha)})`,
                              })}
                              title={canWrite ? 'Clic para modificar correlativo y sincronizar los siguientes' : reg.codigo}
                              style={{
                                background: '#1e293b',
                                color: '#fff',
                                border: reg.correlativoFijo ? '1.5px solid var(--primary)' : '1px solid #334155',
                                borderRadius: 6,
                                padding: '2px 8px',
                                fontWeight: 800,
                                fontSize: '.78rem',
                                letterSpacing: '.04em',
                                cursor: canWrite ? 'pointer' : 'default',
                              }}
                            >
                              {reg.codigo}{reg.correlativoFijo ? ' 📌' : ''}
                            </button>
                            <strong style={{ fontSize: '.92rem', letterSpacing: '.02em' }}>{reg.tipoMantenimiento}</strong>
                            {reg.codigoReferencia && (
                              <span className={`badge ${reg.esHistorico ? 'warn' : ''}`} style={{ fontSize: '.7rem' }}>
                                {reg.codigoReferencia}
                              </span>
                            )}
                            {reg.estadoCompra && !reg.esHistorico && (
                              <span className="badge info" style={{ fontSize: '.7rem' }}>{reg.estadoCompra}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                            <span className="muted mono" style={{ fontSize: '.8rem' }}>{fmtFechaCorta(reg.fecha)}</span>
                            <strong className="mono" style={{ color: reg.costoServicio != null || reg.costoServicioBs != null ? 'var(--primary)' : 'var(--text-muted)', fontSize: '.92rem' }}>
                              {reg.costoServicio != null || reg.costoServicioBs != null
                                ? fmtMontoDual(reg.costoServicio, reg.moneda, reg.costoServicioBs)
                                : 'Sin costo'}
                            </strong>
                            {canWrite && reg.esHistorico && reg.historicoId && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  title="Editar registro histórico"
                                  onClick={() => {
                                    const h = historicosPorId.get(reg.historicoId!);
                                    if (h) setModalHistorico({ abierto: true, editando: h });
                                  }}
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  title="Eliminar registro histórico"
                                  onClick={() => void borrarHistorico(reg.historicoId!, reg.codigo, 'mantenimiento_servicio')}
                                >
                                  🗑
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div style={{ fontSize: '.84rem', whiteSpace: 'pre-line', lineHeight: 1.4 }}>
                          <span className="muted">Servicio realizado: </span>
                          {reg.servicioRealizado}
                        </div>

                        {reg.items && reg.items.length > 0 && (
                          <div style={{ display: 'grid', gap: '.22rem', padding: '.35rem .5rem', borderRadius: 6, background: 'var(--bg-1)', border: '1px solid var(--border)', fontSize: '.78rem' }}>
                            <strong style={{ fontSize: '.76rem', color: 'var(--muted)' }}>Detalle de trabajos / reparaciones ({reg.items.length}):</strong>
                            {reg.items.map((it, idx) => (
                              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
                                <span>
                                  • <strong>{it.descripcion}</strong>
                                  {it.categoria ? <span className="muted"> ({it.categoria})</span> : null}
                                  {it.marca ? <span className="muted"> · {it.marca}</span> : null}
                                  {it.numeroFactura ? <span className="muted mono"> · Fact. {it.numeroFactura}</span> : null}
                                  <span className="muted"> · {it.cantidad} {it.unidad}</span>
                                </span>
                                {(it.subtotal != null || it.subtotalBs != null) && (
                                  <span className="mono" style={{ fontWeight: 600 }}>
                                    {it.subtotal != null ? fmtMontoMoneda(it.subtotal, it.moneda) : ''}
                                    {it.subtotal != null && it.subtotalBs != null ? ' · ' : ''}
                                    {it.subtotalBs != null ? fmtMontoMoneda(it.subtotalBs, 'Bs') : ''}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.35rem .75rem', fontSize: '.79rem', borderTop: '1px dashed var(--border)', paddingTop: '.4rem' }}>
                          <div><span className="muted">Taller / mecánico:</span> <strong>{reg.tallerOMecanico || '—'}</strong></div>
                          <div><span className="muted">Solicitado por:</span> <strong>{reg.solicitadoPor || '—'}</strong></div>
                          {(reg.manoObraCosto != null || reg.manoObraDescripcion) && (
                            <div>
                              <span className="muted">👷 Mano de obra:</span>{' '}
                              <strong className="mono" style={{ color: 'var(--primary)' }}>
                                {reg.manoObraCosto != null ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda) : '—'}
                              </strong>
                              {reg.manoObraDescripcion ? <span className="muted"> · {reg.manoObraDescripcion}</span> : null}
                            </div>
                          )}
                          {reg.autorizadoPor && (
                            <div><span className="muted">Autorizado por:</span> <strong>{reg.autorizadoPor}</strong></div>
                          )}
                          <div><span className="muted">Analista solicitud:</span> <strong>{reg.analistaSolicitud || '—'}</strong></div>
                          <div><span className="muted">N° Comprobante (Tesorería):</span> <strong className="mono">{reg.numeroComprobantePago || '—'}</strong></div>
                          {reg.numeroFactura && (
                            <div><span className="muted">N° Factura:</span> <strong className="mono">{reg.numeroFactura}</strong></div>
                          )}
                          {(reg.kilometraje != null || reg.horometro != null) && (
                            <div>
                              <span className="muted">Lectura al servicio:</span>{' '}
                              <strong className="mono">
                                {[
                                  reg.kilometraje != null ? `${reg.kilometraje.toLocaleString('es-VE')} km` : '',
                                  reg.horometro != null ? `${reg.horometro.toLocaleString('es-VE')} h` : '',
                                ].filter(Boolean).join(' · ')}
                              </strong>
                            </div>
                          )}
                          {reg.datosPago?.metodoTexto && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <span className="muted">Datos del pago:</span> {reg.datosPago.metodoTexto}
                              {reg.datosPago.fechaPago ? ` · Pagado el ${fmtFechaCorta(reg.datosPago.fechaPago)}` : ''}
                            </div>
                          )}
                        </div>

                        {reg.facturas.length > 0 && (
                          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', paddingTop: '.2rem' }}>
                            {reg.facturas.map((fac, idx) => (
                              <button
                                key={`${fac.path}-${idx}`}
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => setVisorFactura(fac)}
                              >
                                {fac.tipo === 'factura'
                                  ? '📄 Ver factura'
                                  : fac.tipo === 'comprobante'
                                    ? '🧾 Ver pago'
                                    : fac.tipo === 'solicitud'
                                      ? '📸 Ver cap. solicitud'
                                      : '📎 Ver documento'} ({fac.nombre})
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                  )}

                  {ficha.mantenimientos.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '.5rem .8rem',
                        borderRadius: 8,
                        background: 'color-mix(in srgb, var(--primary) 12%, var(--surface))',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, var(--border))',
                        fontWeight: 700,
                      }}
                    >
                      <span>TOTAL MANTENIMIENTO Y SERVICIO ({ficha.mantenimientos.length})</span>
                      <span className="mono" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                        {formatearTotalesPorMoneda(ficha.totalesMantPorMoneda)}
                      </span>
                    </div>
                  )}

                  <div
                    style={{
                      textAlign: 'center',
                      padding: '.7rem 1rem',
                      borderRadius: 8,
                      border: '1.5px solid #1e3a5f',
                      background: 'var(--bg-1)',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '1.08rem', letterSpacing: '.03em' }}>
                      {ficha.proximoMantenimiento.etiqueta}
                    </div>
                    {ficha.proximoMantenimiento.detalleLectura &&
                      !ficha.proximoMantenimiento.etiqueta.toUpperCase().includes(ficha.proximoMantenimiento.detalleLectura.toUpperCase()) && (
                        <div className="muted" style={{ fontSize: '.78rem', marginTop: '.15rem' }}>
                          {ficha.proximoMantenimiento.detalleLectura}
                        </div>
                      )}
                  </div>
                </>
              ) : (
                <>
                  {!ficha.repuestos.length ? (
                    <p className="muted" style={{ margin: '.25rem 0', fontSize: '.85rem' }}>Sin repuestos ni insumos registrados en este rango.</p>
                  ) : (
                    ficha.repuestos.map((reg) => (
                      <article
                        key={reg.id}
                        style={{
                          border: '1px solid var(--border)',
                          borderLeft: '4px solid #1e3a5f',
                          borderRadius: 8,
                          padding: '.7rem .85rem',
                          background: 'var(--bg-1)',
                          display: 'grid',
                          gap: '.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="mono"
                              disabled={!canWrite}
                              onClick={() => canWrite && setEditCorrelativo({
                                registroKey: reg.id,
                                historicoId: reg.historicoId,
                                tipoReporte: 'repuestos_insumos',
                                codigoActual: reg.codigo,
                                correlativoActual: reg.correlativoNum,
                                correlativoFijo: reg.correlativoFijo,
                                resumen: `${ficha.equipo.equipo} · ${reg.proveedor || 'Repuestos e insumos'} (${fmtFechaCorta(reg.fecha)})`,
                              })}
                              title={canWrite ? 'Clic para modificar correlativo y sincronizar los siguientes' : reg.codigo}
                              style={{
                                background: '#1e3a5f',
                                color: '#fff',
                                border: reg.correlativoFijo ? '1.5px solid var(--primary)' : '1px solid #334155',
                                borderRadius: 6,
                                padding: '2px 8px',
                                fontWeight: 800,
                                fontSize: '.78rem',
                                letterSpacing: '.04em',
                                cursor: canWrite ? 'pointer' : 'default',
                              }}
                            >
                              {reg.codigo}{reg.correlativoFijo ? ' 📌' : ''}
                            </button>
                            <strong className="mono">{fmtFechaCorta(reg.fecha)}</strong>
                            {reg.codigoReferencia && (
                              <span className={`badge ${reg.esHistorico ? 'warn' : ''}`}>{reg.codigoReferencia}</span>
                            )}
                            {reg.estadoCompra && !reg.esHistorico && (
                              <span className="badge info">{reg.estadoCompra}</span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem' }}>
                            <strong className="mono" style={{ color: 'var(--primary)', fontSize: '.94rem' }}>
                              {fmtMontoDual(reg.total, reg.moneda, reg.totalBs)}
                            </strong>
                            {canWrite && reg.esHistorico && reg.historicoId && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  title="Editar registro histórico"
                                  onClick={() => {
                                    const h = historicosPorId.get(reg.historicoId!);
                                    if (h) setModalHistorico({ abierto: true, editando: h });
                                  }}
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-ghost"
                                  title="Eliminar registro histórico"
                                  onClick={() => void borrarHistorico(reg.historicoId!, reg.codigo, 'repuestos_insumos')}
                                >
                                  🗑
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.3rem .75rem', fontSize: '.79rem' }}>
                          <div><span className="muted">Proveedor:</span> <strong>{reg.proveedor || '—'}</strong></div>
                          <div><span className="muted">Solicitado por:</span> <strong>{reg.solicitadoPor || '—'}</strong></div>
                          <div><span className="muted">Analista:</span> <strong>{reg.analistaSolicitud || '—'}</strong></div>
                          <div><span className="muted">N° Comprobante (Tesorería):</span> <strong className="mono">{reg.numeroComprobantePago || '—'}</strong></div>
                          {reg.numeroFactura && (
                            <div><span className="muted">N° Factura:</span> <strong className="mono">{reg.numeroFactura}</strong></div>
                          )}
                          {reg.datosPago?.metodoTexto && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <span className="muted">Datos del pago:</span> {reg.datosPago.metodoTexto}
                              {reg.datosPago.fechaPago ? ` · Pagado el ${fmtFechaCorta(reg.datosPago.fechaPago)}` : ''}
                            </div>
                          )}
                        </div>

                        <div className="table-wrap" style={{ margin: 0 }}>
                          <table className="table" style={{ fontSize: '.8rem', margin: 0 }}>
                            <thead>
                              <tr>
                                <th>Descripción de Repuestos e Insumos</th>
                                <th style={{ textAlign: 'right' }}>Cant.</th>
                                <th style={{ textAlign: 'center' }}>Unid.</th>
                                <th style={{ textAlign: 'right' }}>Precio Unit.</th>
                                <th style={{ textAlign: 'right' }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {reg.items.map((it, idx) => (
                                <tr key={idx} title={formatearLineaFacturaRepuesto(it)}>
                                  <td>
                                    <strong>- {it.descripcion.toUpperCase()}</strong>
                                    {(it.categoria || it.marca || it.numeroFactura) && (
                                      <div className="muted" style={{ fontSize: '.71rem', marginTop: 1 }}>
                                        {[
                                          it.categoria || '',
                                          it.marca ? `Marca: ${it.marca}` : '',
                                          it.numeroFactura ? `Fact. #${it.numeroFactura}` : '',
                                        ].filter(Boolean).join(' · ')}
                                      </div>
                                    )}
                                  </td>
                                  <td className="mono" style={{ textAlign: 'right' }}>{it.cantidad.toLocaleString('es-VE', { maximumFractionDigits: 2 })}</td>
                                  <td style={{ textAlign: 'center' }}>{it.unidad}</td>
                                  <td className="mono" style={{ textAlign: 'right' }}>{fmtMontoDual(it.precioUnitario, it.moneda, it.precioUnitarioBs)}</td>
                                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMontoDual(it.subtotal, it.moneda, it.subtotalBs)}</td>
                                </tr>
                              ))}
                              {(reg.manoObraCosto != null || reg.manoObraDescripcion) && (
                                <tr style={{ background: 'color-mix(in srgb, var(--primary) 6%, transparent)' }}>
                                  <td>
                                    <strong>👷 MANO DE OBRA</strong>
                                    {reg.manoObraDescripcion && <div className="muted" style={{ fontSize: '.74rem' }}>{reg.manoObraDescripcion}</div>}
                                  </td>
                                  <td className="mono" style={{ textAlign: 'right' }}>1</td>
                                  <td style={{ textAlign: 'center' }}>SERV</td>
                                  <td className="mono" style={{ textAlign: 'right' }}>{reg.manoObraCosto != null ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda) : '—'}</td>
                                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{reg.manoObraCosto != null ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda) : '—'}</td>
                                </tr>
                              )}
                              <tr>
                                <td colSpan={4} style={{ textAlign: 'right', fontWeight: 700 }}>
                                  {reg.manoObraCosto != null && reg.manoObraCosto > 0 ? 'TOTAL (REPUESTOS + MANO DE OBRA)' : 'TOTAL'}
                                </td>
                                <td className="mono" style={{ textAlign: 'right', fontWeight: 800, color: 'var(--primary)' }}>
                                  {fmtMontoDual(
                                    reg.total != null || (reg.manoObraCosto != null && reg.manoObraCosto > 0)
                                      ? Math.round((((reg.total ?? 0) + (reg.manoObraCosto ?? 0)) + Number.EPSILON) * 100) / 100
                                      : null,
                                    reg.moneda,
                                    reg.totalBs,
                                  )}
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {reg.facturas.length > 0 && (
                          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                            {reg.facturas.map((fac, idx) => (
                              <button
                                key={`${fac.path}-${idx}`}
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => setVisorFactura(fac)}
                              >
                                {fac.tipo === 'factura'
                                  ? '📄 Ver factura'
                                  : fac.tipo === 'comprobante'
                                    ? '🧾 Ver pago'
                                    : fac.tipo === 'solicitud'
                                      ? '📸 Ver cap. solicitud'
                                      : '📎 Ver documento'} ({fac.nombre})
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    ))
                  )}

                  {ficha.repuestos.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '.5rem .8rem',
                        borderRadius: 8,
                        background: 'color-mix(in srgb, var(--primary) 12%, var(--surface))',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, var(--border))',
                        fontWeight: 700,
                      }}
                    >
                      <span>TOTAL REPUESTOS E INSUMOS ({ficha.repuestos.length})</span>
                      <span className="mono" style={{ color: 'var(--primary)', fontSize: '1rem' }}>
                        {formatearTotalesPorMoneda(ficha.totalesRepPorMoneda)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          ))}
        </div>
      </Modal>

      {visorFactura && <VisorFacturaModal adj={visorFactura} onClose={() => setVisorFactura(null)} />}

      {modalHistorico.abierto && ctx && coleccion && (
        <CargarHistoricoBitacoraModal
          tipoInicial={filtro.tipoReporte}
          equipoIdInicial={filtro.alcance === 'equipo' ? filtro.equipoId : (equipoInicial?.id ?? '')}
          equipos={ctx.equipos}
          existentesMant={coleccion.mantenimientos}
          existentesRep={coleccion.repuestos}
          anclasMant={coleccion.anclasMant}
          anclasRep={coleccion.anclasRep}
          editando={modalHistorico.editando}
          actor={actor}
          actorName={actorName}
          onClose={() => setModalHistorico({ abierto: false, editando: null })}
          onSaved={(nuevoCtx, msg) => {
            setCtx(nuevoCtx);
            setModalHistorico({ abierto: false, editando: null });
            toast(msg, 'success');
          }}
        />
      )}

      {editCorrelativo && (
        <EditarCorrelativoModal
          target={editCorrelativo}
          updatedBy={actor}
          onClose={() => setEditCorrelativo(null)}
          onSaved={(nuevoCtx, msg) => {
            setCtx(nuevoCtx);
            setEditCorrelativo(null);
            toast(msg, 'success');
          }}
        />
      )}
    </>
  );
}
