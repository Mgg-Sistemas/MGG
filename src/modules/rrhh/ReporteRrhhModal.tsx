/* ============================================================
   MGG · RRHH · «Reporte Dinámico de Recursos Humanos» (04-11-2026)

   Modal interactivo multi-empresa que unifica:
     - Directorio y Personal (ficha, pagos, carga familiar)
     - Histórico Salarial (cambios de sueldo y aumentos)
     - Histórico de Cargos (tabulador salarial)

   Soporta selección de múltiples empresas con casillas, filtros avanzados
   (incluyendo hijos / carga familiar), selección de columnas con presets,
   vista previa en vivo con tarjetas KPI y exportación a Excel, PDF, CSV
   y WhatsApp.
   ============================================================ */

import { CargaEnLinea } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { mensajeError } from '@/shared/lib/errores';
import { useRealtime } from '@/shared/lib/useRealtime';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import type { Personal } from '@/shared/lib/types';
import type { DefinicionEmpresa } from './empresa';
import type { CambioSueldoRegistro, FamiliarPersonal } from './personal.repository';
import type { HistorialTabulador } from './tabulador';
import { cargarDatosReporteRrhh } from './reporteRrhh.repository';
import { SelectorColumnasRrhh } from './SelectorColumnasRrhh';
import { SeleccionarNominaAbonos } from './SeleccionarNominaAbonos';
import { listNominas } from './nomina.repository';
import {
  AMBITOS_RRHH,
  CAMPOS_DEFAULT_RRHH,
  CAMPOS_REPORTE_RRHH,
  MODOS_AGRUPACION_RRHH,
  calcularResumenRrhh,
  filtrarFilasRrhh,
  normalizarCargaMasivaNominaRrhh,
  normalizarHistoricoCargosRrhh,
  normalizarHistoricoSalarialRrhh,
  normalizarPersonalRrhh,
  obtenerMetricasFichaRrhh,
  procesarFilasReporteRrhh,
  resolverAgrupacionRrhh,
  textoInfoTasaRrhh,
  type AmbitoRrhh,
  type FilaReporteRrhh,
  type FiltrosRrhh,
  type ModoAgrupacionRrhh,
} from './reporteRrhhDinamico';
import {
  descargarRrhhCsv,
  descargarRrhhExcel,
  descargarRrhhPdf,
  descargarRrhhTxt,
  textoCeldaRrhh,
  type OpcionesExportacionRrhh,
} from './exportarRrhhDinamico';
import {
  OFICINAS_BANCARIAS,
  PARAMETROS_CARGA_MASIVA_DEFAULT,
  TIPOS_CONTRATO_BANCO,
  TIPOS_CUENTA_BANCO,
  TIPOS_NOMINA_BANCO,
  TIPOS_SOLICITUD_BANCO,
  leerFichaBancaria,
  type ParametrosCargaMasivaNomina,
} from './cargaMasivaNomina';
import { textoWhatsappRrhh } from './whatsappRrhh';

const CLAVE_PREFS_RRHH = 'mgg.rrhh.reporte_dinamico.v1';

interface PrefsUsuario {
  agrupacion: ModoAgrupacionRrhh;
  columnasPorAmbito?: Partial<Record<AmbitoRrhh, string[]>>;
  orientacion: 'auto' | 'vertical' | 'horizontal';
}

function leerPrefs(): PrefsUsuario {
  const def: PrefsUsuario = {
    agrupacion: 'departamento',
    orientacion: 'auto',
  };
  try {
    const raw = localStorage.getItem(CLAVE_PREFS_RRHH);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<PrefsUsuario>;
    return {
      agrupacion: MODOS_AGRUPACION_RRHH.some((m) => m.id === parsed.agrupacion)
        ? (parsed.agrupacion as ModoAgrupacionRrhh)
        : def.agrupacion,
      columnasPorAmbito: parsed.columnasPorAmbito || {},
      orientacion: parsed.orientacion || 'auto',
    };
  } catch {
    return def;
  }
}

function guardarPrefs(p: PrefsUsuario): void {
  try {
    localStorage.setItem(CLAVE_PREFS_RRHH, JSON.stringify(p));
  } catch {
    /* opcional */
  }
}

interface Props {
  actor?: string;
  empresaInicial?: string;
  ambitoInicial?: AmbitoRrhh;
  personalInicial?: Personal[];
  onClose: () => void;
}

export function ReporteRrhhModal({ actor, empresaInicial, ambitoInicial = 'personal', personalInicial, onClose }: Props) {
  const prefs = useMemo(() => leerPrefs(), []);

  // Estados de control
  const [ambito, setAmbito] = useState<AmbitoRrhh>(ambitoInicial);
  const [agrupacion, setAgrupacion] = useState<ModoAgrupacionRrhh>(prefs.agrupacion);
  const [orientacion, setOrientacion] = useState<'auto' | 'vertical' | 'horizontal'>(prefs.orientacion);

  // Multi-empresa (checks)
  const [empresas, setEmpresas] = useState<DefinicionEmpresa[]>([]);
  const claveSeleccion = actor ? JSON.stringify(['rrhh-empresas', actor, empresaInicial, ambitoInicial]) : '';
  const [empresasSel, setEmpresasSel] = useState<string[]>(() => {
    try {
      const previa = claveSeleccion && JSON.parse(sessionStorage.getItem(claveSeleccion) || 'null');
      if (Array.isArray(previa) && previa.length && previa.every(x => typeof x === 'string')) return previa;
    } catch { /* Puede estar deshabilitado el almacenamiento de la pestaña. */ }
    return [empresaInicial || 'MGG'];
  });
  useEffect(() => {
    if (!claveSeleccion || !empresas.length) return;
    const validas = empresasSel.filter(k => empresas.some(e => e.key === k));
    if (validas.length !== empresasSel.length) {
      setEmpresasSel(validas.length ? validas : [empresas[0].key]);
      return;
    }
    try { sessionStorage.setItem(claveSeleccion, JSON.stringify(validas)); } catch { /* Solo en memoria. */ }
  }, [empresasSel, empresas, claveSeleccion]);

  // Filtro de Hijos / Carga Familiar
  const [filtroHijos, setFiltroHijos] = useState<'todos' | 'con_hijos' | 'sin_hijos'>('todos');
  const [soloConBinance, setSoloConBinance] = useState<boolean>(ambitoInicial === 'datos_binance');

  // Filtros generales
  const [textoBusqueda, setTextoBusqueda] = useState('');
  const [verAbonos, setVerAbonos] = useState(false);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [estadoSel, setEstadoSel] = useState<'todos' | 'activo' | 'inactivo'>(
    ambitoInicial === 'carga_masiva_nomina' ? 'activo' : 'todos',
  );

  // Parámetros bancarios para Carga Masiva - Nómina (Moneda Nacional)
  const [paramsCargaMasiva, setParamsCargaMasiva] = useState<Required<ParametrosCargaMasivaNomina>>(
    () => ({ ...PARAMETROS_CARGA_MASIVA_DEFAULT }),
  );

  // Columnas activas
  const [columnasSel, setColumnasSel] = useState<string[]>(() => {
    return prefs.columnasPorAmbito?.[ambitoInicial] || CAMPOS_DEFAULT_RRHH[ambitoInicial][prefs.agrupacion];
  });

  // Datos en memoria
  const [cargando, setCargando] = useState(true);
  const [generando, setGenerando] = useState<'excel' | 'pdf' | 'csv' | null>(null);
  const [mostrarWhatsapp, setMostrarWhatsapp] = useState(false);
  const [personal, setPersonal] = useState<Personal[]>(personalInicial ?? []);
  const [cambiosSueldo, setCambiosSueldo] = useState<CambioSueldoRegistro[]>([]);
  const [historialTabulador, setHistorialTabulador] = useState<HistorialTabulador[]>([]);
  const [mapaFamilia, setMapaFamilia] = useState<Map<string, FamiliarPersonal[]>>(new Map());
  const [mapaEmpresas, setMapaEmpresas] = useState<Map<string, DefinicionEmpresa>>(new Map());
  const [tasaBcv, setTasaBcv] = useState(1);
  const [tasaInfo, setTasaInfo] = useState<{ fecha: string | null; disponible: boolean; esDelDia: boolean }>({
    fecha: null,
    disponible: false,
    esDelDia: false,
  });
  const [recarga, setRecarga] = useState(0);

  // Carga de datos de Supabase
  const claveCarga = `${ambito}|${[...empresasSel].sort().join(',')}|${desde}|${hasta}`;
  const ultimaCarga = useRef('');

  useEffect(() => {
    let cancelado = false;
    async function cargar() {
      if (ultimaCarga.current !== claveCarga) setCargando(true);
      try {
        const datos = await cargarDatosReporteRrhh({
          ambito,
          empresasSel: empresasSel.length ? empresasSel : undefined,
          desde: desde || undefined,
          hasta: hasta || undefined,
        });

        if (!cancelado) {
          setEmpresas(datos.empresas);
          setMapaEmpresas(datos.mapaEmpresas);
          setPersonal(datos.personal);
          setMapaFamilia(datos.mapaFamilia);
          setCambiosSueldo(datos.cambiosSueldo);
          setHistorialTabulador(datos.historialTabulador);
          setTasaBcv(datos.tasaBcv);
          setTasaInfo({
            fecha: datos.tasaFecha,
            disponible: datos.tasaDisponible,
            esDelDia: datos.tasaEsDelDia,
          });
          ultimaCarga.current = claveCarga;
        }
      } catch (err) {
        if (!cancelado) { setPersonal([]); toast(mensajeError(err, 'No se pudieron cargar los datos de RRHH'), 'error'); }
      } finally {
        if (!cancelado) setCargando(false);
      }
    }
    void cargar();
    return () => {
      cancelado = true;
    };
  }, [claveCarga, recarga]);

  // Recarga silenciosa en tiempo real
  const recargarEnVivo = useCallback(() => setRecarga((n) => n + 1), []);
  useRealtime(['personal', 'personal_sueldos', 'personal_carga_familiar', 'tabulador_cargos_historial'], recargarEnVivo);

  // Al cambiar de ámbito o modo, actualizar las columnas por defecto si el usuario no tiene guardadas
  const cambiarAmbito = (nuevo: AmbitoRrhh) => {
    setAmbito(nuevo);
    if (nuevo === 'carga_masiva_nomina' || nuevo === 'datos_binance') {
      setAgrupacion('detallado');
      setEstadoSel('activo');
    }
    if (nuevo === 'datos_binance') setSoloConBinance(true);
    const modoEf = nuevo === 'carga_masiva_nomina' || nuevo === 'datos_binance' ? 'detallado' : agrupacion;
    const cols = prefs.columnasPorAmbito?.[nuevo] || CAMPOS_DEFAULT_RRHH[nuevo][modoEf];
    setColumnasSel(cols);
  };

  const cambiarAgrupacion = (nuevoModo: ModoAgrupacionRrhh) => {
    setAgrupacion(nuevoModo);
    const cols = CAMPOS_DEFAULT_RRHH[ambito][nuevoModo];
    setColumnasSel(cols);
    guardarPrefs({ ...prefs, agrupacion: nuevoModo });
  };

  // Toggle de columnas individuales
  const toggleColumna = (clave: string) => {
    setColumnasSel((prev) => {
      const next = prev.includes(clave) ? prev.filter((k) => k !== clave) : [...prev, clave];
      guardarPrefs({
        ...prefs,
        columnasPorAmbito: {
          ...prefs.columnasPorAmbito,
          [ambito]: next,
        },
      });
      return next;
    });
  };

  const marcarTodasColumnas = () => {
    const todas = CAMPOS_REPORTE_RRHH.filter((c) => c.ambitos.includes(ambito)).map((c) => c.clave);
    setColumnasSel(todas);
  };

  const restaurarColumnasDefault = () => {
    const cols = CAMPOS_DEFAULT_RRHH[ambito][agrupacion];
    setColumnasSel(cols);
  };

  // Toggle de multi-empresa
  const toggleEmpresa = (codigo: string) => {
    setEmpresasSel((prev) => {
      if (prev.includes(codigo)) {
        return prev.length === 1 ? prev : prev.filter((c) => c !== codigo);
      }
      return [...prev, codigo];
    });
  };

  const seleccionarTodasEmpresas = () => {
    setEmpresasSel(empresas.map((e) => e.key));
  };

  const seleccionarSoloActual = () => {
    if (empresaInicial) setEmpresasSel([empresaInicial]);
  };

  // Normalización según ámbito
  const filasDetalle = useMemo<FilaReporteRrhh[]>(() => {
    if (ambito === 'carga_masiva_nomina') {
      return normalizarCargaMasivaNominaRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia, paramsCargaMasiva);
    }
    if (ambito === 'datos_binance') {
      return normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia).map((f) => ({
        ...f,
        ambito: 'datos_binance',
      }));
    }
    if (ambito === 'historico_salarial') {
      return normalizarHistoricoSalarialRrhh(cambiosSueldo, personal, mapaEmpresas, tasaBcv, mapaFamilia);
    }
    if (ambito === 'historico_cargos') {
      return normalizarHistoricoCargosRrhh(historialTabulador, personal, tasaBcv);
    }
    return normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
  }, [ambito, personal, cambiosSueldo, historialTabulador, mapaEmpresas, tasaBcv, mapaFamilia, paramsCargaMasiva]);

  // Filtros aplicados
  const filtros: FiltrosRrhh = useMemo(
    () => ({
      empresasSel: empresasSel.length ? empresasSel : undefined,
      filtroHijos,
      estadosSel: estadoSel === 'todos' ? undefined : [estadoSel],
      texto: textoBusqueda,
      desde: desde || undefined,
      hasta: hasta || undefined,
      soloConBinance: ambito === 'datos_binance' ? soloConBinance : undefined,
      buscarCuentas: ambito === 'personal',
    }),
    [empresasSel, filtroHijos, estadoSel, textoBusqueda, desde, hasta, ambito, soloConBinance],
  );

  const filasFiltradas = useMemo(() => filtrarFilasRrhh(filasDetalle, filtros), [filasDetalle, filtros]);

  // Agrupación
  const agrupacionEfectiva = resolverAgrupacionRrhh(ambito, agrupacion, columnasSel);
  const detalleBancario = ambito === 'personal' &&
    resolverAgrupacionRrhh(ambito, 'departamento', columnasSel) === 'detallado';
  const cargarPeriodosAbonos = useCallback(async () => {
    const claves = empresasSel.length ? empresasSel : empresas.map(empresa => empresa.key);
    const listas = await Promise.all(claves.map(empresa => listNominas(empresa)));
    return listas.flat().sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [empresasSel, empresas]);
  const filasProcesadas = useMemo(
    () => procesarFilasReporteRrhh(filasFiltradas, agrupacionEfectiva, tasaBcv, paramsCargaMasiva.correlativoInicio),
    [filasFiltradas, agrupacionEfectiva, tasaBcv, paramsCargaMasiva.correlativoInicio],
  );

  // Resumen ejecutivo / KPIs
  const resumen = useMemo(
    () => calcularResumenRrhh(filasFiltradas, tasaBcv, empresas),
    [filasFiltradas, tasaBcv, empresas],
  );

  const metricasKpi = useMemo(
    () => obtenerMetricasFichaRrhh(resumen, ambito, columnasSel, paramsCargaMasiva),
    [resumen, ambito, columnasSel, paramsCargaMasiva],
  );

  const tasaTexto = useMemo(
    () => textoInfoTasaRrhh(tasaBcv, tasaInfo.fecha, tasaInfo.disponible, tasaInfo.esDelDia),
    [tasaBcv, tasaInfo],
  );
  const avisoTasa = tasaTexto.startsWith('AVISO');

  const columnasDisponibles = useMemo(
    () => CAMPOS_REPORTE_RRHH.filter((c) => c.ambitos.includes(ambito)),
    [ambito],
  );

  const empresasTexto = useMemo(() => {
    if (empresasSel.length === empresas.length) return 'Todas las empresas';
    return empresasSel
      .map((k) => empresas.find((e) => e.key === k)?.label || k)
      .join(', ');
  }, [empresasSel, empresas]);

  // Parámetros para exportar
  const paramsExport: OpcionesExportacionRrhh = useMemo(
    () => ({
      ambito,
      agrupacion: agrupacionEfectiva,
      columnasClaves: columnasSel,
      empresasTexto,
      resumen,
      filas: filasProcesadas,
      orientacion,
      desde: desde || undefined,
      hasta: hasta || undefined,
      tasaBcvTexto: ambito === 'datos_binance' ? undefined : tasaTexto,
      paramsCargaMasiva,
    }),
    [ambito, agrupacionEfectiva, columnasSel, empresasTexto, resumen, filasProcesadas, orientacion, desde, hasta, tasaTexto, paramsCargaMasiva],
  );

  const textoWa = useMemo(
    () =>
      textoWhatsappRrhh({
        ambito,
        agrupacion: agrupacionEfectiva,
        empresasTexto,
        resumen,
        filas: filasProcesadas,
        desde: desde || undefined,
        hasta: hasta || undefined,
      }),
    [ambito, agrupacionEfectiva, empresasTexto, resumen, filasProcesadas, desde, hasta],
  );

  // Disparadores de descarga
  const handleExportarExcel = async () => {
    setGenerando('excel');
    try {
      await descargarRrhhExcel(paramsExport);
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar el Excel'), 'error');
    } finally {
      setGenerando(null);
    }
  };

  const handleExportarPdf = async () => {
    setGenerando('pdf');
    try {
      await descargarRrhhPdf(paramsExport);
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar el PDF'), 'error');
    } finally {
      setGenerando(null);
    }
  };

  const handleExportarCsv = () => {
    try {
      descargarRrhhCsv(paramsExport);
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar el CSV'), 'error');
    }
  };

  const handleExportarTxt = () => {
    try {
      descargarRrhhTxt(paramsExport);
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar el TXT'), 'error');
    }
  };

  return (<>
    <Modal
      title="📊 Reporte Dinámico de Recursos Humanos"
      size="xl"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
          <div style={{ fontSize: '.82rem', color: 'var(--muted)' }}>
            {cargando ? <CargaEnLinea etiqueta={"Cargando datos..."} /> : `${filasFiltradas.length} colaboradores coincidentes (${filasProcesadas.length} filas en reporte)`}
          </div>
          <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" onClick={onClose} disabled={!!generando}>
              Cerrar
            </button>
            <button
              type="button"
              className={`btn ${mostrarWhatsapp ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                setMostrarWhatsapp((prev) => {
                  const next = !prev;
                  if (next) {
                    setTimeout(() => {
                      document.getElementById('panel-whatsapp-rrhh')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }, 50);
                  }
                  return next;
                });
              }}
              disabled={cargando || !filasProcesadas.length}
              title={mostrarWhatsapp ? 'Ocultar panel de WhatsApp' : 'Ver y compartir resumen estructurado por WhatsApp'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}
            >
              <span>💬</span> {mostrarWhatsapp ? 'Ocultar WhatsApp' : 'WhatsApp'}
            </button>
            <button className="btn btn-ghost" onClick={handleExportarTxt} disabled={cargando || !filasProcesadas.length}>
              📝 TXT
            </button>
            <button className="btn btn-ghost" onClick={handleExportarCsv} disabled={cargando || !filasProcesadas.length}>
              📋 CSV
            </button>
            {ambito === 'personal' && (
              <button type="button" className="btn btn-ghost" onClick={() => setVerAbonos(true)}
                disabled={cargando || ultimaCarga.current !== claveCarga || !!generando || !filasFiltradas.length}>
                CSV bancario
              </button>
            )}
            <button className="btn btn-ghost" onClick={handleExportarExcel} disabled={cargando || !!generando || !filasProcesadas.length}>
              {generando === 'excel' ? 'Generando...' : '📊 Excel'}
            </button>
            <select
              className="select"
              value={orientacion}
              onChange={(e) => setOrientacion(e.target.value as 'auto' | 'vertical' | 'horizontal')}
              title="Orientación del PDF"
              style={{ fontSize: '.78rem', height: '32px', padding: '0 .4rem' }}
            >
              <option value="auto">PDF: Auto</option>
              <option value="horizontal">PDF: Horizontal</option>
              <option value="vertical">PDF: Vertical</option>
            </select>
            <button className="btn btn-primary" onClick={handleExportarPdf} disabled={cargando || !!generando || !filasProcesadas.length}>
              {generando === 'pdf' ? 'Generando...' : '📄 PDF para imprimir'}
            </button>
          </div>
        </div>
      }
    >
      {/* 1. Selector de Ámbito / Vertiente */}
      <div style={{ display: 'flex', gap: '.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '.75rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {AMBITOS_RRHH.map((a) => {
          const sel = ambito === a.id;
          return (
            <button
              key={a.id}
              type="button"
              className={`btn ${sel ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => cambiarAmbito(a.id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.88rem' }}
            >
              <span>{a.icon}</span>
              <strong>{a.label}</strong>
            </button>
          );
        })}
      </div>

      {/* 2. Selector Multi-Empresa con Casillas (Checks) */}
      <div style={{ background: 'var(--card-bg, #1a1e24)', padding: '.75rem 1rem', borderRadius: 'var(--radius, 8px)', marginBottom: '1rem', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.5rem', flexWrap: 'wrap', gap: '.5rem' }}>
          <div style={{ fontSize: '.85rem', fontWeight: 600 }}>
            🏢 Empresas / Nóminas incluidas en el reporte:
          </div>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={seleccionarTodasEmpresas} style={{ fontSize: '.75rem' }}>
              ✓ Todas
            </button>
            {empresaInicial && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={seleccionarSoloActual} style={{ fontSize: '.75rem' }}>
                Solo {empresaInicial}
              </button>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {empresas.map((e) => {
            const checked = empresasSel.includes(e.key);
            return (
              <label
                key={e.key}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '.35rem',
                  fontSize: '.82rem',
                  cursor: 'pointer',
                  padding: '.25rem .5rem',
                  borderRadius: '4px',
                  background: checked ? 'rgba(255, 138, 0, 0.15)' : 'transparent',
                  border: checked ? '1px solid var(--primary)' : '1px solid transparent',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleEmpresa(e.key)}
                />
                <span>{e.icono || '🏢'} <strong>{e.label}</strong></span>
              </label>
            );
          })}
        </div>
      </div>

      {empresasSel.length === 0 && (
        <div style={{ padding: '.5rem .75rem', borderRadius: '6px', background: 'rgba(243, 156, 18, 0.12)', border: '1px solid rgba(243, 156, 18, 0.3)', color: 'var(--warning)', fontSize: '.8rem', marginBottom: '.75rem' }}>
          ⚠️ Ninguna empresa marcada en las casillas. Marque al menos una empresa arriba para ver colaboradores.
        </div>
      )}
      {columnasSel.length === 0 && (
        <div style={{ padding: '.5rem .75rem', borderRadius: '6px', background: 'rgba(52, 152, 219, 0.12)', border: '1px solid rgba(52, 152, 219, 0.3)', color: 'var(--info)', fontSize: '.8rem', marginBottom: '.75rem' }}>
          ℹ️ Ninguna columna marcada. Marque las casillas de columnas para visualizar y exportar información.
        </div>
      )}

      {/* 3. Filtros y Dimensiones */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '.75rem', marginBottom: '1rem' }}>
        {/* Agrupación */}
        {ambito !== 'carga_masiva_nomina' && ambito !== 'datos_binance' && (
          <div>
            <label style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.3rem' }}>
              AGRUPAR POR
            </label>
            <select
              className="select"
              aria-label="Agrupar por"
              value={agrupacionEfectiva}
              disabled={detalleBancario}
              onChange={(e) => cambiarAgrupacion(e.target.value as ModoAgrupacionRrhh)}
              style={{ width: '100%' }}
            >
              {MODOS_AGRUPACION_RRHH.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.icon} {m.label}
                </option>
              ))}
            </select>
            {detalleBancario && <small className="muted">Los datos bancarios se muestran por trabajador.</small>}
          </div>
        )}

        {/* Filtro Hijos / Carga Familiar (Requerimiento Crítico) */}
        <div>
          <label style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.3rem' }}>
            👶 HIJOS / CARGA FAMILIAR
          </label>
          <div style={{ display: 'flex', gap: '.3rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${filtroHijos === 'todos' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFiltroHijos('todos')}
              style={{ flex: 1, fontSize: '.75rem' }}
            >
              Todos ({resumen.totalPersonas})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filtroHijos === 'con_hijos' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFiltroHijos('con_hijos')}
              style={{ flex: 1, fontSize: '.75rem' }}
              title="Solo colaboradores que tienen hijos registrados"
            >
              Con Hijos ({resumen.conHijos})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filtroHijos === 'sin_hijos' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFiltroHijos('sin_hijos')}
              style={{ flex: 1, fontSize: '.75rem' }}
              title="Colaboradores sin hijos"
            >
              Sin Hijos ({resumen.sinHijos})
            </button>
          </div>
        </div>

        {/* Estado activo/inactivo */}
        <div>
          <label style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.3rem' }}>
            ESTADO DEL PERSONAL
          </label>
          <select
            className="select"
            value={estadoSel}
            onChange={(e) => setEstadoSel(e.target.value as 'todos' | 'activo' | 'inactivo')}
            style={{ width: '100%' }}
          >
            <option value="todos">Todos (Activos e Inactivos)</option>
            <option value="activo">Solo Personal Activo</option>
            <option value="inactivo">Solo Personal Inactivo / Bajas</option>
          </select>
        </div>

        {/* Búsqueda rápida */}
        <div>
          <label style={{ display: 'block', fontSize: '.78rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.3rem' }}>
            BÚSQUEDA RÁPIDA
          </label>
          <input
            className="input"
            aria-label="Búsqueda rápida"
            placeholder={ambito === 'personal' ? 'Buscar nombre, cédula, banco o cuenta…' : 'Buscar nombre, cédula, RIF, cargo…'}
            value={textoBusqueda}
            onChange={(e) => setTextoBusqueda(e.target.value)}
            style={{ width: '100%' }}
          />
        </div>
      </div>

      {/* Filtro exclusivo de Datos Binance */}
      {ambito === 'datos_binance' && (
        <div
          style={{
            background: 'var(--card-bg, #1a1e24)',
            padding: '.65rem .9rem',
            borderRadius: 'var(--radius, 8px)',
            marginBottom: '1rem',
            border: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '.6rem',
          }}
        >
          <span style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--primary)' }}>
            🟡 Impresión exclusiva de Datos Binance · marca abajo las casillas que deseas imprimir (Nombre, Correo, Alias, ID, TRC20)
          </span>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.8rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={soloConBinance} onChange={(e) => setSoloConBinance(e.target.checked)} />
            <span>Solo personal con datos Binance</span>
          </label>
        </div>
      )}

      {/* Parámetros Bancarios de Carga Masiva - Nómina (Moneda Nacional) */}
      {ambito === 'carga_masiva_nomina' && (
        <div
          style={{
            background: 'var(--card-bg, #1a1e24)',
            padding: '.8rem 1rem',
            borderRadius: 'var(--radius, 8px)',
            marginBottom: '1rem',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ fontSize: '.82rem', fontWeight: 700, marginBottom: '.6rem', color: 'var(--primary)' }}>
            🏦 Parámetros de Códigos y Correlativos · Carga Masiva (Moneda Nacional · Banco 0163)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '.65rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                CORRELATIVO INICIAL
              </label>
              <input
                className="input"
                type="number"
                min={1}
                value={paramsCargaMasiva.correlativoInicio}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({
                    ...p,
                    correlativoInicio: Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                  }))
                }
                style={{ width: '100%' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                SUELDO BÁSICO EN BS
              </label>
              <select
                className="select"
                value={String(paramsCargaMasiva.porcentajeSueldoBs)}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({ ...p, porcentajeSueldoBs: Number(e.target.value) || 0.2 }))
                }
                style={{ width: '100%' }}
              >
                <option value="0.2">20 % Nómina en Bs (Oficial)</option>
                <option value="0.8">80 % Sueldo en Bs</option>
                <option value="1">100 % Sueldo Completo en Bs</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                TIPO DE CUENTA
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.tipoCuenta}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({ ...p, tipoCuenta: e.target.value as 'CCVI' | 'VI01' }))
                }
                style={{ width: '100%' }}
              >
                {TIPOS_CUENTA_BANCO.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                OFICINA PRINCIPAL
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.oficinaPrincipal}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({
                    ...p,
                    oficinaPrincipal: e.target.value,
                    oficinaSecundaria: p.oficinaSecundaria === p.oficinaPrincipal ? e.target.value : p.oficinaSecundaria,
                  }))
                }
                style={{ width: '100%' }}
              >
                {OFICINAS_BANCARIAS.map((o) => (
                  <option key={o.codigo} value={o.codigo}>
                    {o.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                OFICINA SECUNDARIA
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.oficinaSecundaria}
                onChange={(e) => setParamsCargaMasiva((p) => ({ ...p, oficinaSecundaria: e.target.value }))}
                style={{ width: '100%' }}
              >
                {OFICINAS_BANCARIAS.map((o) => (
                  <option key={o.codigo} value={o.codigo}>
                    {o.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                TIPO DE NÓMINA
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.tipoNomina}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({ ...p, tipoNomina: e.target.value as 'W' | 'B' | 'M' | 'S' | 'Y' }))
                }
                style={{ width: '100%' }}
              >
                {TIPOS_NOMINA_BANCO.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                TIPO DE CONTRATO
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.tipoContrato}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({ ...p, tipoContrato: e.target.value as '1' | '2' }))
                }
                style={{ width: '100%' }}
              >
                {TIPOS_CONTRATO_BANCO.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.73rem', fontWeight: 600, color: 'var(--muted)', marginBottom: '.25rem' }}>
                SOLICITUD (I / M / D)
              </label>
              <select
                className="select"
                value={paramsCargaMasiva.tipoSolicitud}
                onChange={(e) =>
                  setParamsCargaMasiva((p) => ({ ...p, tipoSolicitud: e.target.value as 'I' | 'M' | 'D' }))
                }
                style={{ width: '100%' }}
              >
                {TIPOS_SOLICITUD_BANCO.map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ marginTop: '.55rem', fontSize: '.76rem', color: 'var(--muted)' }}>
            💡 Toma automáticamente los datos desglosados del registro de personal (calle/avenida, casa/edificio, piso, N°/apto, parroquia, teléfono local, cuenta nómina 20 dígitos y códigos bancarios). El botón <strong>📝 TXT</strong> genera el formato resumen de la <strong>Hoja1</strong> (<code>Banco+Correlativo · Cédula · Cuenta 20 díg. · Monto Bs 15 díg.</code>).
          </div>
        </div>
      )}

      {/* Rango de fechas para históricos */}
      {(ambito === 'historico_salarial' || ambito === 'historico_cargos') && (
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: '.82rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
            <span className="muted">Desde:</span>
            <input className="input" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label style={{ fontSize: '.82rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
            <span className="muted">Hasta:</span>
            <input className="input" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          {(desde || hasta) && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setDesde(''); setHasta(''); }}>
              Limpiar fechas
            </button>
          )}
        </div>
      )}

      {/* 4. Selector de Columnas (Casillas con checks) */}
      <div style={{ marginBottom: '1.2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '.82rem', fontWeight: 600, color: 'var(--muted)' }}>
            COLUMNAS INCLUIDAS ({columnasSel.length} de {columnasDisponibles.length}):
          </div>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={restaurarColumnasDefault} style={{ fontSize: '.72rem' }}>
              Por Defecto
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={marcarTodasColumnas} style={{ fontSize: '.72rem' }}>
              Marcar Todas
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setColumnasSel([])} style={{ fontSize: '.72rem' }}>
              Limpiar
            </button>
          </div>
        </div>
        <SelectorColumnasRrhh
          key={ambito}
          columnas={columnasDisponibles}
          seleccionadas={columnasSel}
          alternar={toggleColumna}
        />
      </div>

      {/* 5. Tarjetas KPI Ejecutivas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.6rem', marginBottom: '1.2rem' }}>
        {metricasKpi.map((k) => (
          <div
            key={k.clave}
            style={{
              padding: '.6rem .75rem',
              borderRadius: '6px',
              borderLeft: `4px solid ${k.colorCss}`,
              background: 'var(--card-bg, #1e2229)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ fontSize: '.7rem', fontWeight: 700, color: k.colorCss, textTransform: 'uppercase' }}>
              {k.etiqueta}
            </div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, margin: '.2rem 0' }}>
              {k.valor}
            </div>
            {k.sub && (
              <div style={{ fontSize: '.72rem', color: 'var(--muted)' }}>
                {k.sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {!cargando && ambito !== 'datos_binance' && (
        <div
          style={{
            marginTop: '-.5rem',
            marginBottom: '1.2rem',
            padding: '.5rem .75rem',
            borderRadius: '6px',
            border: `1px solid ${avisoTasa ? 'rgba(243, 156, 18, 0.3)' : 'var(--border)'}`,
            background: avisoTasa ? 'rgba(243, 156, 18, 0.12)' : 'var(--card-bg, #1e2229)',
            color: avisoTasa ? 'var(--warning)' : 'var(--muted)',
            fontSize: '.8rem',
          }}
        >
          💱 {tasaTexto}
        </div>
      )}

      {/* Panel colapsable de WhatsApp (se muestra u oculta tras presionar el botón) */}
      {mostrarWhatsapp && (
        <div
          id="panel-whatsapp-rrhh"
          className="card"
          style={{
            marginBottom: '1rem',
            background: 'var(--surface-3, #1e293b)',
            border: '1px solid var(--success, #25D366)',
            padding: '.85rem',
            borderRadius: '8px',
            boxShadow: 'var(--shadow-md, 0 4px 12px rgba(0,0,0,0.2))',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.6rem' }}>
            <strong style={{ fontSize: '.9rem', display: 'flex', alignItems: 'center', gap: '.45rem', color: 'var(--success, #25D366)' }}>
              <span>💬</span> Resumen estructurado para WhatsApp ({AMBITOS_RRHH.find((a) => a.id === ambito)?.label ?? 'Reporte'})
            </strong>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setMostrarWhatsapp(false)}
              style={{ fontSize: '.78rem' }}
            >
              ✕ Ocultar
            </button>
          </div>
          <CompartirWhatsapp texto={textoWa} />
        </div>
      )}

      {/* 6. Vista Previa en Vivo (Muestra de las 5 primeras filas) */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem' }}>
          <div style={{ fontSize: '.82rem', fontWeight: 600 }}>
            👁 Vista previa en vivo ({filasProcesadas.length} filas):
          </div>
          <div style={{ fontSize: '.75rem', color: 'var(--muted)' }}>
            Mostrando las 5 primeras filas de la selección
          </div>
        </div>

        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: '6px' }}>
          <table className="table" style={{ margin: 0, fontSize: '.78rem' }}>
            <thead>
              <tr style={{ background: 'rgba(255, 138, 0, 0.1)' }}>
                <th style={{ width: '35px', textAlign: 'center' }}>#</th>
                {columnasDisponibles
                  .filter((c) => columnasSel.includes(c.clave))
                  .map((c) => (
                    <th key={c.clave} style={{ textAlign: c.alineacion }}>
                      {c.etiqueta}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {filasProcesadas.length === 0 ? (
                <tr>
                  <td colSpan={columnasSel.length + 1} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--muted)' }}>
                    No se encontraron colaboradores o registros con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filasProcesadas.slice(0, 5).map((fila, idx) => (
                  <tr key={fila.id || idx}>
                    <td style={{ textAlign: 'center', color: 'var(--muted)' }}>{idx + 1}</td>
                    {columnasDisponibles
                      .filter((c) => columnasSel.includes(c.clave))
                      .map((c) => (
                        <td key={c.clave} style={{ textAlign: c.alineacion }}>
                          {textoCeldaRrhh(fila, c.clave)}
                        </td>
                      ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
    {verAbonos && <SeleccionarNominaAbonos
      empresaBase="MGG"
      empresasSeleccionadas={empresasSel}
      cargarPeriodos={cargarPeriodosAbonos}
      personas={personal.filter(persona => filasFiltradas.some(fila => fila.id === persona.id)).map(p => p.empresa ? p : { ...p, empresa: 'MGG' })}
      cuentaNomina={persona => leerFichaBancaria(persona.datos_pago).cuenta_nomina}
      sueldos100Bs={new Map(filasFiltradas.map(fila => [fila.id, fila.sueldoBs]))}
      onClose={() => setVerAbonos(false)}
    />}
    </>
  );
}

