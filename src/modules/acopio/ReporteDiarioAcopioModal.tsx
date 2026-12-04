/* ============================================================
   Mineral Group Guayana · Cajas de Centro de Costo (/app/acopio/reporte-preliminar)
   Modal Ejecutivo de Reporte del Día (Multi-Centro):
   - Selector con checkboxes de todos los centros de acopio
     (premarca los que tuvieron cargas en la fecha, o todos si 0).
   - Navegación 1 clic entre "📲 Reporte del día" y "📅 Reporte Preliminar".
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { WhatsappReporteEjecutivoModal, type OpcionReporteWhatsapp } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import type { CajaCierre, CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import { listRecepciones } from './acopio.repository';
import { listCajaMovimientos, listCajas } from './caja.repository';
import { listAliadoMovimientos, listAliados, openPeriodoAliado, resumirAliado } from './subledgers.repository';
import type { SectorResumen, TotalesResumen } from './resumenSemanal.repository';
import {
  CENTROS_ACOPIO_MGG,
  actividadPorCentroAcopio,
  armarReporteDiarioAcopioMgg,
  armarResumenPreliminarWhatsapp,
  type DatosCentroAcopioDiario,
  type SaldosCentroAcopio,
} from './reporteDiarioAcopio';

const OPCIONES_ACOPIO: OpcionReporteWhatsapp[] = [
  { id: 'diario', label: '📲 Reporte del día', title: 'Actividad diaria consolidada o por centro de acopio + saldos vigentes' },
  { id: 'preliminar', label: '📅 Reporte Preliminar', title: 'Resumen ejecutivo de sectores, Kg disponibles, por cobrar y saldos' },
];

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function calcularSaldosCentro(movsCaja: readonly CajaMovimiento[]): SaldosCentroAcopio {
  let saldoUsd = 0;
  let saldoKg = 0;
  let kgCerrados = 0;
  let kgRecibidos = 0;
  let baseTasa = 0;
  for (const m of movsCaja) {
    saldoUsd += num(m.usd_entregado) - num(m.facturados) - num(m.gastos) - num(m.nominas) - num(m.traslado) - num(m.compra_material);
    saldoKg += num(m.kg_cerrados) + num(m.compra_material_kg) - num(m.kg_recibidos);
    kgCerrados += num(m.kg_cerrados);
    kgRecibidos += num(m.kg_recibidos);
    baseTasa += num(m.facturados) + num(m.gastos) + num(m.nominas);
  }
  return {
    saldoUsd: Math.round(saldoUsd * 100) / 100,
    saldoKg: Math.round(saldoKg * 100) / 100,
    kgRecibidos,
    tasa: kgCerrados > 0 ? baseTasa / kgCerrados : 0,
  };
}

function recepcionPerteneceACentro(r: RecepcionAcopio, centro: string): boolean {
  const cNorm = centro.trim().toUpperCase();
  const recCentro = (r.centro_acopio ?? '').trim().toUpperCase();
  if (!recCentro) return cNorm === 'LA ESPERANZA';
  if (recCentro === cNorm) return true;
  if (cNorm.includes('PERAMANAL') && recCentro.includes('PERAMANAL')) return true;
  if (cNorm.includes('ESMERALDA') && recCentro.includes('ESMERALDA')) return true;
  if (cNorm.includes('PIJIGUAOS') && recCentro.includes('PIJIGUAOS')) return true;
  if (cNorm.includes('GLOBAL') && recCentro.includes('GLOBAL')) return true;
  return recCentro.includes(cNorm) || cNorm.includes(recCentro);
}

export function ReporteDiarioAcopioModal({
  centroFijo,
  aliadoFijo,
  tituloPreliminar,
  fechaPreliminar,
  sectoresPreliminar,
  totalesPreliminar,
  onAccionWhatsapp,
  onAbrirConfig,
  onClose,
}: {
  centroFijo?: string;
  aliadoFijo?: { id: string; nombre: string };
  tituloPreliminar?: string;
  fechaPreliminar?: string;
  sectoresPreliminar?: readonly SectorResumen[];
  totalesPreliminar?: TotalesResumen;
  onAccionWhatsapp?: () => void;
  onAbrirConfig?: () => void;
  onClose: () => void;
}) {
  const quien = useQuien();
  const [vista, setVista] = useState<'diario' | 'preliminar'>('diario');
  const [fechaVe, setFechaVe] = useState(() => fechaEnCaracas(new Date()));
  const [cargando, setCargando] = useState(true);
  const [datosCentros, setDatosCentros] = useState<DatosCentroAcopioDiario[]>([]);
  const [seleccionados, setSeleccionados] = useState<Set<string> | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      if (aliadoFijo) {
        const [movimientos, periodo] = await Promise.all([listAliadoMovimientos(aliadoFijo.id), openPeriodoAliado(aliadoFijo.id)]);
        const saldo = resumirAliado(movimientos.filter((m) => (m.periodo ?? 1) === periodo));
        setDatosCentros([{ centro: aliadoFijo.id, label: aliadoFijo.nombre, movimientosCaja: [], recepciones: [],
          movimientosAliados: movimientos, nombresAliados: new Map([[aliadoFijo.id, aliadoFijo.nombre]]),
          saldosActuales: { saldoUsd: saldo.saldoUsd, saldoKg: saldo.saldoKg, tasa: saldo.precioProm, kgRecibidos: saldo.totalKgRecibidos } }]);
        return;
      }
      const [todasCajas, recepciones] = await Promise.all([
        listCajas(null).catch(() => [] as CajaCierre[]),
        listRecepciones().catch(() => [] as RecepcionAcopio[]),
      ]);

      // Descubrir centros conocidos + cualquier otro que exista en acopio_cajas
      const nombresSet = new Set<string>(CENTROS_ACOPIO_MGG.map((c) => c.id));
      for (const cj of todasCajas) {
        const cn = cj.centro_nombre?.trim().toUpperCase();
        if (cn) nombresSet.add(cn);
      }

      const listaCentros = centroFijo ? [centroFijo] : Array.from(nombresSet);
      const cargados = await Promise.all(listaCentros.map(async (centro): Promise<DatosCentroAcopioDiario> => {
        const cajasCentro = todasCajas.filter((cj) => (cj.centro_nombre ?? '').trim().toUpperCase() === centro);
        const cajaAbierta = cajasCentro.find((cj) => cj.estado === 'abierta') ?? cajasCentro[0] ?? null;

        const [movsCaja, aliados] = await Promise.all([
          listCajaMovimientos(cajaAbierta?.id, centro).catch(() => [] as CajaMovimiento[]),
          listAliados(centro),
        ]);

        const movsAliadosArr = await Promise.all(
          aliados.map((al) => listAliadoMovimientos(al.id)),
        );

        const def = CENTROS_ACOPIO_MGG.find((x) => x.id === centro);
        return {
          centro,
          label: def?.label ?? centro,
          movimientosCaja: movsCaja,
          recepciones: recepciones.filter((r) => recepcionPerteneceACentro(r, centro)),
          movimientosAliados: movsAliadosArr.flat(),
          nombresAliados: new Map(aliados.map((a) => [a.id, a.nombre])),
          saldosActuales: calcularSaldosCentro(movsCaja),
        };
      }));

      setDatosCentros(cargados);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la información de los centros.', 'error');
    } finally {
      setCargando(false);
    }
  }, [centroFijo, aliadoFijo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actPorCentro = useMemo(
    () => actividadPorCentroAcopio(fechaVe, datosCentros),
    [fechaVe, datosCentros],
  );
  const actMap = useMemo(() => new Map(actPorCentro.map((a) => [a.centro, a.totalActividad])), [actPorCentro]);

  useEffect(() => {
    if (cargando || datosCentros.length === 0) return;
    const conAct = actPorCentro.filter((a) => a.totalActividad > 0).map((a) => a.centro);
    setSeleccionados(new Set(conAct.length > 0 ? conAct : datosCentros.map((c) => c.centro)));
  }, [cargando, fechaVe, datosCentros, actPorCentro]);

  const setActivo = seleccionados ?? new Set<string>();

  const resultadoDiario = useMemo(
    () => armarReporteDiarioAcopioMgg({
      fechaVe,
      centros: datosCentros,
      centrosSeleccionados: setActivo,
      resolverActor: quien,
    }),
    [fechaVe, datosCentros, setActivo, quien],
  );

  const textoPreliminar = useMemo(
    () => totalesPreliminar ? armarResumenPreliminarWhatsapp({
      titulo: tituloPreliminar ?? '',
      fecha: fechaPreliminar ?? '',
      sectores: sectoresPreliminar ?? [],
      totales: totalesPreliminar,
    }) : '',
    [tituloPreliminar, fechaPreliminar, sectoresPreliminar, totalesPreliminar],
  );

  const textoFinal = vista === 'preliminar' ? textoPreliminar : resultadoDiario.texto;

  const toggleCentro = (centro: string) => {
    setSeleccionados((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(centro)) next.delete(centro);
      else next.add(centro);
      return next;
    });
  };

  const fijo = Boolean(centroFijo || aliadoFijo);
  const controles = vista === 'diario' ? (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.82rem' }}>
          <span className="muted">Jornada:</span>
          <input
            type="date"
            className="input"
            style={{ padding: '.25rem .45rem', fontSize: '.82rem' }}
            value={fechaVe}
            onChange={(e) => { if (e.target.value) setFechaVe(e.target.value); }}
          />
        </label>
        {!fijo && <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '.76rem' }}>Centros:</span>
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccionados(new Set(datosCentros.map((c) => c.centro)))}>Todos</button>
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccionados(new Set())}>Ninguno</button>
        </div>}
      </div>

      {!fijo && <div className="wsp-empresas-grid">
        {datosCentros.map((c) => {
          const checked = setActivo.has(c.centro);
          const act = actMap.get(c.centro) ?? 0;
          return (
            <label key={c.centro} className={`wsp-emp-chip ${checked ? 'checked' : ''}`}>
              <input type="checkbox" checked={checked} onChange={() => toggleCentro(c.centro)} />
              <span>{c.label ?? c.centro}</span>
              <span className="muted" style={{ fontSize: '.72rem' }}>({act} hoy)</span>
            </label>
          );
        })}
      </div>}
    </>
  ) : null;

  const sugerencia = totalesPreliminar && vista === 'diario' && !cargando && !resultadoDiario.hayActividadHoy && setActivo.size > 0 ? (
    <>
      <span>💡 No hay cargas nuevas registradas en la jornada elegida. Puedes enviar el estado consolidado del Reporte Preliminar:</span>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('preliminar')}>
        Ver 📅 Reporte Preliminar
      </button>
    </>
  ) : null;

  return (
    <WhatsappReporteEjecutivoModal
      titulo={fijo ? (aliadoFijo?.nombre ?? centroFijo) + ' · Reporte diario' : vista === 'preliminar' ? 'Cajas de Acopio · Reporte Preliminar' : 'Cajas de Costo · Reporte del día'}
      subtitulo={
        fijo ? 'Movimientos y saldos del período seleccionado.' : vista === 'preliminar'
          ? 'Resumen ejecutivo por sector de Kg disponibles, por cobrar y saldos.'
          : 'Selecciona uno o varios centros para consolidar movimientos, recepciones, aliados y saldos.'
      }
      icono={vista === 'preliminar' ? '📅' : '📲'}
      texto={textoFinal}
      cargando={vista === 'diario' && cargando}
      opciones={fijo ? [OPCIONES_ACOPIO[0]] : OPCIONES_ACOPIO}
      opcionActiva={vista}
      onCambiarOpcion={(id) => setVista(id as typeof vista)}
      controles={controles}
      sugerencia={sugerencia}
      accionHeader={onAbrirConfig && (
        <button type="button" className="btn btn-xs btn-ghost" onClick={onAbrirConfig} title="Configurar horario y probar aviso Push">
          ⚙ Aviso
        </button>
      )}
      onAccionWhatsapp={onAccionWhatsapp}
      onClose={onClose}
    />
  );
}
