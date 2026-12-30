import { CargaEnLinea, CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { BotonPapeleraRegistros, EnviarRegistroPapelera } from '@/shared/ui/PapeleraRegistros';
import { FechaVe } from '@/shared/ui/FechaVe';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { money, date, dateTime, hoyISO } from '@/shared/lib/format';
import { useRealtime } from '@/shared/lib/useRealtime';
import { previewFileUrl } from '@/shared/lib/reportPreview';
import type { Personal, NominaRenglon } from '@/shared/lib/types';
import {
  listPersonal, crearPersonal, actualizarPersonal, setPersonalActivo, eliminarPersonal,
  subirFotoCarnet, resolverUrlFotoCarnet, digitosCedula, listHistorialSueldo, listCambiosSueldo, registrarSueldoHistorico, eliminarSueldoHistorico,
  listDocumentosPersonal, listDocumentosDeTodos, subirDocumentoPersonal,
  urlDocumentoPersonal, archivarDocumentoPersonal, papeleraDocumentosPersonal, renombrarDocumentoPersonal,
  type PersonalInput, type CambioSueldoRegistro, type DocumentoPersonal,
} from './personal.repository';
import {
  TIPOS_DOCUMENTO_PERSONAL, documentacionCompleta, megas, resumenDocumentos,
  validarArchivoDocumento, type TipoDocumentoPersonal,
  MAX_DOCUMENTOS_OTROS, MIN_ETIQUETA, TIPO_OTRO, errorEtiquetaDocumento,
  iconoDocumento, tituloDocumento,
} from './documentosPersonal';
import { EMPRESA_POR_DEFECTO, definicionEmpresa, destinosDeTransferencia, type DefinicionEmpresa, type Empresa } from './empresa';
import { esCargoDeChofer } from '@/modules/choferes/choferes';
import { TransferirEmpresaModal } from './EmpresasModal';
import { crearEvento } from './eventos.repository';
import {
  MAX_DETALLE_SALUD, errorCondicionesSalud, renglonesSalud, type RespuestaSalud,
} from './condicionesSalud';
import { DecimalInput } from '@/shared/ui/DecimalInput';
import {
  AGRUPADORES, ESTADOS_CIVILES, GENEROS, GRADOS_INSTRUCCION, GRUPOS_SANGUINEOS, PARENTESCOS, SIN_DATO,
  agruparPersonal, antiguedad, cantidadHijos, filtrarPersonal, labelEstadoCivil, labelGenero,
  etiquetaGradoInstruccion, labelParentesco, numeroFicha, porDepartamento, textoEdad, tieneHijos, gradoMasAlto,
  gradosTextoConCodigo, trabajoAnteriorTexto,
  MIN_FICHA, errorNumeroFicha, normalizarNumeroFicha, ordenarPorFicha, errorCorreo, duenoDeFicha, errorCambioFicha,
  type Agrupador, type EstadoFiltro, type FiltroPersonal, type Genero, type HijosFiltro,
  type Parentesco,
} from './fichaPersonal';
import {
  listCargaFamiliar, listCargaFamiliarDeTodos, agregarFamiliar, actualizarFamiliar, eliminarFamiliar,
  type FamiliarPersonal, type FamiliarInput,
} from './personal.repository';
import { verFichaTecnicaPdf } from './fichaTecnicaPdf';
import { ExportarPersonalModal } from './ExportarPersonalModal';
import { DirectorioFotosModal } from './DirectorioFotosModal';
import { ReporteRrhhModal } from './ReporteRrhhModal';
import type { AmbitoRrhh } from './reporteRrhhDinamico';
import { CARNET_VENCE_POR_DEFECTO, UNIDADES_DURACION, finDeMes, textoVence, venceTras, carnetVencido, type UnidadDuracion } from './carnetVence';
import {
  TIPOS_CAMBIO_SUELDO, huboCambioSueldo, labelTipoCambio, textoVariacion, tipoSugerido,
  validarCambioSueldo, variacionSueldo, type TipoCambioSueldo,
} from './cambioSueldo';
import { listHistoricoPersona } from './nomina.repository';
import { listCargos, listDepartamentos, addCargo, addDepartamento } from './catalogos';
import {
  generarFrenteBlob, generarReversoBlob, descargarFrente, descargarReverso, carnetPdf, type ModoPdfCarnet, type TemaCarnet,
} from './carnetImagen';
import { descargarConstanciaTrabajoPdf } from './constanciaTrabajoPdf';
import {
  armarHistoricoSalarial, cargosDelHistorico, filtrarHistorico, textoPct, textoRangoHistorico,
  type RenglonHistoricoSalarial,
} from './historicoSalarial';
import { verHistoricoSalarialExcel, verHistoricoSalarialPdf } from './historicoSalarialReporte';
import { MOTIVO_HISTORICO_POR_DEFECTO, corrigeSemilla, esRenglonHistorico, esRenglonSemilla, puedeMarcarSueldoActual, semillaDe, sueldoPorAnio, sugerirSueldoAnterior, validarSueldoHistorico, vigenciaSueldoActual } from './sueldoHistorico';
import { CargarSueldosHistoricosModal } from './CargarSueldosHistoricosModal';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { NombreUsuario } from '@/shared/ui/NombreUsuario';
import { infoTipo, leerCuentas, textoCuenta } from './datosBancarios';
import { errorCambioCargo, huboCambioCargo } from './cambiosCargo';
import { HistoricoCargos } from './HistoricoCargos';
import { HistorialCargoModal } from './HistorialCargoModal';
import { DatosBancariosPersona } from './DatosBancariosPersona';
import {
  CIUDADES_BANCO,
  CONDICIONES_INMUEBLE_BANCO,
  ESTADOS_BANCO,
  FICHA_BANCARIA_NUEVA_DEFAULT,
  FICHA_BANCARIA_VACIA,
  FUENTES_INGRESO_BANCO,
  MUNICIPIOS_BANCO,
  OFICINAS_BANCARIAS,
  PAISES_BANCO,
  PARROQUIAS_BANCO,
  PROFESIONES_BANCO,
  REGIONES_BANCO,
  TIPOS_CARGO_BANCO,
  TIPOS_CONTRATO_BANCO,
  TIPOS_CUENTA_BANCO,
  TIPOS_NOMINA_BANCO,
  TIPOS_VIVIENDA_BANCO,
  leerFichaBancaria,
  resumenDireccionFichaBancaria,
  type FichaBancariaPersonal,
} from './cargaMasivaNomina';

const VACIO: PersonalInput = { nombre: '', apellido: '', numero_ficha: '', cedula: '', rif: '', cargo: '', departamento: '', sueldo_base: 0, fecha_ingreso: '', carnet_vence: CARNET_VENCE_POR_DEFECTO, telefono: '', correo: '', contacto_emergencia: '', contacto_emergencia_tlf: '', contacto_emergencia_parentesco: '', genero: '', estado_civil: '', fecha_nacimiento: '', grupo_sanguineo: '', grado_instruccion: '', grados_instruccion: [], titulo_obtenido: '', trabajo_anterior_empresa: '', trabajo_anterior_cargo: '', trabajo_anterior_duracion: '', trabajo_anterior_sueldo: 0, trabajo_anterior_moneda: 'USD', tiene_alergias: null, alergias_detalle: '', tiene_enfermedad: null, enfermedad_detalle: '', nacionalidad: 'VENEZOLANO', direccion: '', foto_url: '', foto_pos_x: 0.5, foto_pos_y: 0.5, foto_zoom: 1, ficha_bancaria: { ...FICHA_BANCARIA_NUEVA_DEFAULT } };

/**
 * La ficha guardada → el formulario.
 *
 * El tipo de retorno es \`Required<PersonalInput>\` A PROPÓSITO: obliga a que
 * estén TODOS los campos. Si mañana se agrega uno al formulario y se olvida
 * acá, el proyecto no compila.
 *
 * Sin esa guarda pasó esto: se agregaron género, estado civil, fecha de
 * nacimiento, grupo sanguíneo, nacionalidad, dirección y parentesco, pero
 * \`editar()\` no los cargaba. Llegaban vacíos al guardar y el dato se BORRABA
 * al editar cualquier otra cosa de la persona.
 */
export function formDePersona(p: Personal, empresa: Empresa): Required<PersonalInput> {
  const fb = leerFichaBancaria(p.datos_pago);
  // La cuenta de transferencia de Datos Bancarios NO es la cuenta nómina.
  // Antes se copiaba sola al abrir la ficha y quedaba guardada; por eso ahora
  // se deja vacía cuando coincide con alguna transferencia. Una cuenta nómina
  // distinta, escrita expresamente en la ficha, se respeta.
  const nominaDigitos = String(fb.cuenta_nomina ?? '').replace(/\D/g, '');
  if (nominaDigitos && leerCuentas(p.datos_pago).some(
    (c) => c.tipo === 'transferencia' && String(c.cuenta ?? '').replace(/\D/g, '') === nominaDigitos,
  )) {
    fb.cuenta_nomina = '';
  }
  return {
    empresa,
    nombre: p.nombre,
    apellido: p.apellido ?? '',
    numero_ficha: p.numero_ficha ?? '',
    cedula: p.cedula ?? '',
    rif: p.rif ?? '',
    cargo: p.cargo ?? '',
    departamento: p.departamento ?? '',
    genero: p.genero ?? '',
    estado_civil: p.estado_civil ?? '',
    fecha_nacimiento: p.fecha_nacimiento ?? '',
    grupo_sanguineo: p.grupo_sanguineo ?? '',
    grado_instruccion: p.grado_instruccion ?? '',
    // La ficha de quien ya existía no tiene casillas: se marca la que dice su
    // grado viejo, así no aparece en blanco al abrirla.
    grados_instruccion: (p.grados_instruccion?.length ? p.grados_instruccion
      : p.grado_instruccion && p.grado_instruccion !== 'ninguno' ? [p.grado_instruccion] : []),
    titulo_obtenido: p.titulo_obtenido ?? '',
    trabajo_anterior_empresa: p.trabajo_anterior_empresa ?? '',
    trabajo_anterior_cargo: p.trabajo_anterior_cargo ?? '',
    trabajo_anterior_duracion: p.trabajo_anterior_duracion ?? '',
    trabajo_anterior_sueldo: Number(p.trabajo_anterior_sueldo) || 0,
    trabajo_anterior_moneda: p.trabajo_anterior_moneda ?? 'USD',
    tiene_alergias: p.tiene_alergias ?? null,
    alergias_detalle: p.alergias_detalle ?? '',
    tiene_enfermedad: p.tiene_enfermedad ?? null,
    enfermedad_detalle: p.enfermedad_detalle ?? '',
    nacionalidad: p.nacionalidad ?? '',
    direccion: p.direccion ?? '',
    contacto_emergencia_parentesco: p.contacto_emergencia_parentesco ?? '',
    sueldo_base: Number(p.sueldo_base) || 0,
    fecha_ingreso: p.fecha_ingreso ?? '',
    carnet_vence: p.carnet_vence ?? '',
    telefono: p.telefono ?? '',
    correo: p.correo ?? '',
    contacto_emergencia: p.contacto_emergencia ?? '',
    contacto_emergencia_tlf: p.contacto_emergencia_tlf ?? '',
    foto_url: p.foto_url ?? '',
    foto_pos_x: p.foto_pos_x == null ? 0.5 : Number(p.foto_pos_x),
    foto_pos_y: p.foto_pos_y == null ? 0.5 : Number(p.foto_pos_y),
    foto_zoom: p.foto_zoom == null ? 1 : Number(p.foto_zoom),
    ficha_bancaria: fb,
  };
}

/** Un familiar mientras se edita el formulario. Sin \`id\` = todavía no está guardado. */
interface FamiliarUI {
  id?: string;
  nombre: string;
  parentesco: Parentesco;
  fechaNacimiento: string;
  genero: '' | Genero;
  observacion: string;
}
const FAMILIAR_VACIO: FamiliarUI = { nombre: '', parentesco: 'hijo', fechaNacimiento: '', genero: '', observacion: '' };

/** Limita la cédula a formato venezolano: prefijo opcional (V/E/J/G/P) + hasta 8 dígitos. */
function sanitizarCedula(v: string): string {
  const limpio = (v || '').toUpperCase().replace(/[^VEJGP0-9]/g, '');
  const letra = /^[VEJGP]/.test(limpio) ? limpio[0] : '';
  const digitos = limpio.replace(/[^0-9]/g, '').slice(0, 8);
  return letra && digitos ? `${letra}-${digitos}` : letra + digitos;
}

/** RIF venezolano: letra + hasta 8 dígitos + dígito verificador (V-12345678-9). */
function sanitizarRif(v: string): string {
  const limpio = (v || '').toUpperCase().replace(/[^VEJGP0-9]/g, '');
  const letra = /^[VEJGP]/.test(limpio) ? limpio[0] : '';
  const digitos = limpio.replace(/[^0-9]/g, '').slice(0, 9);
  if (!letra && !digitos) return '';
  const cuerpo = digitos.slice(0, 8);
  const verificador = digitos.slice(8, 9);
  return [letra || '', cuerpo, verificador].filter(Boolean).join('-');
}

/**
 * Una pregunta de salud: Sí / No / Sin responder, y el detalle cuando la
 * respuesta es «Sí».
 *
 * «Sin responder» es un botón y no la ausencia de los otros dos: hace falta
 * poder VOLVER a dejarlo sin contestar si alguien marcó mal, y hace falta que
 * en pantalla se distinga de un «No». En una emergencia no es lo mismo «no
 * tiene alergias» que «nadie se lo preguntó nunca».
 *
 * El detalle solo aparece con «Sí». Al cambiar la respuesta se limpia solo,
 * porque el detalle viejo seguiría saliendo en el QR del carnet.
 */
function PreguntaSalud({ pregunta, respuesta, onRespuesta, detalle, onDetalle, ayuda }: {
  pregunta: string;
  respuesta: RespuestaSalud;
  onRespuesta: (v: RespuestaSalud) => void;
  detalle: string;
  onDetalle: (v: string) => void;
  ayuda: string;
}) {
  const opciones: { v: RespuestaSalud; label: string }[] = [
    { v: true, label: 'Sí' }, { v: false, label: 'No' }, { v: null, label: 'Sin responder' },
  ];
  return (
    <div style={{ marginBottom: '.7rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '.5rem' }}>
        <strong style={{ fontSize: '.88rem' }}>{pregunta}</strong>
        <div style={{ display: 'flex', gap: '.3rem' }}>
          {opciones.map((o) => (
            <button
              key={String(o.v)} type="button"
              className={`btn btn-sm ${respuesta === o.v ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={respuesta === o.v}
              onClick={() => onRespuesta(o.v)}
            >{o.label}</button>
          ))}
        </div>
      </div>
      {respuesta === true && (
        <div className="form-row" style={{ margin: '.35rem 0 0' }}>
          <input
            className="input" value={detalle} maxLength={MAX_DETALLE_SALUD}
            onChange={(e) => onDetalle(e.target.value)}
            placeholder={ayuda} autoComplete="off"
          />
          <small className="hint muted">{ayuda} · Un «Sí» sin decir a qué no le sirve a quien lo atienda.</small>
        </div>
      )}
    </div>
  );
}

/**
 * Encuadre de la foto del carnet: muestra la imagen dentro de un marco con la MISMA
 * proporción que el carnet (260×300) y deja al usuario ARRASTRARLA para centrar la cara,
 * más un zoom. La posición (0..1) y el zoom se guardan y el carnet los respeta idénticos.
 */
function useUrlFotoCarnet(valor?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!valor) { setUrl(null); return; }
    void resolverUrlFotoCarnet(valor).then((res) => { if (vivo) setUrl(res); }).catch(() => { if (vivo) setUrl(null); });
    return () => { vivo = false; };
  }, [valor]);
  return url;
}

function FotoCarnetImg({ valor, alt, style }: { valor?: string | null; alt: string; style: CSSProperties }) {
  const url = useUrlFotoCarnet(valor);
  if (!url) return <span className="muted" style={{ fontSize: '1.6rem' }}>👤</span>;
  return <img src={url} alt={alt} style={style} />;
}
function FotoEncuadre({ url, posX, posY, zoom, onChange }: {
  url: string; posX: number; posY: number; zoom: number;
  onChange: (v: { foto_pos_x: number; foto_pos_y: number; foto_zoom: number }) => void;
}) {
  const BOX_W = 191, BOX_H = 220;   // proporción del carnet: 260×300
  const resolvedUrl = useUrlFotoCarnet(url);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  useEffect(() => {
    if (!resolvedUrl) { setNat(null); return; }
    let vivo = true; const im = new Image();
    im.onload = () => { if (vivo) setNat({ w: im.naturalWidth || 1, h: im.naturalHeight || 1 }); };
    im.onerror = () => { if (vivo) setNat(null); };
    im.src = resolvedUrl;
    return () => { vivo = false; };
  }, [resolvedUrl]);

  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
  const z = Math.min(4, Math.max(1, zoom));
  const base = nat ? Math.max(BOX_W / nat.w, BOX_H / nat.h) : 1;
  const scale = base * z;
  const dispW = nat ? nat.w * scale : BOX_W;
  const dispH = nat ? nat.h * scale : BOX_H;
  const overX = Math.max(0, dispW - BOX_W);
  const overY = Math.max(0, dispH - BOX_H);
  const left = -overX * clamp01(posX);
  const top = -overY * clamp01(posY);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: posX, py: posY };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    const nx = overX > 0 ? clamp01(drag.current.px - dx / overX) : 0.5;
    const ny = overY > 0 ? clamp01(drag.current.py - dy / overY) : 0.5;
    onChange({ foto_pos_x: nx, foto_pos_y: ny, foto_zoom: z });
  };
  const onUp = () => { drag.current = null; };

  return (
    <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
        style={{ width: BOX_W, height: BOX_H, borderRadius: 12, border: '3px solid var(--primary)', overflow: 'hidden', position: 'relative', cursor: 'grab', touchAction: 'none', background: 'var(--bg-1)', flexShrink: 0 }}
        title="Arrastrá para mover la foto dentro del marco">
        {nat
          ? <img src={resolvedUrl ?? ''} alt="Encuadre" draggable={false} style={{ position: 'absolute', left, top, width: dispW, height: dispH, maxWidth: 'none', userSelect: 'none', pointerEvents: 'none' }} />
          : <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem', minWidth: 180, flex: '1 1 180px' }}>
        <small className="hint muted">Arrastrá la foto para <strong>centrar la cara</strong> en el marco (proporción real del carnet). Así queda en el carnet.</small>
        <label style={{ fontSize: '.82rem' }}>Zoom <span className="mono muted">{z.toFixed(2)}×</span>
          <input type="range" min={1} max={4} step={0.01} value={z}
            onChange={(e) => onChange({ foto_pos_x: posX, foto_pos_y: posY, foto_zoom: Number(e.target.value) })}
            style={{ width: '100%' }} />
        </label>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange({ foto_pos_x: 0.5, foto_pos_y: 0.5, foto_zoom: 1 })}>↺ Centrar / restablecer</button>
      </div>
    </div>
  );
}

export function PersonalTab({ canWrite, actor, actorName, empresa = EMPRESA_POR_DEFECTO, empresas = [] }: {
  canWrite: boolean; actor: string; actorName?: string | null; empresa?: Empresa;
  /** Las nóminas activas (para ↔ Transferir a otra nómina). */
  empresas?: DefinicionEmpresa[];
}) {
  const { isAdmin } = usePermissions();
  const [lista, setLista] = useState<Personal[]>([]);
  const [loading, setLoading] = useState(true);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<PersonalInput>(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [subiendoFoto, setSubiendoFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [histPersona, setHistPersona] = useState<Personal | null>(null);
  const [sueldoPersona, setSueldoPersona] = useState<Personal | null>(null);
  // 04-11-2026 (como en GT): 🧭 Histórico de cargos y «Cambiar cargo».
  const [cargoPersona, setCargoPersona] = useState<Personal | null>(null);
  const [docsPersona, setDocsPersona] = useState<Personal | null>(null);
  // Los papeles de todo el personal, para poder marcar en el listado quién los
  // tiene completos sin pedir uno por uno.
  const [docsPorPersona, setDocsPorPersona] = useState<Map<string, DocumentoPersonal[]>>(new Map());
  // La carga familiar de todo el personal: sin esto no se puede filtrar ni
  // agrupar por «con hijos» sin preguntar persona por persona.
  const [familiaPorPersona, setFamiliaPorPersona] = useState<Map<string, FamiliarPersonal[]>>(new Map());
  const [fichaPersona, setFichaPersona] = useState<Personal | null>(null);
  // ↔ Transferir a otra nómina (14-10-2026): solo si hay otra nómina activa.
  const [transferir, setTransferir] = useState<Personal | null>(null);
  // 📷 Directorio de fotos (14-10-2026, traído de La Cantera): solo administración.
  const [directorio, setDirectorio] = useState(false);
  const hayOtraNomina = canWrite && destinosDeTransferencia(empresa, empresas).length > 0;
  // La familia que se está editando en el formulario. Se guarda al guardar la
  // ficha, para que al crear a alguien se pueda cargar todo de una vez.
  const [familiaForm, setFamiliaForm] = useState<FamiliarUI[]>([]);
  const [familiaBorrada, setFamiliaBorrada] = useState<string[]>([]);

  /* Filtros y agrupación del listado. */
  const [fTexto, setFTexto] = useState('');
  const [fDepto, setFDepto] = useState('');
  const [fCargo, setFCargo] = useState('');
  const [fGenero, setFGenero] = useState('');
  const [fCivil, setFCivil] = useState('');
  const [fEstado, setFEstado] = useState<EstadoFiltro>('todos');
  const [fHijos, setFHijos] = useState<HijosFiltro>('');
  const [fEdadDesde, setFEdadDesde] = useState('');
  const [fEdadHasta, setFEdadHasta] = useState('');
  const [agrupar, setAgrupar] = useState<Agrupador>('');
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  // El sueldo con el que se abrió la ficha: contra esto se compara para saber
  // si hubo cambio. No se compara contra la lista, que puede recargarse sola.
  const [sueldoOriginal, setSueldoOriginal] = useState(0);
  // Cambio de cargo (04-11-2026): si cambia al editar, se piden fecha y motivo para el histórico.
  const [cargoOriginal, setCargoOriginal] = useState('');
  const [motivoCargo, setMotivoCargo] = useState('');
  const [fechaCargo, setFechaCargo] = useState('');
  const cambiaCargo = !!editId && huboCambioCargo(cargoOriginal, form.cargo);
  const [motivoSueldo, setMotivoSueldo] = useState('');
  const [tipoSueldo, setTipoSueldo] = useState<TipoCambioSueldo>('aumento');
  const [vigenteDesde, setVigenteDesde] = useState('');
  // El aviso de error vive arriba del formulario, que es largo: si no se lleva
  // la vista hasta él, quien guarda abajo no se entera de por qué no guardó.
  const errorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [error]);
  const [carnetPersona, setCarnetPersona] = useState<Personal | null>(null);
  const [constanciaPersona, setConstanciaPersona] = useState<Personal | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [cargos, setCargos] = useState<string[]>([]);
  const [departamentos, setDepartamentos] = useState<string[]>([]);

  // ¿La cédula que se está escribiendo ya es de otra ficha? Se resuelve contra la
  // lista que la pestaña ya tiene cargada: no hace falta ir a la base para avisar.
  // Ojo: esta lista es SOLO de la empresa que se está mirando. La guarda real
  // contra las dos nóminas la hace el repositorio antes de guardar.
  /* N° de ficha (02-10-2026): se puede cambiar después de creada, pero no se
     repite —«001», «01» y «0001» cuentan como la misma— y a quien ya tenía una no
     se le deja vacía: se cambia por otra, no se borra. */
  const fichaAnterior = useMemo(() => (editId ? lista.find((p) => p.id === editId)?.numero_ficha ?? null : null), [editId, lista]);
  const duenoFicha = useMemo(() => duenoDeFicha(form.numero_ficha, lista, editId), [form.numero_ficha, lista, editId]);
  const fichaVaciada = errorCambioFicha(fichaAnterior, form.numero_ficha);

  const duenoCedula = useMemo(() => {
    const d = digitosCedula(form.cedula);
    if (!d) return null;
    return lista.find((p) => digitosCedula(p.cedula) === d && p.id !== editId) ?? null;
  }, [form.cedula, lista, editId]);

  const recargar = useCallback(async () => {
    setLoading(true);
    try {
      // En paralelo: los papeles no deben hacer esperar al listado.
      const [gente, docs, familia] = await Promise.all([
        listPersonal(false, empresa),
        listDocumentosDeTodos().catch(() => [] as DocumentoPersonal[]),
        listCargaFamiliarDeTodos().catch(() => [] as FamiliarPersonal[]),
      ]);
      setLista(gente);
      const mapa = new Map<string, DocumentoPersonal[]>();
      for (const d of docs) mapa.set(d.personalId, [...(mapa.get(d.personalId) ?? []), d]);
      setDocsPorPersona(mapa);
      const fam = new Map<string, FamiliarPersonal[]>();
      for (const x of familia) fam.set(x.personalId, [...(fam.get(x.personalId) ?? []), x]);
      setFamiliaPorPersona(fam);
    }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar el personal', 'error'); }
    finally { setLoading(false); }
  }, [empresa]);
  const cargarCatalogos = useCallback(() => {
    listCargos().then(setCargos).catch(() => { /* catálogo opcional */ });
    listDepartamentos().then(setDepartamentos).catch(() => { /* catálogo opcional */ });
  }, []);
  useEffect(() => { void recargar(); }, [recargar]);
  useEffect(() => { cargarCatalogos(); }, [cargarCatalogos]);
  useRealtime(['personal', 'personal_sueldos', 'personal_documentos', 'personal_carga_familiar'], () => { void recargar(); });

  /* ── Lo que se ve: filtrado y agrupado ── */
  const tieneHijosDe = useCallback(
    (id: string) => tieneHijos(familiaPorPersona.get(id) ?? []),
    [familiaPorPersona],
  );

  const filtro: FiltroPersonal = useMemo(() => ({
    texto: fTexto, departamento: fDepto, cargo: fCargo, genero: fGenero,
    estadoCivil: fCivil, estado: fEstado, hijos: fHijos,
    edadDesde: fEdadDesde ? Number(fEdadDesde) : null,
    edadHasta: fEdadHasta ? Number(fEdadHasta) : null,
  }), [fTexto, fDepto, fCargo, fGenero, fCivil, fEstado, fHijos, fEdadDesde, fEdadHasta]);

  // El listado va por N° DE FICHA, que es como se lee una nómina en papel: se
  // busca «el 014», no «el que está entre Díaz y Gil». El orden alfabético que
  // traía la consulta se conserva solo dentro de los que aún no tienen ficha.
  const visibles = useMemo(
    () => ordenarPorFicha(filtrarPersonal(lista, filtro, tieneHijosDe)),
    [lista, filtro, tieneHijosDe],
  );
  const grupos = useMemo(() => agruparPersonal(visibles, agrupar, tieneHijosDe), [visibles, agrupar, tieneHijosDe]);
  const deptos = useMemo(() => porDepartamento(visibles), [visibles]);

  /**
   * La lista sobre la que cuentan las tarjetas: achicada por todo lo que NO es
   * una tarjeta (la búsqueda, el departamento, el cargo, la edad). Lo de las
   * tarjetas se aplica después, tarjeta por tarjeta, en `contarTarjeta`.
   */
  const baseTarjetas = useMemo(() => filtrarPersonal(lista, {
    texto: fTexto, departamento: fDepto, cargo: fCargo,
    edadDesde: fEdadDesde ? Number(fEdadDesde) : null,
    edadHasta: fEdadHasta ? Number(fEdadHasta) : null,
  }, tieneHijosDe), [lista, fTexto, fDepto, fCargo, fEdadDesde, fEdadHasta, tieneHijosDe]);

  const hayFiltro = !!(fTexto || fDepto || fCargo || fGenero || fCivil || fHijos || fEdadDesde || fEdadHasta || fEstado !== 'todos');
  function limpiarFiltros() {
    setFTexto(''); setFDepto(''); setFCargo(''); setFGenero(''); setFCivil('');
    setFEstado('todos'); setFHijos(''); setFEdadDesde(''); setFEdadHasta('');
  }

  /* ── Las tarjetas como filtro ──
     SE COMBINAN: mujeres + con hijos + activos se van sumando y cada una acota
     más la tabla. Tocar una que ya está puesta la apaga.

     Dos tarjetas del MISMO campo no pueden convivir —nadie es hombre y mujer a
     la vez, ni activo e inactivo—, así que ahí la nueva reemplaza a la
     anterior en vez de dar una tabla vacía. */
  const CAMPOS_TARJETA = ['genero', 'estadoCivil', 'estado', 'hijos'] as const;
  type CampoTarjeta = typeof CAMPOS_TARJETA[number];

  /** Qué valor significa «este campo no filtra». `estado` usa 'todos', no ''. */
  const NEUTRO: Record<CampoTarjeta, string> = { genero: '', estadoCivil: '', estado: 'todos', hijos: '' };
  const puesto: Record<CampoTarjeta, string> = { genero: fGenero, estadoCivil: fCivil, estado: fEstado, hijos: fHijos };

  function ponerTarjeta(campo: CampoTarjeta, valor: string) {
    if (campo === 'genero') setFGenero(valor);
    else if (campo === 'estadoCivil') setFCivil(valor);
    else if (campo === 'estado') setFEstado(valor as EstadoFiltro);
    else setFHijos(valor as HijosFiltro);
  }

  function limpiarTarjetas() {
    setFGenero(''); setFCivil(''); setFEstado('todos'); setFHijos('');
  }
  const sinFiltroDeTarjeta = CAMPOS_TARJETA.every((c) => puesto[c] === NEUTRO[c]);

  /** Tocar una tarjeta: la pone si estaba apagada, la apaga si ya estaba. */
  function alternarTarjeta(campo: CampoTarjeta, valor: string) {
    ponerTarjeta(campo, puesto[campo] === valor ? NEUTRO[campo] : valor);
  }

  /**
   * El número de una tarjeta = cuánta gente quedaría si se tocara AHORA.
   *
   * Se aplican las demás tarjetas puestas —por eso «Mujeres» baja cuando se
   * pone «Con hijos»— pero NO la del propio campo: si «Hombres» se contara con
   * «Mujeres» puesta diría 0, y no habría forma de pasar de una a la otra.
   */
  function contarTarjeta(campo: CampoTarjeta, valor: string): number {
    const f = { ...puesto, [campo]: valor };
    return filtrarPersonal(baseTarjetas, {
      genero: f.genero, estadoCivil: f.estadoCivil,
      estado: f.estado as EstadoFiltro, hijos: f.hijos as HijosFiltro,
    }, tieneHijosDe).length;
  }

  const totalBase = baseTarjetas.length;
  const pct = (n: number) => (totalBase ? `${Math.round((n / totalBase) * 100)}% del total` : '—');

  const TARJETAS: Array<{
    campo: CampoTarjeta; valor: string; titulo: string; icono: string;
    color?: string; pie: (n: number) => string;
  }> = [
    { campo: 'genero', valor: 'masculino', titulo: 'Hombres', icono: '👨', color: '#3b82f6', pie: pct },
    { campo: 'genero', valor: 'femenino', titulo: 'Mujeres', icono: '👩', color: '#ec4899', pie: pct },
    { campo: 'estado', valor: 'activos', titulo: 'Activos', icono: '✅', color: 'var(--success)', pie: () => 'Trabajando hoy' },
    { campo: 'estado', valor: 'inactivos', titulo: 'Inactivos', icono: '⏸', pie: () => 'Dados de baja' },
    { campo: 'hijos', valor: 'con', titulo: 'Con hijos', icono: '👨‍👩‍👧', color: 'var(--success)', pie: () => 'Con carga familiar' },
    { campo: 'estadoCivil', valor: 'soltero', titulo: 'Solteros', icono: '🙋', pie: () => 'Según el estado civil' },
    // Sin género no suma ni en Hombres ni en Mujeres: la tarjeta está para
    // poder ir a completar justo esas fichas.
    { campo: 'genero', valor: SIN_DATO, titulo: 'Sin género cargado', icono: '⚠', color: 'var(--warning)', pie: () => 'No suman en Hombres ni Mujeres' },
  ];
  const tarjetasPuestas = TARJETAS.filter((t) => puesto[t.campo] === t.valor);

  /**
   * Parentescos para el contacto de emergencia: el catálogo de siempre más
   * los que alguien ya escribió a mano. Así el que se agrega una vez queda
   * disponible la próxima, sin tener que mantener una lista aparte.
   */
  const parentescosContacto = useMemo(() => {
    const usados = lista.map((p) => (p.contacto_emergencia_parentesco ?? '').trim()).filter(Boolean);
    const base = PARENTESCOS.map((p) => p.label);
    const extras = ['Esposo/a', 'Tío/a', 'Abuelo/a', 'Primo/a', 'Amigo/a', 'Vecino/a'];
    const todos = [...new Set([...base, ...extras, ...usados])];
    return todos
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((x) => ({ value: x, label: x }));
  }, [lista]);

  /**
   * Nacionalidades: las de la región más las que ya se cargaron. Igual que el
   * parentesco, la que alguien escriba una vez queda para la próxima.
   */
  const nacionalidades = useMemo(() => {
    const usadas = lista.map((p) => (p.nacionalidad ?? '').trim()).filter(Boolean);
    const base = ['VENEZOLANO', 'VENEZOLANA', 'COLOMBIANO', 'COLOMBIANA', 'BRASILEÑO', 'BRASILEÑA',
      'ECUATORIANO', 'ECUATORIANA', 'PERUANO', 'PERUANA', 'ARGENTINO', 'ARGENTINA',
      'CHILENO', 'CHILENA', 'ESPAÑOL', 'ESPAÑOLA', 'PORTUGUÉS', 'PORTUGUESA',
      'CHINO', 'CHINA', 'ITALIANO', 'ITALIANA', 'EXTRANJERO'];
    return [...new Set([...base, ...usadas.map((x) => x.toUpperCase())])]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((x) => ({ value: x, label: x }));
  }, [lista]);

  /** Los valores que existen de verdad, para no ofrecer filtros vacíos. */
  const deptosUsados = useMemo(
    () => [...new Set(lista.map((p) => p.departamento || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [lista]);
  const cargosUsados = useMemo(
    () => [...new Set(lista.map((p) => p.cargo || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [lista]);

  /** Deja el bloque del cambio de sueldo en blanco. */
  function limpiarCambioSueldo(base: number, cargo: string | null = null) {
    setCargoOriginal(cargo ?? '');
    setMotivoCargo('');
    setFechaCargo(new Date().toISOString().slice(0, 10));
    setSueldoOriginal(base);
    setMotivoSueldo('');
    setTipoSueldo('aumento');
    setVigenteDesde(new Date().toISOString().slice(0, 10));
  }

  // La ficha nueva nace en la empresa que se está mirando. No es un campo del
  // formulario a propósito: quién pertenece a cada nómina lo decide el
  // interruptor de arriba, y así no se puede elegir mal sin darse cuenta.
  /** Abre la hoja de ingreso en blanco, en vista previa. */
  const [hojaAbriendo, setHojaAbriendo] = useState(false);
  async function hojaIngreso() {
    if (hojaAbriendo) return;
    setHojaAbriendo(true);
    try {
      const { verHojaIngresoPdf } = await import('./hojaIngresoPdf');
      await verHojaIngresoPdf(empresa);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar la hoja de ingreso', 'error');
    } finally { setHojaAbriendo(false); }
  }

  function abrirNuevo() {
    setEditId(null); setForm({ ...VACIO, empresa, ficha_bancaria: { ...FICHA_BANCARIA_NUEVA_DEFAULT } }); limpiarCambioSueldo(0);
    setFamiliaForm([]); setFamiliaBorrada([]);
    setError(null); setFormOpen(true);
  }
  function patchFichaBancaria(patch: Partial<FichaBancariaPersonal>) {
    setForm((prev) => ({
      ...prev,
      ficha_bancaria: {
        ...(prev.ficha_bancaria ?? FICHA_BANCARIA_VACIA),
        ...patch,
      },
    }));
  }
  const parroquiasOpciones = useMemo(
    () => PARROQUIAS_BANCO.map((x) => ({ value: x.codigo, label: x.etiqueta })),
    [],
  );
  const profesionesOpciones = useMemo(
    () => PROFESIONES_BANCO.map((x) => ({ value: x.codigo, label: x.etiqueta })),
    [],
  );
  const tiposCargoOpciones = useMemo(
    () => TIPOS_CARGO_BANCO.map((x) => ({ value: x.codigo, label: x.etiqueta })),
    [],
  );
  function editar(p: Personal) {
    setEditId(p.id);
    setForm(formDePersona(p, empresa));
    limpiarCambioSueldo(Number(p.sueldo_base) || 0, p.cargo ?? null);
    setFamiliaBorrada([]);
    setFamiliaForm((familiaPorPersona.get(p.id) ?? []).map((x) => ({
      id: x.id, nombre: x.nombre, parentesco: x.parentesco,
      fechaNacimiento: x.fechaNacimiento ?? '', genero: x.genero ?? '', observacion: x.observacion ?? '',
    })));
    setError(null); setFormOpen(true);
  }
  function cerrarForm() {
    setEditId(null); setForm({ ...VACIO, empresa }); limpiarCambioSueldo(0);
    setFamiliaForm([]); setFamiliaBorrada([]);
    setError(null); setFormOpen(false);
  }

  /* ── La carga familiar del formulario ── */
  function agregarFila() { setFamiliaForm((f) => [...f, { ...FAMILIAR_VACIO }]); }
  function cambiarFila(i: number, patch: Partial<FamiliarUI>) {
    setFamiliaForm((f) => f.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  }
  function quitarFila(i: number) {
    setFamiliaForm((f) => {
      const fila = f[i];
      // Si ya estaba guardada, hay que borrarla de la base al guardar.
      if (fila?.id) setFamiliaBorrada((b) => [...b, fila.id as string]);
      return f.filter((_, k) => k !== i);
    });
  }

  /** Guarda la familia del formulario contra la base. */
  async function guardarFamilia(personalId: string) {
    for (const id of familiaBorrada) await eliminarFamiliar(id).catch(() => { /* ya no estaba */ });
    for (const fam of familiaForm) {
      const nombre = fam.nombre.trim();
      if (!nombre) continue;   // una fila vacía que quedó abierta no es un familiar
      const input: FamiliarInput = {
        nombre, parentesco: fam.parentesco,
        fechaNacimiento: fam.fechaNacimiento || null,
        genero: fam.genero || null,
        observacion: fam.observacion || null,
      };
      if (fam.id) await actualizarFamiliar(fam.id, input);
      else await agregarFamiliar(personalId, input, actor);
    }
  }

  async function onPickFoto(file: File | null) {
    if (!file) return;
    setSubiendoFoto(true); setError(null);
    try {
      const url = await subirFotoCarnet(file);
      // Nueva foto → arranca centrada y sin zoom (el usuario la reencuadra si quiere).
      setForm((f) => ({ ...f, foto_url: url, foto_pos_x: 0.5, foto_pos_y: 0.5, foto_zoom: 1 }));
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto'); }
    finally { setSubiendoFoto(false); }
  }
  function quitarFoto() { setForm((f) => ({ ...f, foto_url: '', foto_pos_x: 0.5, foto_pos_y: 0.5, foto_zoom: 1 })); }

  async function guardar(e: FormEvent) {
    e.preventDefault(); setError(null);
    if (!form.nombre.trim()) { setError('Indicá el nombre.'); return; }
    const malaFicha = errorNumeroFicha(form.numero_ficha);
    if (malaFicha) { setError(malaFicha); return; }
    // Dos personas con la misma ficha es peor que ninguna: se revisa acá para dar
    // el nombre de quién la tiene, y la base lo garantiza con un índice único.
    if (fichaVaciada) { setError(fichaVaciada); return; }
    if (duenoFicha) {
      setError(`La ficha ${normalizarNumeroFicha(form.numero_ficha)} ya es de ${duenoFicha.nombre} ${duenoFicha.apellido ?? ''} (ficha ${duenoFicha.numero_ficha}). No puede haber dos personas con la misma ficha.`);
      return;
    }
    if (duenoCedula) {
      setError(`La cédula ${form.cedula} ya es de ${duenoCedula.nombre} ${duenoCedula.apellido ?? ''}. No puede haber dos fichas con la misma cédula.`);
      return;
    }
    // La base rechaza un correo mal formado; mejor decirlo acá que mostrar el
    // error de Postgres. A diferencia de la ficha, repetido SÍ se acepta.
    const malCorreo = errorCorreo(form.correo);
    if (malCorreo) { setError(malCorreo); return; }
    // Decir «si tiene alergia» sin decir a cual no sirve: en una urgencia el
    // que lee el carnet necesita el nombre del alergeno, no el aviso.
    const malSalud = errorCondicionesSalud(form);
    if (malSalud) { setError(malSalud); return; }
    const ctaNomina = String(form.ficha_bancaria?.cuenta_nomina ?? '').replace(/\D/g, '');
    if (ctaNomina && ctaNomina.length !== 20) {
      setError('La cuenta bancaria de nómina debe tener exactamente 20 dígitos (o dejarse vacía si aún se va a aperturar).');
      return;
    }
    // El sueldo no se pisa en silencio: si cambió, hay que decir por qué.
    if (editId) {
      const falla = validarCambioSueldo({ anterior: sueldoOriginal, nuevo: form.sueldo_base, motivo: motivoSueldo, vigenteDesde });
      if (falla) { setError(falla); return; }
      if (cambiaCargo) {
        const fallaCargo = errorCambioCargo({ cargoNuevo: form.cargo, fecha: fechaCargo, motivo: motivoCargo, hoy: new Date().toISOString().slice(0, 10) });
        if (fallaCargo) { setError(fallaCargo); return; }
      }
    }
    setGuardando(true);
    try {
      let personaId = editId;
      if (editId) {
        await actualizarPersonal(editId, form, {
          motivo: motivoSueldo, tipo: tipoSueldo, vigenteDesde,
          actor, actorName: actorName ?? null,
          ...(cambiaCargo ? { motivoCargo, fechaCargo } : {}),
        });
      } else {
        // Al crear, la familia se guarda con el id recién asignado: así se
        // puede cargar todo de una sola vez, en el mismo formulario.
        personaId = (await crearPersonal(form, actor)).id;
      }
      if (personaId) await guardarFamilia(personaId);
      // Si el cargo/departamento es nuevo, lo agregamos al catálogo compartido.
      const cargo = (form.cargo ?? '').trim();
      const depto = (form.departamento ?? '').trim();
      if (cargo && !cargos.includes(cargo)) await addCargo(cargo, actor).catch(() => {});
      if (depto && !departamentos.includes(depto)) await addDepartamento(depto, actor).catch(() => {});
      cargarCatalogos();
      toast(editId ? 'Personal actualizado' : 'Personal agregado', 'success');
      cerrarForm();
      await recargar();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar'); }
    finally { setGuardando(false); }
  }

  /* Reactivar / dar de baja (12-10-2026, pedido de la administradora): antes era
     un icono sin aviso que solo se veía filtrando «Inactivos». Ahora se confirma
     con un motivo y queda anotado en el historial de la persona (nota en
     rrhh_eventos): «Reingreso a la empresa» o «Baja». */
  const [cambioEstado, setCambioEstado] = useState<{ p: Personal; motivo: string; guardando: boolean } | null>(null);
  async function confirmarCambioEstado() {
    const c = cambioEstado;
    if (!c) return;
    setCambioEstado({ ...c, guardando: true });
    const reactiva = !c.p.activo;
    try {
      await setPersonalActivo(c.p.id, reactiva);
      const motivo = c.motivo.trim();
      await crearEvento({
        personal_id: c.p.id, tipo: 'nota', fecha_desde: hoyISO(),
        descripcion: `${reactiva ? 'Reingreso a la empresa' : 'Baja de la empresa'}${motivo ? `: ${motivo}` : ''}`,
      }, actor, actorName).catch(() => undefined);
      toast(reactiva ? `${c.p.nombre} ${c.p.apellido ?? ''} vuelve a estar activo` : `${c.p.nombre} ${c.p.apellido ?? ''} quedó inactivo`, 'success');
      setCambioEstado(null);
      await recargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cambiar', 'error'); setCambioEstado({ ...c, guardando: false }); }
  }
  // El cartel del navegador se reemplaza por el diálogo del sistema.
  const [porBorrar, setPorBorrar] = useState<Personal | null>(null);
  const [exportando, setExportando] = useState(false);
  const [historicoSalarial, setHistoricoSalarial] = useState(false);
  const [reporteDinamico, setReporteDinamico] = useState<{ abierto: boolean; ambito: AmbitoRrhh }>({ abierto: false, ambito: 'personal' });
  async function confirmarBorrado() {
    if (!porBorrar) return;
    try { await eliminarPersonal(porBorrar.id); setPorBorrar(null); await recargar(); toast('Eliminado', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo eliminar', 'error'); setPorBorrar(null); }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.4rem', flexWrap: 'wrap', marginBottom: '.75rem' }}>
        {/* Reporte dinámico: absorbe exportar datos, histórico salarial e histórico de cargos con soporte multi-empresa y carga familiar */}
        <button
          className="btn btn-ghost"
          onClick={() => setReporteDinamico({ abierto: true, ambito: 'personal' })}
          disabled={!lista.length}
          title="Reporte dinámico: directorio multi-empresa, carga familiar (hijos), histórico salarial y de cargos en PDF, Excel o WhatsApp"
        >
          📊 Reporte Dinámico
        </button>
        {isAdmin && (
          <button className="btn btn-ghost" onClick={() => setDirectorio(true)} disabled={!visibles.length}
            title="Fotos con nombre y cargo, una al lado de la otra; al imprimir, una debajo de la otra. Respeta el filtro de la lista.">📷 Directorio de fotos</button>
        )}
        {canWrite && (
          <>
            {/* La hoja en blanco es para ANTES de que exista la ficha: se imprime,
                la llena la persona que entra y con eso se carga el registro. */}
            <button className="btn btn-ghost" onClick={() => void hojaIngreso()} disabled={hojaAbriendo}
              title="Formulario en blanco para imprimir y que lo llene quien ingresa">
              {hojaAbriendo ? 'Generando…' : '🖨 Hoja de ingreso (en blanco)'}
            </button>
            <button className="btn btn-primary" onClick={abrirNuevo}>+ Ingresar Registro de Personal</button>
          </>
        )}
      </div>
      {reporteDinamico.abierto && (
        <ReporteRrhhModal
          actor={actor}
          empresaInicial={empresa}
          ambitoInicial={reporteDinamico.ambito}
          personalInicial={lista}
          onClose={() => setReporteDinamico({ abierto: false, ambito: 'personal' })}
        />
      )}
      {exportando && (
        <ExportarPersonalModal todos={lista} visibles={visibles} hayFiltros={visibles.length !== lista.length}
          onClose={() => setExportando(false)} />
      )}
      {directorio && (
        <DirectorioFotosModal visibles={visibles} total={lista.length} empresa={empresa} emitidoPor={actorName || actor} onClose={() => setDirectorio(false)} />
      )}
      {historicoSalarial && <HistoricoSalarialModal personal={lista} canWrite={canWrite} isAdmin={isAdmin} actor={actor} actorName={actorName ?? null} onClose={() => setHistoricoSalarial(false)} />}

      {/* Las tarjetas se tocan y filtran, y SE COMBINAN entre sí. La primera es
          el «todos»: apaga las demás. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.7rem', marginBottom: '.5rem' }}>
        <Tarjeta titulo="Personal" icono="👥" valor={totalBase}
          pie={sinFiltroDeTarjeta ? 'Sin filtros puestos' : 'Tocá para ver a todos'}
          activa={sinFiltroDeTarjeta} onClick={limpiarTarjetas} />
        {TARJETAS.map((t) => {
          const n = contarTarjeta(t.campo, t.valor);
          return (
            <Tarjeta key={t.titulo} titulo={t.titulo} icono={t.icono} valor={n} color={t.color}
              pie={t.pie(n)} activa={puesto[t.campo] === t.valor}
              onClick={() => alternarTarjeta(t.campo, t.valor)} />
          );
        })}
      </div>

      {/* Qué tarjetas están puestas y cómo sacarlas. Con varias combinadas hace
          falta verlo escrito: si no, un número raro en la tabla parece un error
          del sistema en vez de un filtro que quedó prendido. */}
      {tarjetasPuestas.length > 0 && (
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.75rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>Filtrando por:</span>
          {tarjetasPuestas.map((t) => (
            <button key={t.titulo} className="btn btn-sm"
              onClick={() => alternarTarjeta(t.campo, NEUTRO[t.campo])}
              title={`Quitar «${t.titulo}»`}
              style={{ background: t.color ?? 'var(--primary, #ff8a00)', color: '#fff', border: 'none' }}>
              {t.icono} {t.titulo} ✕
            </button>
          ))}
          <button className="btn btn-sm btn-ghost" onClick={limpiarTarjetas}>✕ Quitar todos</button>
        </div>
      )}

      {/* Cuánta gente hay en cada departamento */}
      {deptos.length > 1 && (
        <div className="card" style={{ marginBottom: '.75rem', padding: '.6rem .75rem' }}>
          <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase', letterSpacing: '.03em', marginBottom: '.4rem' }}>Por departamento</div>
          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
            {deptos.map((d) => (
              <button key={d.nombre} className="btn btn-sm"
                onClick={() => setFDepto(fDepto === d.nombre ? '' : (d.nombre === 'Sin departamento' ? '' : d.nombre))}
                disabled={d.nombre === 'Sin departamento'}
                style={{
                  border: `1px solid ${fDepto === d.nombre ? 'var(--primary)' : 'var(--border)'}`,
                  background: fDepto === d.nombre ? 'var(--primary)' : 'transparent',
                  color: fDepto === d.nombre ? '#fff' : 'var(--text)',
                }}>
                {d.nombre} <strong>{d.cantidad}</strong>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="card" style={{ marginBottom: '.75rem' }}>
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-row" style={{ margin: 0, flex: '1 1 220px' }}>
            <label>Buscar</label>
            <input className="input" value={fTexto} onChange={(e) => setFTexto(e.target.value)}
              placeholder="Nombre, cédula, cargo o departamento…" />
          </div>
          <div className="form-row" style={{ margin: 0 }}>
            <label>Agrupar por</label>
            <select className="select" value={agrupar} onChange={(e) => setAgrupar(e.target.value as Agrupador)}>
              {AGRUPADORES.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
            </select>
          </div>
          <button className="btn btn-ghost" onClick={() => setFiltrosAbiertos((v) => !v)}>
            {filtrosAbiertos ? '▲ Menos filtros' : '▼ Más filtros'}
          </button>
          {hayFiltro && <button className="btn btn-ghost" onClick={limpiarFiltros}>✕ Limpiar</button>}
          <span className="muted" style={{ fontSize: '.8rem', marginLeft: 'auto' }}>
            {visibles.length} de {lista.length}
          </span>
        </div>

        {filtrosAbiertos && (
          <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', marginTop: '.6rem' }}>
            <div className="form-row" style={{ margin: 0, flex: '1 1 150px' }}>
              <label>Departamento</label>
              <select className="select" value={fDepto} onChange={(e) => setFDepto(e.target.value)}>
                <option value="">Todos</option>
                {deptosUsados.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '1 1 150px' }}>
              <label>Cargo</label>
              <select className="select" value={fCargo} onChange={(e) => setFCargo(e.target.value)}>
                <option value="">Todos</option>
                {cargosUsados.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 130px' }}>
              <label>Género</label>
              {/* La opción «sin cargar» tiene que existir acá también: si no,
                  al tocar esa tarjeta el select se queda en blanco —el valor
                  no coincide con ninguna opción— y el filtro puesto no se ve. */}
              <select className="select" value={fGenero} onChange={(e) => setFGenero(e.target.value)}>
                <option value="">Todos</option>
                {GENEROS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                <option value={SIN_DATO}>Sin cargar</option>
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 140px' }}>
              <label>Estado civil</label>
              <select className="select" value={fCivil} onChange={(e) => setFCivil(e.target.value)}>
                <option value="">Todos</option>
                {ESTADOS_CIVILES.map((e) => <option key={e.key} value={e.key}>{e.label}</option>)}
                <option value={SIN_DATO}>Sin cargar</option>
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 130px' }}>
              <label>Hijos</label>
              <select className="select" value={fHijos} onChange={(e) => setFHijos(e.target.value as HijosFiltro)}>
                <option value="">Todos</option>
                <option value="con">Con hijos</option>
                <option value="sin">Sin hijos</option>
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 130px' }}>
              <label>Estado</label>
              <select className="select" value={fEstado} onChange={(e) => setFEstado(e.target.value as EstadoFiltro)}>
                <option value="todos">Todos</option>
                <option value="activos">Activos</option>
                <option value="inactivos">Inactivos</option>
              </select>
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 100px' }}>
              <label>Edad desde</label>
              <input className="input mono" type="number" min={0} max={110} value={fEdadDesde}
                onChange={(e) => setFEdadDesde(e.target.value)} placeholder="—" />
            </div>
            <div className="form-row" style={{ margin: 0, flex: '0 1 100px' }}>
              <label>Edad hasta</label>
              <input className="input mono" type="number" min={0} max={110} value={fEdadHasta}
                onChange={(e) => setFEdadHasta(e.target.value)} placeholder="—" />
            </div>
          </div>
        )}
      </div>

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>Persona</th><th>Departamento</th><th>Cargo</th><th style={{ textAlign: 'center' }}>Edad</th><th style={{ textAlign: 'center' }}>Familia</th><th style={{ textAlign: 'right' }}>Sueldo base</th><th style={{ textAlign: 'center' }}>Estado</th><th style={{ textAlign: 'center' }}>Acciones</th></tr></thead>
          <tbody>
            {loading && <CargaFilas columnas={8} etiqueta={"Cargando…"} />}
            {!loading && !lista.length && <tr><td colSpan={8}><EmptyState message="Sin personal. Usá “+ Ingresar Registro de Personal”." icon="👥" /></td></tr>}
            {!loading && lista.length > 0 && !visibles.length && (
              <tr><td colSpan={8}><EmptyState message="Ningún trabajador coincide con esos filtros" icon="🔍" /></td></tr>
            )}
            {!loading && grupos.map((g) => (
              <Fragment key={g.nombre || 'todos'}>
                {g.nombre && (
                  <tr>
                    <td colSpan={8} style={{ background: 'var(--bg-2)', fontWeight: 700, fontSize: '.82rem', padding: '.4rem .6rem' }}>
                      {g.nombre} <span className="muted" style={{ fontWeight: 400 }}>· {g.filas.length}</span>
                    </td>
                  </tr>
                )}
                {g.filas.map((p) => (
              <tr key={p.id} style={{ opacity: p.activo ? 1 : 0.55 }}>
                <td>
                  {/* El nombre abre la ficha: es lo que uno intenta tocar primero.
                      Quien no puede escribir la ve, no la edita. */}
                  <button type="button"
                    onClick={() => (canWrite ? editar(p) : setFichaPersona(p))}
                    title={canWrite ? 'Editar la ficha' : 'Ver la ficha técnica'}
                    style={{
                      background: 'none', border: 'none', padding: 0, margin: 0, font: 'inherit',
                      color: 'inherit', cursor: 'pointer', textAlign: 'left', textDecoration: 'underline',
                      textDecorationColor: 'var(--border)', textUnderlineOffset: '3px',
                    }}>
                    <strong>{p.nombre} {p.apellido}</strong>
                  </button>
                  {p.cedula ? <span className="muted"> · {p.cedula}</span> : null}
                  <div className="muted" style={{ fontSize: '.7rem' }}>
                    {numeroFicha(p.numero_ficha)}
                    {p.genero ? ` · ${labelGenero(p.genero)}` : ''}
                    {p.estado_civil ? ` · ${labelEstadoCivil(p.estado_civil)}` : ''}
                  </div>
                  {/* El RIF y el estado de los papeles, a la vista: es lo que se busca acá. */}
                  <div className="muted mono" style={{ fontSize: '.72rem', display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
                    {p.rif ? <span>RIF {p.rif}</span> : null}
                    {(() => {
                      const docs = docsPorPersona.get(p.id) ?? [];
                      const completa = documentacionCompleta(docs);
                      return (
                        <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', fontSize: '.72rem' }}
                          onClick={() => setDocsPersona(p)}
                          title={completa ? 'Documentación completa' : `Faltan papeles: ${resumenDocumentos(docs)}`}>
                          📁 <span style={{ color: completa ? 'var(--success)' : docs.length ? 'var(--warning)' : 'var(--muted)' }}>
                            {resumenDocumentos(docs)}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                </td>
                <td className="muted">{p.departamento || '—'}</td>
                {/* Un cargo vacío se avisa en vez de pasar como un guion mudo: sin él
                    el carnet sale con el departamento solo y nadie sabe por qué. */}
                <td className={p.cargo ? 'muted' : ''}>
                  {p.cargo || <span style={{ color: 'var(--warning)' }} title="Cargá el cargo: sale en el carnet y en la ficha técnica">Sin cargo</span>}
                </td>
                <td className="mono muted" style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{textoEdad(p.fecha_nacimiento)}</td>
                <td style={{ textAlign: 'center' }}>
                  {(() => {
                    const fam = familiaPorPersona.get(p.id) ?? [];
                    const hijos = cantidadHijos(fam);
                    if (!fam.length) return <span className="muted">—</span>;
                    return (
                      <span className="badge" title={`${fam.length} familiar(es) cargado(s)`}>
                        👨‍👩‍👧 {fam.length}{hijos ? ` · ${hijos} 🧒` : ''}
                      </span>
                    );
                  })()}
                </td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(p.sueldo_base) > 0 ? money(p.sueldo_base) : '—'}</td>
                <td style={{ textAlign: 'center' }}><span className="badge" style={{ color: p.activo ? 'var(--success)' : 'var(--muted)' }}>{p.activo ? 'Activo' : 'Inactivo'}</span></td>
                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setFichaPersona(p)} title="Ficha técnica">📋</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setCarnetPersona(p)} title="Carnet (imagen con QR)">🪪</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setConstanciaPersona(p)} title="Constancia de trabajo (PDF)">📄</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setHistPersona(p)} title="Histórico de pagos">🧾</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setSueldoPersona(p)} title="Historial de sueldos: cuándo cambió y por qué">💵</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setCargoPersona(p)}
                    title="Histórico de cargos: de cuál a cuál, la fecha del cambio y el motivo (con PDF)">🧭</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => setDocsPersona(p)} title="Documentación: cédula, RIF y currículum">📁</button>
                  {canWrite && <>
                    <button className="btn btn-sm btn-ghost" onClick={() => editar(p)} title="Editar">✎</button>
                    {hayOtraNomina && <button className="btn btn-sm btn-ghost" onClick={() => setTransferir(p)} title="Transferir a otra nómina">↔</button>}
                    {p.activo
                      ? <button className="btn btn-sm btn-ghost" onClick={() => setCambioEstado({ p, motivo: '', guardando: false })} title="Dar de baja (queda inactivo, no se borra)">⏸</button>
                      : <button className="btn btn-sm btn-success" onClick={() => setCambioEstado({ p, motivo: '', guardando: false })} title="Vuelve a la empresa: la ficha queda activa otra vez">▶ Reactivar</button>}
                    <button className="btn btn-sm btn-ghost" onClick={() => setPorBorrar(p)} title="Eliminar" style={{ color: 'var(--danger)' }}>🗑</button>
                  </>}
                </td>
              </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <Modal
          title={editId ? 'Editar registro de personal' : 'Ingresar registro de personal'}
          size="lg"
          onClose={() => { if (!guardando) cerrarForm(); }}
          footer={
            <>
              <button className="btn btn-ghost" onClick={cerrarForm} disabled={guardando}>Cancelar</button>
              <button type="submit" form="rrhh-personal-form" className="btn btn-primary" disabled={guardando}>
                {guardando ? 'Guardando…' : editId ? 'Guardar cambios' : '+ Agregar'}
              </button>
            </>
          }
        >
          <form id="rrhh-personal-form" onSubmit={guardar}>
            {error && <div ref={errorRef} className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

            {/* Foto del carnet (opcional): subir / cambiar / quitar. */}
            <div className="form-row">
              <label>Foto del carnet</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.8rem', flexWrap: 'wrap' }}>
                <div style={{ width: 84, height: 96, borderRadius: 10, border: '2px solid var(--primary)', overflow: 'hidden', background: 'var(--bg-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {form.foto_url
                    ? <FotoCarnetImg valor={form.foto_url} alt="Foto" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span className="muted" style={{ fontSize: '1.6rem' }}>👤</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
                  <label className="btn btn-sm btn-ghost" style={{ cursor: subiendoFoto ? 'wait' : 'pointer' }}>
                    {subiendoFoto ? 'Subiendo…' : (form.foto_url ? '🔄 Cambiar foto' : '📷 Subir foto')}
                    <input type="file" accept="image/*" style={{ display: 'none' }} disabled={subiendoFoto}
                      onChange={(e) => { void onPickFoto(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                  </label>
                  {form.foto_url && <button type="button" className="btn btn-sm btn-danger" onClick={quitarFoto} disabled={subiendoFoto}>🗑 Quitar</button>}
                </div>
                <small className="hint muted" style={{ flex: '1 1 160px', minWidth: 0 }}>Imagen (JPG/PNG) ≤ 5&nbsp;MB. Se recorta al marco del carnet.</small>
              </div>
            </div>

            {/* Encuadre de la foto: el usuario arrastra para centrar la cara + zoom. */}
            {form.foto_url && (
              <div className="form-row">
                <label>Encuadre de la foto <span className="muted" style={{ fontWeight: 400 }}>· arrastrá para centrar la cara</span></label>
                <FotoEncuadre
                  url={form.foto_url}
                  posX={form.foto_pos_x ?? 0.5}
                  posY={form.foto_pos_y ?? 0.5}
                  zoom={form.foto_zoom ?? 1}
                  onChange={(v) => setForm((f) => ({ ...f, ...v }))}
                />
              </div>
            )}

            <div className="form-grid">
              {/* N° de ficha: se puede cambiar después de creada (02-10-2026). No se
                  repite («001», «01» y «0001» cuentan como la misma) y se avisa MIENTRAS
                  se escribe, con el nombre de quien ya la tiene. A quien ya tenía
                  ficha no se le deja vacía: se cambia por otra, no se borra. */}
              <div className="form-row">
                <label>N° de ficha</label>
                <input className="input mono" value={form.numero_ficha ?? ''} maxLength={20}
                  onChange={(e) => setForm((f) => ({ ...f, numero_ficha: e.target.value.toUpperCase() }))}
                  placeholder="001"
                  style={duenoFicha || fichaVaciada ? { borderColor: 'var(--danger)' } : undefined} />
                {duenoFicha ? (
                  <small style={{ color: 'var(--danger)', marginTop: '.3rem', display: 'block' }}>
                    Esa ficha ya es de <strong>{duenoFicha.nombre} {duenoFicha.apellido ?? ''}</strong> (ficha {duenoFicha.numero_ficha}). No puede haber dos personas con la misma.
                  </small>
                ) : fichaVaciada ? (
                  <small style={{ color: 'var(--danger)', marginTop: '.3rem', display: 'block' }}>{fichaVaciada}</small>
                ) : (
                  <small className="hint muted">
                    Mínimo {MIN_FICHA} caracteres (ej.: <strong>001</strong>, <strong>A01</strong>, <strong>MGG-015</strong>). No se repite: «001», «01» y «0001» cuentan como la misma.
                    {editId && fichaAnterior ? ' Se puede cambiar por otra; es el número con el que figura en nómina y en el carnet.' : null}
                  </small>
                )}
              </div>
              <div className="form-row"><label>Nombre *</label><input className="input" autoFocus value={form.nombre} onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))} required /></div>
              <div className="form-row"><label>Apellido</label><input className="input" value={form.apellido ?? ''} onChange={(e) => setForm((f) => ({ ...f, apellido: e.target.value }))} /></div>
              <div className="form-row">
                <label>Cédula</label>
                <input className="input" value={form.cedula ?? ''} onChange={(e) => setForm((f) => ({ ...f, cedula: sanitizarCedula(e.target.value) }))}
                  placeholder="V-12345678" maxLength={11} inputMode="numeric"
                  style={duenoCedula ? { borderColor: 'var(--danger)' } : undefined} />
                {/* La cédula no se repite. Se avisa MIENTRAS se escribe, con el
                    nombre de quien ya la tiene: un error al guardar llega tarde. */}
                {duenoCedula && (
                  <small style={{ color: 'var(--danger)', marginTop: '.3rem', display: 'block' }}>
                    Esa cédula ya es de <strong>{duenoCedula.nombre} {duenoCedula.apellido ?? ''}</strong>. No puede haber dos fichas con la misma.
                  </small>
                )}
              </div>
              <div className="form-row">
                <label>RIF</label>
                <input className="input mono" value={form.rif ?? ''} onChange={(e) => setForm((f) => ({ ...f, rif: sanitizarRif(e.target.value) }))}
                  placeholder="V-12345678-9" maxLength={13} />
                <small className="hint muted">Para la constancia de trabajo y las retenciones. Se puede corregir al editar.</small>
              </div>
              {/* Los papeles ya no se cargan acá: tienen su propia ventana, que
                  necesita la ficha creada para saber de quién son. */}
              <div className="form-row">
                <label>📁 Documentación (cédula, RIF, currículum)</label>
                {editId ? (
                  <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="badge">{resumenDocumentos(docsPorPersona.get(editId) ?? [])} cargados</span>
                    <button type="button" className="btn btn-sm btn-ghost"
                      onClick={() => { const p = lista.find((x) => x.id === editId); if (p) { cerrarForm(); setDocsPersona(p); } }}>
                      📁 Abrir documentación
                    </button>
                  </div>
                ) : (
                  <small className="hint muted">
                    Primero guardá la ficha. Después, con el botón <strong>📁</strong> del listado se cargan
                    la <strong>cédula</strong>, el <strong>RIF</strong> y el <strong>currículum</strong>.
                  </small>
                )}
                {editId && <small className="hint muted">Quedan en un depósito privado: se abren con un enlace temporal, no con una dirección pública.</small>}
              </div>
              {editId ? (
                /* 04-11-2026 (como en GT): en una ficha que ya existe el cargo se cambia desde 🧭,
                   con fecha y motivo, y queda en el histórico de cargos (como el sueldo). */
                <div className="form-row">
                  <label>Cargo</label>
                  <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input className="input" readOnly tabIndex={-1} value={form.cargo ?? ''} style={{ maxWidth: 240, opacity: .75 }} />
                    {canWrite && (
                      <button type="button" className="btn btn-sm btn-ghost"
                        onClick={() => { const pe = lista.find((x) => x.id === editId); if (pe) { cerrarForm(); setCargoPersona(pe); } }}>
                        🧭 Cambiar cargo
                      </button>
                    )}
                  </div>
                  <small className="muted">Se cambia desde 🧭, con fecha y motivo, y queda en el histórico de cargos.</small>
                </div>
              ) : (
                <ComboConAgregar
                  label="Cargo" valor={form.cargo ?? ''} opciones={cargos}
                  onChange={(v) => setForm((f) => ({ ...f, cargo: v }))}
                  hint="Elegí de la lista o agregá uno nuevo (queda guardado)." />
              )}
              {cambiaCargo && (
                <div className="card" style={{ margin: '.2rem 0 .6rem', padding: '.6rem .75rem', borderColor: 'var(--brand, #ff8a00)' }}>
                  <div style={{ fontWeight: 700, marginBottom: '.35rem' }}>🔁 Cambio de cargo: {cargoOriginal || '—'} → {form.cargo}</div>
                  <div className="form-grid">
                    <div className="form-row"><label>Fecha del cambio</label>
                      <input className="input" type="date" value={fechaCargo} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setFechaCargo(e.target.value)} /></div>
                    <div className="form-row"><label>Motivo del cambio</label>
                      <input className="input" value={motivoCargo} onChange={(e) => setMotivoCargo(e.target.value)} placeholder="Ascenso, reubicación, reestructuración…" /></div>
                  </div>
                  <small className="hint muted">Queda en el histórico de cargos de la persona.</small>
                </div>
              )}
              <ComboConAgregar
                label="Departamento" valor={form.departamento ?? ''} opciones={departamentos}
                onChange={(v) => setForm((f) => ({ ...f, departamento: v }))}
                hint="Toma los de Usuarios; podés agregar uno nuevo." />
              <div className="form-row">
                <label>Sueldo base mensual (USD)</label>
                <input className="input mono" type="number" min={0} step="any" value={form.sueldo_base ?? 0}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setForm((f) => ({ ...f, sueldo_base: v }));
                    // El tipo se sugiere solo según hacia dónde se mueve; se puede cambiar.
                    if (editId) setTipoSueldo(tipoSugerido(sueldoOriginal, v));
                  }} placeholder="0,00" />
              </div>
              {/* Cambió el sueldo: acá se explica por qué. Es lo que queda en el historial.
                  Va PEGADO al campo del sueldo y SIN autoFocus (05-10-2026): con
                  autoFocus, al escribir «800» sobre «8» el cuadro aparecía con la
                  primera tecla, se robaba el cursor y el resto del número caía en el
                  motivo. El sueldo nunca llegaba a cambiar. */}
              {editId && huboCambioSueldo(sueldoOriginal, form.sueldo_base) && (
                <div className="card" style={{ borderColor: 'var(--warning)', margin: '.2rem 0 .6rem', gridColumn: '1 / -1' }}>
                  <div style={{ fontWeight: 700, marginBottom: '.2rem' }}>💵 Estás cambiando el sueldo</div>
                  <div className="muted mono" style={{ fontSize: '.84rem', marginBottom: '.5rem' }}>
                    {textoVariacion(variacionSueldo(sueldoOriginal, form.sueldo_base))}
                  </div>
                  <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                    <div className="form-row" style={{ flex: '1 1 190px', margin: 0 }}>
                      <label>¿Qué tipo de cambio es?</label>
                      <select className="select" value={tipoSueldo} onChange={(e) => setTipoSueldo(e.target.value as TipoCambioSueldo)}>
                        {TIPOS_CAMBIO_SUELDO.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                      </select>
                      <small className="hint muted">{TIPOS_CAMBIO_SUELDO.find((t) => t.key === tipoSueldo)?.ayuda ?? ''}</small>
                    </div>
                    <div className="form-row" style={{ flex: '0 1 165px', margin: 0 }}>
                      <label>Rige desde</label>
                      <input className="input" type="date" value={vigenteDesde} onChange={(e) => setVigenteDesde(e.target.value)} />
                      <small className="hint muted">No siempre es hoy.</small>
                    </div>
                  </div>
                  <div className="form-row" style={{ marginBottom: 0 }}>
                    <label>¿Por qué cambia el sueldo? <span style={{ color: 'var(--danger)' }}>*</span></label>
                    <input className="input" value={motivoSueldo} onChange={(e) => setMotivoSueldo(e.target.value)}
                      placeholder="Ej.: aumento acordado en la reunión del 15/09" />
                    <small className="hint muted">
                      Queda en el historial de la persona, con la fecha y con tu nombre. Un aumento y una corrección
                      de un error se ven igual en la ficha: el motivo es lo que los distingue.
                    </small>
                  </div>
                </div>
              )}

              <div className="form-row">
                <label>Fecha de ingreso</label>
                <FechaVe
                  value={form.fecha_ingreso ?? ''}
                  onChange={(iso) => setForm((x) => ({ ...x, fecha_ingreso: iso }))}
                  futuro={false} minAnio={1950}
                  ayuda={form.fecha_ingreso
                    ? <>Antigüedad: <strong>{antiguedad(form.fecha_ingreso)}</strong></>
                    : 'dd/mm/aaaa · de acá sale la antigüedad'}
                />
              </div>
              <VenceCarnetCampo value={form.carnet_vence ?? ''} onChange={(v) => setForm((x) => ({ ...x, carnet_vence: v }))} />
              <div className="form-row"><label>Teléfono celular</label><input className="input mono" value={form.telefono ?? ''} onChange={(e) => setForm((f) => ({ ...f, telefono: e.target.value }))} placeholder="0414-1234567" inputMode="tel" /></div>
              <div className="form-row">
                <label>Teléfono local / habitación</label>
                <input
                  className="input mono"
                  value={form.ficha_bancaria?.telefono_local ?? ''}
                  onChange={(e) => patchFichaBancaria({ telefono_local: e.target.value })}
                  placeholder="0286-9612345"
                  inputMode="tel"
                />
              </div>
              {/* El correo se guarda en minúsculas al grabar: así el mismo
                  correo cargado por dos personas distintas queda igual. */}
              <div className="form-row">
                <label>Correo electrónico</label>
                <input className="input" type="email" value={form.correo ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, correo: e.target.value }))}
                  placeholder="nombre@gmail.com" inputMode="email" autoComplete="off" />
                {errorCorreo(form.correo)
                  ? <small style={{ color: 'var(--danger)' }}>{errorCorreo(form.correo)}</small>
                  : <small className="hint muted">Opcional. Puede repetirse: hay familias con una sola cuenta.</small>}
              </div>
              {/* El nombre y el parentesco, separados: juntos en un solo campo
                  no se puede buscar «todos los que dejaron a un hijo de contacto». */}
              <div className="form-row">
                <label>Contacto de emergencia</label>
                <input className="input" value={form.contacto_emergencia ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, contacto_emergencia: e.target.value }))}
                  placeholder="Nombre y apellido" />
              </div>
              <div className="form-row">
                <label>Parentesco</label>
                <SearchSelect
                  options={parentescosContacto}
                  value={form.contacto_emergencia_parentesco ?? ''}
                  onChange={(v) => setForm((f) => ({ ...f, contacto_emergencia_parentesco: v }))}
                  placeholder="Buscar o escribir…"
                  allowCreate
                  sinPreseleccion
                />
                <small className="hint muted">Se busca escribiendo. Si no está en la lista, se escribe y queda para la próxima.</small>
              </div>
              <div className="form-row"><label>Tel. de emergencia</label><input className="input mono" value={form.contacto_emergencia_tlf ?? ''} onChange={(e) => setForm((f) => ({ ...f, contacto_emergencia_tlf: e.target.value }))} placeholder="0414-1234567" inputMode="tel" /></div>
            </div>

            {/* ── Datos bancarios (03-11-2026, como en GT): pago móvil, transferencia, Binance y TRC20.
                En una persona que ya existe cada cambio se guarda en el momento. */}
            <div className="card" style={{ margin: '.6rem 0' }}>
              <div className="card-title" style={{ marginBottom: '.5rem' }}>🏦 Datos bancarios</div>
              <DatosBancariosPersona personalId={editId} canWrite={canWrite} />
            </div>

            {/* ── Condiciones de salud ──
                Va en su propio bloque y no mezclado con el resto de la ficha:
                es lo que se lee al escanear el QR del carnet cuando la persona
                no puede contestar por sí misma. */}
            <div className="card" style={{ margin: '.6rem 0' }}>
              <div style={{ fontWeight: 700, marginBottom: '.15rem' }}>🩺 Condiciones de salud</div>
              <div className="muted" style={{ fontSize: '.82rem', marginBottom: '.6rem' }}>
                Se imprime en el carnet y se muestra al <strong>escanear su QR</strong>, para que puedan atenderlo en una emergencia.
                Lo que quede <strong>sin responder</strong> se muestra como «—»: no es lo mismo que decir que no tiene.
              </div>
              <PreguntaSalud
                pregunta="¿Padece alguna alergia?"
                respuesta={form.tiene_alergias ?? null}
                onRespuesta={(v) => setForm((f) => ({ ...f, tiene_alergias: v, alergias_detalle: v === true ? (f.alergias_detalle ?? '') : '' }))}
                detalle={form.alergias_detalle ?? ''}
                onDetalle={(v) => setForm((f) => ({ ...f, alergias_detalle: v }))}
                ayuda="¿A qué? Medicamentos, alimentos, picaduras, polvo…"
              />
              <PreguntaSalud
                pregunta="¿Padece alguna enfermedad?"
                respuesta={form.tiene_enfermedad ?? null}
                onRespuesta={(v) => setForm((f) => ({ ...f, tiene_enfermedad: v, enfermedad_detalle: v === true ? (f.enfermedad_detalle ?? '') : '' }))}
                detalle={form.enfermedad_detalle ?? ''}
                onDetalle={(v) => setForm((f) => ({ ...f, enfermedad_detalle: v }))}
                ayuda="¿Cuál? Indicá también el tratamiento que recibe"
              />
            </div>

            {/* ── Datos personales de la ficha tecnica ── */}
            <div className="card" style={{ margin: '.7rem 0', padding: '.7rem .8rem' }}>
              <div style={{ fontWeight: 700, marginBottom: '.5rem' }}>🪪 Datos personales</div>
              <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>
                <div className="form-row" style={{ flex: '0 1 150px', margin: 0 }}>
                  <label>Género</label>
                  <select className="select" value={form.genero ?? ''} onChange={(e) => setForm((x) => ({ ...x, genero: e.target.value }))}>
                    <option value="">— sin cargar —</option>
                    {GENEROS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                  </select>
                </div>
                <div className="form-row" style={{ flex: '0 1 160px', margin: 0 }}>
                  <label>Estado civil</label>
                  <select className="select" value={form.estado_civil ?? ''} onChange={(e) => setForm((x) => ({ ...x, estado_civil: e.target.value }))}>
                    <option value="">— sin cargar —</option>
                    {ESTADOS_CIVILES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </div>
                <div className="form-row" style={{ flex: '0 1 210px', margin: 0 }}>
                  <label>Fecha de nacimiento</label>
                  {/* Se escribe a mano en dd/mm/aaaa o se elige en el calendario.
                      La EDAD no se guarda: sale de acá y se actualiza sola. */}
                  <FechaVe
                    value={form.fecha_nacimiento ?? ''}
                    onChange={(iso) => setForm((x) => ({ ...x, fecha_nacimiento: iso }))}
                    futuro={false} minAnio={1900}
                    ayuda={form.fecha_nacimiento
                      ? <>Edad: <strong>{textoEdad(form.fecha_nacimiento)}</strong></>
                      : 'dd/mm/aaaa · de acá sale la edad'}
                  />
                </div>
                <div className="form-row" style={{ flex: '0 1 120px', margin: 0 }}>
                  <label>Grupo sanguíneo</label>
                  <select className="select" value={form.grupo_sanguineo ?? ''} onChange={(e) => setForm((x) => ({ ...x, grupo_sanguineo: e.target.value }))}>
                    <option value="">—</option>
                    {GRUPOS_SANGUINEOS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div className="form-row" style={{ flex: '1 1 100%', margin: 0 }}>
                  <label>Grado de instrucción</label>
                  {/* Casillas y no un desplegable: se marca TODO lo que la persona
                      cursó, que es como viene escrito en el papel del ingreso. La
                      ficha técnica y la constancia siguen imprimiendo uno solo —el
                      más alto—, que se calcula al guardar (ver `gradoMasAlto`). */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem .9rem' }}>
                    {GRADOS_INSTRUCCION.filter((g) => g.key !== 'ninguno').map((g) => {
                      const marcado = (form.grados_instruccion ?? []).includes(g.key);
                      return (
                        <label key={g.key} style={{ display: 'flex', alignItems: 'center', gap: '.35rem', cursor: 'pointer', fontSize: '.86rem', textTransform: 'none', fontWeight: 400 }}>
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={(e) => setForm((x) => {
                              const previos = x.grados_instruccion ?? [];
                              return {
                                ...x,
                                grados_instruccion: e.target.checked
                                  ? [...previos, g.key]
                                  : previos.filter((k) => k !== g.key),
                              };
                            })}
                          />
                          {g.codigo ? `${g.codigo} · ${g.label}` : g.label}
                        </label>
                      );
                    })}
                  </div>
                  <span className="hint muted">
                    Marcá todos los que cursó. {gradoMasAlto(form.grados_instruccion)
                      ? <>En la ficha y la constancia va el más alto: <strong>{etiquetaGradoInstruccion(gradoMasAlto(form.grados_instruccion))}</strong>.</>
                      : 'Sin estudios formales si no marcás ninguno.'}
                  </span>
                </div>
                <div className="form-row" style={{ flex: '2 1 260px', margin: 0 }}>
                  <label>Título obtenido</label>
                  <input
                    className="input"
                    value={form.titulo_obtenido ?? ''}
                    onChange={(e) => setForm((x) => ({ ...x, titulo_obtenido: e.target.value.toUpperCase() }))}
                    placeholder="Ej.: TSU EN MECÁNICA · BACHILLER EN CIENCIAS"
                  />
                </div>
                <div className="form-row" style={{ flex: '1 1 180px', margin: 0 }}>
                  <label>Nacionalidad</label>
                  <SearchSelect
                    options={nacionalidades}
                    value={form.nacionalidad ?? ''}
                    onChange={(v) => setForm((x) => ({ ...x, nacionalidad: v.toUpperCase() }))}
                    placeholder="Buscar o escribir…"
                    allowCreate
                    sinPreseleccion
                  />
                  <small className="hint muted">Si no está, se escribe y queda para la próxima.</small>
                </div>
                <div className="form-row" style={{ flex: '1 1 180px', margin: 0 }}>
                  <label>País de nacimiento</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.pais_nacimiento ?? ''}
                    onChange={(v) => patchFichaBancaria({ pais_nacimiento: v })}
                    options={[{ value: '', label: 'Automático según nacionalidad' }, ...PAISES_BANCO.map((p) => ({ value: p.codigo, label: p.etiqueta }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
              </div>
              <div className="form-row" style={{ marginBottom: 0, marginTop: '.5rem' }}>
                <label>Dirección general (resumen carnet / ficha)</label>
                <input className="input" value={form.direccion ?? ''}
                  onChange={(e) => setForm((x) => ({ ...x, direccion: e.target.value }))}
                  placeholder="Ciudad, sector, calle… (si queda vacío se arma sola con el desglose de abajo)" />
              </div>
            </div>

            {/* ── DIRECCIÓN DESGLOSADA Y DATOS BANCARIOS PARA CARGA MASIVA - NÓMINA ── */}
            <div className="card" style={{ margin: '.7rem 0', padding: '.7rem .8rem' }}>
              <div style={{ fontWeight: 700, marginBottom: '.15rem' }}>🏠 Dirección detallada y códigos para Carga Masiva - Nómina</div>
              <div className="muted" style={{ fontSize: '.81rem', marginBottom: '.65rem' }}>
                Estos campos nutren directamente la pestaña <strong>CARGA MASIVA - NOMINA</strong> (Excel <code>MODELO</code>, <code>Hoja1</code>, CSV, PDF y resumen <code>.TXT</code>). Si algún código queda en «Automático», el reporte lo deduce sin fallar.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.55rem' }}>
                <div className="form-row" style={{ margin: 0, gridColumn: 'span 2' }}>
                  <label>Calle / Avenida</label>
                  <input
                    className="input"
                    maxLength={35}
                    value={form.ficha_bancaria?.calle_avenida ?? ''}
                    onChange={(e) => patchFichaBancaria({ calle_avenida: e.target.value.toUpperCase() })}
                    placeholder="Ej.: AV. PASEO CARONI / CALLE BOLIVAR"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Casa / Edificio / Manzana</label>
                  <input
                    className="input"
                    maxLength={15}
                    value={form.ficha_bancaria?.casa_edificio ?? ''}
                    onChange={(e) => patchFichaBancaria({ casa_edificio: e.target.value.toUpperCase() })}
                    placeholder="Ej.: CASA / EDIF DIMASE / MZ 4"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Piso / Nivel</label>
                  <input
                    className="input mono"
                    maxLength={5}
                    value={form.ficha_bancaria?.piso_nivel ?? ''}
                    onChange={(e) => patchFichaBancaria({ piso_nivel: e.target.value.toUpperCase() })}
                    placeholder="PB, 1, 2…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>N° Casa / Apto / Ofic. / Local</label>
                  <input
                    className="input mono"
                    maxLength={15}
                    value={form.ficha_bancaria?.apto_local ?? ''}
                    onChange={(e) => patchFichaBancaria({ apto_local: e.target.value.toUpperCase() })}
                    placeholder="Ej.: 12, 4B, S/N"
                  />
                </div>
                <div className="form-row" style={{ margin: 0, gridColumn: 'span 2' }}>
                  <label>Punto de referencia</label>
                  <input
                    className="input"
                    maxLength={30}
                    value={form.ficha_bancaria?.referencia ?? ''}
                    onChange={(e) => patchFichaBancaria({ referencia: e.target.value.toUpperCase() })}
                    placeholder="Ej.: FRENTE AL MODULO / DIAGONAL A…"
                  />
                </div>

                <div className="form-row" style={{ margin: 0 }}>
                  <label>Región</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.region ?? ''}
                    onChange={(v) => patchFichaBancaria({ region: v })}
                    options={[{ value: '', label: "Automático (09 · Guayana)" }, ...REGIONES_BANCO.map((r) => ({ value: r.codigo, label: `${r.codigo} · ${r.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Estado</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.estado_geo ?? ''}
                    onChange={(v) => patchFichaBancaria({ estado_geo: v })}
                    options={[{ value: '', label: "Automático (07 · Bolívar)" }, ...ESTADOS_BANCO.map((es) => ({ value: es.codigo, label: `${es.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Ciudad</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.ciudad ?? ''}
                    onChange={(v) => patchFichaBancaria({ ciudad: v })}
                    options={[{ value: '', label: "Automático según dirección" }, ...CIUDADES_BANCO.map((c) => ({ value: c.codigo, label: `${c.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Municipio</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.municipio ?? ''}
                    onChange={(v) => patchFichaBancaria({ municipio: v })}
                    options={[{ value: '', label: "Automático según dirección" }, ...MUNICIPIOS_BANCO.map((m) => ({ value: m.codigo, label: `${m.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0, gridColumn: 'span 2' }}>
                  <label>Parroquia (código 6 dígitos)</label>
                  <SearchSelect
                    pageSize={15}
                    options={parroquiasOpciones}
                    value={form.ficha_bancaria?.parroquia ?? ''}
                    onChange={(v) => patchFichaBancaria({ parroquia: v })}
                    placeholder="Automático según dirección (ej. 070106 Unare)…"
                    allowCreate
                    sinPreseleccion
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Zona postal</label>
                  <input
                    className="input mono"
                    maxLength={10}
                    value={form.ficha_bancaria?.zona_postal ?? ''}
                    onChange={(e) => patchFichaBancaria({ zona_postal: e.target.value.replace(/\D/g, '') })}
                    placeholder="8050"
                    inputMode="numeric"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Condición del inmueble</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.condicion_inmueble ?? ''}
                    onChange={(v) => patchFichaBancaria({ condicion_inmueble: v as FichaBancariaPersonal['condicion_inmueble'] })}
                    options={[{ value: '', label: "Automático (1 · Propia)" }, ...CONDICIONES_INMUEBLE_BANCO.map((c) => ({ value: c.codigo, label: `${c.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Tipo de vivienda</label>
                  <SearchSelect
                    pageSize={15}
                    value={form.ficha_bancaria?.tipo_vivienda ?? ''}
                    onChange={(v) => patchFichaBancaria({ tipo_vivienda: v as FichaBancariaPersonal['tipo_vivienda'] })}
                    options={[{ value: '', label: "Automático (1 · Casa)" }, ...TIPOS_VIVIENDA_BANCO.map((t) => ({ value: t.codigo, label: `${t.etiqueta}` }))]}
                    placeholder="Buscar por código o nombre…"
                  />
                </div>
                <div className="form-row" style={{ margin: 0 }}>
                  <label>Tiempo de residencia (años)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    max={99}
                    value={form.ficha_bancaria?.tiempo_residencia ?? ''}
                    onChange={(e) => patchFichaBancaria({ tiempo_residencia: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                    placeholder="1"
                  />
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border)', marginTop: '.75rem', paddingTop: '.65rem' }}>
                <div style={{ fontWeight: 600, fontSize: '.82rem', marginBottom: '.5rem', color: 'var(--primary)' }}>
                  🏦 Cuenta nómina (20 dígitos para el TXT Hoja1) y clasificación bancaria
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.55rem' }}>
                  <div className="form-row" style={{ margin: 0, gridColumn: 'span 2' }}>
                    <label>
                      Cuenta bancaria nómina (20 dígitos){' '}
                      <span className="mono muted" style={{ fontWeight: 400 }}>
                        ({String(form.ficha_bancaria?.cuenta_nomina ?? '').replace(/\D/g, '').length}/20)
                      </span>
                    </label>
                    <input
                      className="input mono"
                      maxLength={20}
                      value={form.ficha_bancaria?.cuenta_nomina ?? ''}
                      onChange={(e) => patchFichaBancaria({ cuenta_nomina: e.target.value.replace(/\D/g, '').slice(0, 20) })}
                      placeholder="01630000000000000000 (opcional si es apertura nueva)"
                      inputMode="numeric"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Profesión bancaria</label>
                    <SearchSelect
                      pageSize={15}
                      options={profesionesOpciones}
                      value={form.ficha_bancaria?.profesion_codigo ?? ''}
                      onChange={(v) => patchFichaBancaria({ profesion_codigo: v.toUpperCase() })}
                      placeholder="Automático según título/cargo…"
                      allowCreate
                      sinPreseleccion
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Tipo de cargo bancario</label>
                    <SearchSelect
                      pageSize={15}
                      options={tiposCargoOpciones}
                      value={form.ficha_bancaria?.tipo_cargo_codigo ?? ''}
                      onChange={(v) => patchFichaBancaria({ tipo_cargo_codigo: v })}
                      placeholder="Automático según cargo…"
                      allowCreate
                      sinPreseleccion
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Fuente de ingreso</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.fuente_ingreso ?? ''}
                      onChange={(v) => patchFichaBancaria({ fuente_ingreso: v as FichaBancariaPersonal['fuente_ingreso'] })}
                      options={[{ value: '', label: "1 · SUELDO (Por defecto)" }, ...FUENTES_INGRESO_BANCO.map((fi) => ({ value: fi.codigo, label: `${fi.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Tipo de contrato</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.tipo_contrato ?? ''}
                      onChange={(v) => patchFichaBancaria({ tipo_contrato: v as FichaBancariaPersonal['tipo_contrato'] })}
                      options={[{ value: '', label: "Según lote (2 · Indefinido)" }, ...TIPOS_CONTRATO_BANCO.map((tc) => ({ value: tc.codigo, label: `${tc.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Tipo de nómina</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.tipo_nomina ?? ''}
                      onChange={(v) => patchFichaBancaria({ tipo_nomina: v as FichaBancariaPersonal['tipo_nomina'] })}
                      options={[{ value: '', label: "Según lote (B · Quincenal)" }, ...TIPOS_NOMINA_BANCO.map((tn) => ({ value: tn.codigo, label: `${tn.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Tipo de cuenta</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.tipo_cuenta ?? ''}
                      onChange={(v) => patchFichaBancaria({ tipo_cuenta: v as FichaBancariaPersonal['tipo_cuenta'] })}
                      options={[{ value: '', label: "Según lote (CCVI · Cta. Virtual)" }, ...TIPOS_CUENTA_BANCO.map((tc) => ({ value: tc.codigo, label: `${tc.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Oficina principal</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.oficina_principal ?? ''}
                      onChange={(v) => patchFichaBancaria({ oficina_principal: v })}
                      options={[{ value: '', label: "Según lote (0405 · Pto. Ordaz)" }, ...OFICINAS_BANCARIAS.map((o) => ({ value: o.codigo, label: `${o.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                  <div className="form-row" style={{ margin: 0 }}>
                    <label>Oficina secundaria</label>
                    <SearchSelect
                      pageSize={15}
                      value={form.ficha_bancaria?.oficina_secundaria ?? ''}
                      onChange={(v) => patchFichaBancaria({ oficina_secundaria: v })}
                      options={[{ value: '', label: "Según lote (0405 · Pto. Ordaz)" }, ...OFICINAS_BANCARIAS.map((o) => ({ value: o.codigo, label: `${o.etiqueta}` }))]}
                      placeholder="Buscar por código o nombre…"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ── ÚLTIMO TRABAJO ──
                Lo que se le pregunta a cualquiera que entra y hasta ahora se
                quedaba en el papel: dónde estuvo, qué hacía, cuánto aguantó y
                cuánto cobraba. Sirve para ubicar el cargo y para saber si el
                sueldo que se le ofrece tiene sentido contra lo que venía ganando. */}
            <div className="card" style={{ margin: '.7rem 0', padding: '.7rem .8rem' }}>
              <div style={{ fontWeight: 700, marginBottom: '.5rem' }}>💼 Último trabajo</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', alignItems: 'flex-end' }}>
                <div className="form-row" style={{ flex: '2 1 220px', margin: 0 }}>
                  <label>Dónde estuvo</label>
                  <input className="input" value={form.trabajo_anterior_empresa ?? ''}
                    onChange={(e) => setForm((x) => ({ ...x, trabajo_anterior_empresa: e.target.value.toUpperCase() }))}
                    placeholder="Empresa o taller" />
                </div>
                <div className="form-row" style={{ flex: '2 1 200px', margin: 0 }}>
                  <label>Cargo</label>
                  <input className="input" value={form.trabajo_anterior_cargo ?? ''}
                    onChange={(e) => setForm((x) => ({ ...x, trabajo_anterior_cargo: e.target.value.toUpperCase() }))}
                    placeholder="Qué hacía ahí" />
                </div>
                <div className="form-row" style={{ flex: '1 1 150px', margin: 0 }}>
                  <label>Cuánto duró</label>
                  {/* Texto libre y no un número de meses: la gente contesta «2 años
                      y medio» o «como 8 meses», y obligar a un número exacto hace
                      que se invente uno. */}
                  <input className="input" value={form.trabajo_anterior_duracion ?? ''}
                    onChange={(e) => setForm((x) => ({ ...x, trabajo_anterior_duracion: e.target.value }))}
                    placeholder="Ej.: 2 años y 3 meses" />
                </div>
                <div className="form-row" style={{ flex: '1 1 130px', margin: 0 }}>
                  <label>Último sueldo</label>
                  <DecimalInput value={form.trabajo_anterior_sueldo ?? 0}
                    onChange={(v) => setForm((x) => ({ ...x, trabajo_anterior_sueldo: v ?? 0 }))} />
                </div>
                <div className="form-row" style={{ flex: '0 1 100px', margin: 0 }}>
                  <label>Moneda</label>
                  <select className="select" value={form.trabajo_anterior_moneda ?? 'USD'}
                    onChange={(e) => setForm((x) => ({ ...x, trabajo_anterior_moneda: e.target.value }))}>
                    <option value="USD">$ USD</option>
                    <option value="BS">Bs</option>
                  </select>
                </div>
              </div>
              <small className="hint muted">
                Si es su primer trabajo, se deja vacío. Lo que se cargue acá sale en la ficha técnica
                y en la hoja de ingreso.
              </small>
            </div>

            {/* ── CARGA FAMILIAR ── */}
            <div className="card" style={{ margin: '.7rem 0', padding: '.7rem .8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.5rem' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>👨‍👩‍👧 CARGA FAMILIAR</div>
                  <small className="hint muted">
                    De acá sale quién tiene hijos: no se pregunta aparte, para que no pueda decir
                    una cosa la casilla y otra la lista.
                  </small>
                </div>
                <button type="button" className="btn btn-sm btn-ghost" onClick={agregarFila}>+ Agregar familiar</button>
              </div>

              {!familiaForm.length && (
                <small className="hint muted">Sin carga familiar cargada. Con <strong>+ Agregar familiar</strong> se suman hijos, cónyuge y quien corresponda.</small>
              )}

              {familiaForm.map((fam, i) => (
                <div key={i} style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'flex-end', padding: '.45rem 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <div className="form-row" style={{ flex: '2 1 170px', margin: 0 }}>
                    <label style={{ fontSize: '.72rem' }}>Nombre y apellido</label>
                    <input className="input" value={fam.nombre} onChange={(e) => cambiarFila(i, { nombre: e.target.value })} placeholder="Nombre del familiar" />
                  </div>
                  <div className="form-row" style={{ flex: '0 1 140px', margin: 0 }}>
                    <label style={{ fontSize: '.72rem' }}>Parentesco</label>
                    <select className="select" value={fam.parentesco} onChange={(e) => cambiarFila(i, { parentesco: e.target.value as Parentesco })}>
                      {PARENTESCOS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                    </select>
                  </div>
                  <div className="form-row" style={{ flex: '0 1 195px', margin: 0 }}>
                    <label style={{ fontSize: '.72rem' }}>Fecha de nacimiento</label>
                    <FechaVe
                      value={fam.fechaNacimiento}
                      onChange={(iso) => cambiarFila(i, { fechaNacimiento: iso })}
                      futuro={false} minAnio={1900}
                      ayuda={fam.fechaNacimiento ? textoEdad(fam.fechaNacimiento) : undefined}
                    />
                  </div>
                  <div className="form-row" style={{ flex: '0 1 120px', margin: 0 }}>
                    <label style={{ fontSize: '.72rem' }}>Género</label>
                    <select className="select" value={fam.genero} onChange={(e) => cambiarFila(i, { genero: e.target.value as '' | Genero })}>
                      <option value="">—</option>
                      {GENEROS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                    </select>
                  </div>
                  <div className="form-row" style={{ flex: '1 1 140px', margin: 0 }}>
                    <label style={{ fontSize: '.72rem' }}>Observación</label>
                    <input className="input" value={fam.observacion} onChange={(e) => cambiarFila(i, { observacion: e.target.value })} placeholder="Opcional" />
                  </div>
                  <button type="button" className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }}
                    onClick={() => quitarFila(i)} title="Quitar">🗑</button>
                </div>
              ))}

              {familiaForm.length > 0 && (
                <small className="hint muted" style={{ display: 'block', marginTop: '.5rem' }}>
                  {familiaForm.length} familiar(es) · {familiaForm.filter((x) => x.parentesco === 'hijo').length} hijo(s).
                  Se guardan junto con la ficha.
                </small>
              )}
            </div>

            <small className="hint muted" style={{ display: 'block', marginTop: '.5rem' }}>El sueldo base es <strong>mensual</strong>; la quincena = 15 días (mitad). Queda guardado para precargar la nómina. El <strong>teléfono</strong> y el <strong>contacto de emergencia</strong> se incluyen en el <strong>QR del carnet</strong> (🪪).</small>
          </form>
        </Modal>
      )}

      {histPersona && <HistoricoPersonaModal persona={histPersona} onClose={() => setHistPersona(null)} />}
      {cargoPersona && (
        <HistorialCargoModal persona={cargoPersona} canWrite={canWrite} isAdmin={isAdmin} cargos={cargos} departamentos={departamentos}
          actor={actor} actorName={actorName ?? null} onClose={() => setCargoPersona(null)} onCambio={() => { void recargar(); }} />
      )}
      {sueldoPersona && <HistorialSueldoModal persona={sueldoPersona} canWrite={canWrite} isAdmin={isAdmin} actor={actor} actorName={actorName ?? null} onClose={() => setSueldoPersona(null)} />}
      {transferir && (
        <TransferirEmpresaModal persona={transferir} empresas={empresas} actor={actor} actorName={actorName ?? null}
          onClose={() => setTransferir(null)} onDone={() => { setTransferir(null); void recargar(); }} />
      )}
      {fichaPersona && (
        <FichaTecnicaModal persona={fichaPersona} onClose={() => setFichaPersona(null)}
          onTransferir={hayOtraNomina ? () => { const p = fichaPersona; setFichaPersona(null); setTransferir(p); } : undefined}
          onEditar={() => { const p = fichaPersona; setFichaPersona(null); editar(p); }} canWrite={canWrite}
          onCambiarEstado={() => { const p = fichaPersona; setFichaPersona(null); setCambioEstado({ p, motivo: '', guardando: false }); }} />
      )}
      {cambioEstado && (
        <Modal title={cambioEstado.p.activo ? '⏸ Dar de baja' : '▶ Reactivar en la empresa'} size="sm" onClose={() => !cambioEstado.guardando && setCambioEstado(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setCambioEstado(null)} disabled={cambioEstado.guardando}>Cancelar</button>
            <button className={`btn ${cambioEstado.p.activo ? 'btn-danger' : 'btn-success'}`} onClick={() => void confirmarCambioEstado()} disabled={cambioEstado.guardando}>
              {cambioEstado.guardando ? 'Guardando…' : cambioEstado.p.activo ? 'Sí, dar de baja' : 'Sí, reactivar'}
            </button>
          </>
        }>
          <p style={{ marginTop: 0, fontSize: '.9rem' }}>
            <strong>{cambioEstado.p.nombre} {cambioEstado.p.apellido}</strong>{cambioEstado.p.cargo ? ` · ${cambioEstado.p.cargo}` : ''}.
            {cambioEstado.p.activo
              ? ' Queda INACTIVO: sale de la nómina, de los descansos y de las listas, pero la ficha y todo su histórico se conservan. Se puede reactivar cuando vuelva.'
              : ' Vuelve a estar ACTIVO: entra de nuevo en la nómina, los descansos y las listas, con la misma ficha, número y antigüedad.'}
          </p>
          <div className="form-row"><label htmlFor="rrhh-motivo-estado">Motivo (opcional)</label>
            <input id="rrhh-motivo-estado" className="input" value={cambioEstado.motivo} autoFocus
              onChange={(e) => setCambioEstado({ ...cambioEstado, motivo: e.target.value })}
              placeholder={cambioEstado.p.activo ? 'Renuncia, fin de contrato, despido…' : 'Vuelve a la empresa, reingreso por contrato, error al darlo de baja…'} /></div>
          <p className="muted" style={{ fontSize: '.78rem' }}>Queda anotado en el historial de la persona (eventos de RRHH) con la fecha de hoy.</p>
        </Modal>
      )}
      {docsPersona && (
        <DocumentacionModal persona={docsPersona} canWrite={canWrite} actor={actor} actorName={actorName ?? null}
          onClose={() => setDocsPersona(null)} onCambio={() => { void recargar(); }} />
      )}
      {carnetPersona && <CarnetModal persona={carnetPersona} onClose={() => setCarnetPersona(null)} />}
      {constanciaPersona && <ConstanciaModal persona={constanciaPersona} onClose={() => setConstanciaPersona(null)} />}
      {porBorrar && (
        <ConfirmDialog
          title="Eliminar del personal"
          message={`¿Eliminar a ${porBorrar.nombre} ${porBorrar.apellido ?? ''} de la nómina? No afecta los pagos ya hechos.`}
          confirmText="Eliminar" danger
          onConfirm={() => void confirmarBorrado()}
          onCancel={() => setPorBorrar(null)} />
      )}
    </div>
  );
}

/* ───────── Constancia de trabajo (PDF, vista previa) ───────── */
function ConstanciaModal({ persona, onClose }: { persona: Personal; onClose: () => void }) {
  const [dirigidoA, setDirigidoA] = useState('');
  const [lugar, setLugar] = useState('Puerto Ordaz, Estado Bolívar');
  const [incluirSalario, setIncluirSalario] = useState(true);
  const [generando, setGenerando] = useState(false);

  const faltan: string[] = [];
  if (!persona.cedula) faltan.push('cédula');
  if (!persona.cargo) faltan.push('cargo');
  if (!persona.fecha_ingreso) faltan.push('fecha de ingreso');

  async function generar() {
    setGenerando(true);
    try {
      await descargarConstanciaTrabajoPdf(persona, { dirigidoA: dirigidoA.trim(), lugar: lugar.trim() || 'Puerto Ordaz, Estado Bolívar', incluirSalario });
      onClose();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar la constancia', 'error'); }
    finally { setGenerando(false); }
  }

  return (
    <Modal title={`Constancia de trabajo · ${persona.nombre} ${persona.apellido}`} size="md" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={generando}>Cancelar</button>
        <button className="btn btn-primary" onClick={generar} disabled={generando}>{generando ? 'Generando…' : '📄 Ver constancia (vista previa)'}</button>
      </>
    }>
      {faltan.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--warning)', marginBottom: '.7rem', fontSize: '.85rem' }}>
          ⚠️ Este registro no tiene <strong>{faltan.join(', ')}</strong>. Podés generarla igual (esos datos se omiten) o completarlos primero con ✎ Editar.
        </div>
      )}
      <div className="form-row">
        <label>Dirigida a (opcional)</label>
        <input className="input" value={dirigidoA} onChange={(e) => setDirigidoA(e.target.value)} placeholder="Vacío: la constancia no lleva destinatario" />
      </div>
      <div className="form-row">
        <label>Lugar de emisión</label>
        <input className="input" value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder="Puerto Ordaz, Estado Bolívar" />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.9rem', marginTop: '.3rem' }}>
        <input type="checkbox" checked={incluirSalario} onChange={(e) => setIncluirSalario(e.target.checked)} />
        Incluir el <strong>sueldo mensual</strong> {Number(persona.sueldo_base) > 0 ? <span className="mono muted">({money(persona.sueldo_base)})</span> : <span className="muted">(sin sueldo cargado)</span>}
      </label>
      <small className="hint muted" style={{ display: 'block', marginTop: '.5rem' }}>
        La fecha de emisión es la de hoy. El documento se abre en <strong>vista previa</strong> para revisar/imprimir.
      </small>
    </Modal>
  );
}

/* ───────── Vista previa + descarga del carnet (frente + reverso, PNG con QR) ───────── */
function CarnetModal({ persona, onClose }: { persona: Personal; onClose: () => void }) {
  const [frente, setFrente] = useState<string | null>(null);
  const [reverso, setReverso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bajando, setBajando] = useState<false | 1 | 2>(false);
  const [pdfModo, setPdfModo] = useState<ModoPdfCarnet | null>(null);
  /** El mismo formato en fondo blanco (para imprimir) o negro. */
  const [tema, setTema] = useState<TemaCarnet>('blanco');
  async function verPdf(modo: ModoPdfCarnet) {
    setPdfModo(modo);
    try { await carnetPdf(persona, modo, tema); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'); }
    finally { setPdfModo(null); }
  }

  useEffect(() => {
    let urls: string[] = [];
    let vivo = true;
    setFrente(null); setReverso(null); setError(null);
    Promise.all([generarFrenteBlob(persona, tema), generarReversoBlob(tema)])
      .then(([bf, br]) => {
        if (!vivo) return;
        const uf = URL.createObjectURL(bf);
        const ur = URL.createObjectURL(br);
        urls = [uf, ur];
        setFrente(uf); setReverso(ur);
      })
      .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo generar el carnet'); });
    return () => { vivo = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [persona, tema]);

  /** Una cara por vez: así cada archivo cae con su nombre y en el orden en que
      se manda a imprimir. Bajar las dos juntas hacía que el navegador ignorara
      la segunda descarga. */
  async function bajar(cara: 1 | 2) {
    setBajando(cara);
    try {
      if (cara === 1) await descargarFrente(persona, tema);
      else await descargarReverso(persona, tema);
      toast(cara === 1 ? 'Frente descargado' : 'Reverso descargado', 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo descargar', 'error'); }
    finally { setBajando(false); }
  }

  const imgStyle: CSSProperties = { width: 230, maxWidth: '100%', height: 'auto', borderRadius: 10, boxShadow: 'var(--shadow-md)' };
  const listo = !!frente && !!reverso;
  return (
    <Modal title={`Carnet · ${persona.nombre} ${persona.apellido}`} size="lg" onClose={onClose} footer={
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    }>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '.7rem' }}>
        {/* Fondo del carnet: mismo formato, blanco o negro. */}
        <div className="view-toggle" role="tablist" aria-label="Fondo del carnet">
          <button type="button" className={tema === 'blanco' ? 'active' : ''} onClick={() => setTema('blanco')}
            title="Fondo blanco: el que gasta menos tinta al imprimir">◻ Blanco</button>
          <button type="button" className={tema === 'negro' ? 'active' : ''} onClick={() => setTema('negro')}
            title="Fondo negro: los logos van sobre placas blancas">◼ Negro</button>
        </div>
        {error && <div className="card" style={{ borderColor: 'var(--danger)' }}><strong>Error:</strong> {error}</div>}
        {!error && !frente && <div className="muted" style={{ padding: '2rem' }}>Generando carnet…</div>}
        {/* Cada cara con su rótulo arriba y su descarga justo debajo: el botón
            está donde está la imagen que baja, no en un pie común donde hay que
            acordarse de cuál era cuál. */}
        <div style={{ display: 'flex', gap: '1.4rem', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'flex-start' }}>
          {frente && (
            <Cara rotulo="Frente" src={frente} alt="Frente del carnet" imgStyle={imgStyle}
              onBajar={() => bajar(1)} bajando={bajando === 1} deshabilitado={!listo || bajando !== false} />
          )}
          {reverso && (
            <Cara rotulo="Reverso" src={reverso} alt="Reverso del carnet" imgStyle={imgStyle}
              onBajar={() => bajar(2)} bajando={bajando === 2} deshabilitado={!listo || bajando !== false} />
          )}
        </div>
        {/* PDF para imprimir: carta con las dos caras a tamaño real, o tamaño carnet. */}
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button className="btn btn-primary" disabled={!listo || !!pdfModo} onClick={() => void verPdf('carta')}
            title="Hoja carta con frente y reverso a tamaño real y marcas de corte">
            {pdfModo === 'carta' ? 'Generando…' : '🖨 PDF para imprimir (hoja carta)'}
          </button>
          <button className="btn btn-ghost" disabled={!listo || !!pdfModo} onClick={() => void verPdf('tarjeta')}
            title="Dos páginas del tamaño exacto del carnet: para impresora de carnets o imprenta">
            {pdfModo === 'tarjeta' ? 'Generando…' : '🪪 PDF tamaño carnet'}
          </button>
        </div>
        <small className="hint muted" style={{ textAlign: 'center' }}>
          Medida estándar de carnet <strong>85,6 × 54&nbsp;mm (CR80)</strong>. PNG a 300&nbsp;DPI, <strong>uno por cara</strong>, formato Aliados CVM.
          Al imprimir el PDF, elegí <strong>tamaño real (100&nbsp;%)</strong>, sin «ajustar a la página», para que salga a la medida.
          El QR del frente se verifica en vivo: activo muestra sus datos; desactivado lleva al logo de la empresa.
        </small>
      </div>
    </Modal>
  );
}

/** Una cara del carnet: rótulo, imagen y su propio botón de descarga. */
function Cara({ rotulo, src, alt, imgStyle, onBajar, bajando, deshabilitado }: {
  rotulo: string; src: string; alt: string; imgStyle: CSSProperties;
  onBajar: () => void; bajando: boolean; deshabilitado: boolean;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '.5rem' }}>
      <div className="muted" style={{
        fontSize: '.72rem', fontWeight: 700, letterSpacing: '.09em', textTransform: 'uppercase',
      }}>{rotulo}</div>
      <img src={src} alt={alt} style={imgStyle} />
      <button className="btn btn-sm btn-primary" onClick={onBajar} disabled={deshabilitado}>
        {bajando ? 'Descargando…' : `⬇ ${rotulo} (PNG)`}
      </button>
    </div>
  );
}

/* ───────── Combo estilizado (select del sistema) con opción de agregar nuevo ───────── */
function ComboConAgregar({ label, valor, opciones, onChange, hint }: {
  label: string; valor: string; opciones: string[]; onChange: (v: string) => void; hint?: string;
}) {
  const [agregando, setAgregando] = useState(false);
  const [nuevo, setNuevo] = useState('');
  // Si el valor actual no está en el catálogo (p. ej. al editar), lo incluimos.
  const opts = valor && !opciones.includes(valor) ? [valor, ...opciones] : opciones;
  function confirmar() {
    const v = nuevo.trim();
    if (v) onChange(v);
    setNuevo(''); setAgregando(false);
  }
  return (
    <div className="form-row">
      <label>{label}</label>
      {agregando ? (
        <div style={{ display: 'flex', gap: '.3rem' }}>
          <input className="input" autoFocus value={nuevo} placeholder={`Nuevo ${label.toLowerCase()}…`}
            onChange={(e) => setNuevo(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } if (e.key === 'Escape') { setAgregando(false); setNuevo(''); } }} />
          <button type="button" className="btn btn-sm btn-primary" onClick={confirmar} title="Agregar">✓</button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setAgregando(false); setNuevo(''); }} title="Cancelar">✕</button>
        </div>
      ) : (
        <select className="select" value={valor}
          onChange={(e) => { if (e.target.value === '__nuevo__') setAgregando(true); else onChange(e.target.value); }}>
          <option value="">— elegir —</option>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          <option value="__nuevo__">+ Agregar nuevo…</option>
        </select>
      )}
      {hint && <small className="hint muted">{hint}</small>}
    </div>
  );
}

/* ───────── Histórico de pagos individuales de una persona ───────── */
/* ───────── Tarjeta del encabezado: un número que además filtra ─────────
   Es un <button> de verdad, no un <div> con onClick: así se llega con el
   tabulador, se activa con Enter y el lector de pantalla dice si está puesta
   (aria-pressed) en vez de leer un número suelto. */
function Tarjeta({ titulo, icono, valor, pie, color, activa, onClick }: {
  titulo: string; icono?: string; valor: number | string; pie: string;
  color?: string; activa?: boolean; onClick?: () => void;
}) {
  const borde = activa ? (color ?? 'var(--primary, #ff8a00)') : 'var(--border)';
  return (
    <button
      type="button"
      className="card"
      onClick={onClick}
      aria-pressed={!!activa}
      title={activa ? `Quitar el filtro «${titulo}»` : `Ver solo: ${titulo}`}
      style={{
        margin: 0, padding: '.6rem .75rem', textAlign: 'left', width: '100%',
        cursor: 'pointer', font: 'inherit',
        borderColor: borde,
        boxShadow: activa ? `inset 0 0 0 1px ${borde}` : 'none',
      }}>
      <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase', letterSpacing: '.03em' }}>
        {icono ? `${icono} ` : ''}{titulo}
      </div>
      <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 800, lineHeight: 1.1, color: color ?? 'inherit' }}>{valor}</div>
      <div className="muted" style={{ fontSize: '.72rem' }}>{pie}</div>
    </button>
  );
}

/* ───────── Ficha técnica: todo de una persona, en una hoja ───────── */
function FichaTecnicaModal({ persona, canWrite, onClose, onEditar, onCambiarEstado, onTransferir }: {
  persona: Personal; canWrite: boolean; onClose: () => void; onEditar: () => void; onCambiarEstado?: () => void; onTransferir?: () => void;
}) {
  const [familia, setFamilia] = useState<FamiliarPersonal[]>([]);
  const [docs, setDocs] = useState<DocumentoPersonal[]>([]);
  const [loading, setLoading] = useState(true);
  const [generando, setGenerando] = useState(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      listCargaFamiliar(persona.id).catch(() => [] as FamiliarPersonal[]),
      listDocumentosPersonal(persona.id).catch(() => [] as DocumentoPersonal[]),
    ]).then(([fam, dd]) => { if (vivo) { setFamilia(fam); setDocs(dd); } })
      .finally(() => { if (vivo) setLoading(false); });
    return () => { vivo = false; };
  }, [persona.id]);

  async function verPdf() {
    setGenerando(true);
    try { await verFichaTecnicaPdf(persona, familia); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar la ficha', 'error'); }
    finally { setGenerando(false); }
  }

  const emp = definicionEmpresa(persona.empresa);
  const emergencia = [persona.contacto_emergencia, persona.contacto_emergencia_parentesco]
    .map((x) => String(x ?? '').trim()).filter(Boolean).join(', ');

  return (
    <Modal title={`Ficha técnica · ${persona.nombre} ${persona.apellido}`} size="xl" onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
          {canWrite && <button className="btn btn-ghost" onClick={onEditar}>✎ Editar datos</button>}
          {canWrite && onTransferir && <button className="btn btn-ghost" onClick={onTransferir} title="Pasar a otra nómina">↔ Transferir</button>}
          {canWrite && onCambiarEstado && (persona.activo
            ? <button className="btn btn-ghost" onClick={onCambiarEstado} title="Queda inactivo; la ficha se conserva">⏸ Dar de baja</button>
            : <button className="btn btn-success" onClick={onCambiarEstado} title="Vuelve a la empresa">▶ Reactivar</button>)}
          <button className="btn btn-primary" onClick={() => void verPdf()} disabled={generando}>
            {generando ? 'Generando…' : '📄 Ver ficha en PDF'}
          </button>
        </>
      }>
      {/* Encabezado: quién es y en qué nómina está */}
      <div className="card" style={{ margin: '0 0 .75rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', borderLeft: `3px solid ${emp.color}` }}>
        <div style={{ width: 72, height: 82, borderRadius: 8, overflow: 'hidden', background: 'var(--bg-1)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: '2px solid var(--primary)' }}>
          {persona.foto_url
            ? <FotoCarnetImg valor={persona.foto_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <span className="muted" style={{ fontSize: '1.6rem' }}>👤</span>}
        </div>
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{persona.nombre} {persona.apellido}</div>
          <div className="muted" style={{ fontSize: '.84rem' }}>
            {numeroFicha(persona.numero_ficha)} · {persona.cargo || 'Sin cargo'} · {persona.departamento || 'Sin departamento'}
          </div>
          <div style={{ marginTop: '.3rem', display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
            <span className="badge" style={{ color: persona.activo ? 'var(--success)' : 'var(--muted)' }}>{persona.activo ? 'Activo' : 'Inactivo'}</span>
            <span className="badge" style={{ background: emp.color, color: '#fff' }}>Nómina {emp.label}</span>
            <span className="badge">{resumenDocumentos(docs)} papeles</span>
          </div>
        </div>
      </div>

      <BloqueFicha titulo="Identificación" pares={[
        ['Cédula', persona.cedula || '—'],
        ['RIF', persona.rif || '—'],
        ['Fecha de nacimiento', persona.fecha_nacimiento ? date(persona.fecha_nacimiento) : '—'],
        ['Edad', textoEdad(persona.fecha_nacimiento)],
        ['Grupo sanguíneo', persona.grupo_sanguineo || '—'],
        // Los grados marcados van todos; una ficha vieja sin casillas cae en el
        // grado único de siempre.
        ['Grado de instrucción',
          gradosTextoConCodigo(persona.grados_instruccion)
          || etiquetaGradoInstruccion(persona.grado_instruccion)],
        ['Título obtenido', persona.titulo_obtenido || '—'],
        ['Último trabajo', trabajoAnteriorTexto(persona) || '—'],
        ['Género', persona.genero ? labelGenero(persona.genero) : '—'],
        ['Nacionalidad', persona.nacionalidad || '—'],
        ['Estado civil', persona.estado_civil ? labelEstadoCivil(persona.estado_civil) : '—'],
      ]} />

      <HistoricoCargos persona={persona} canWrite={canWrite} />

      <BloqueFicha titulo="Contacto" pares={[
        ['Teléfono celular', persona.telefono || '—'],
        ...(leerFichaBancaria(persona.datos_pago).telefono_local
          ? [['Teléfono local', leerFichaBancaria(persona.datos_pago).telefono_local] as [string, string]]
          : []),
        ['Correo', persona.correo || '—'],
        ['En una emergencia, llamar a', [emergencia || null, persona.contacto_emergencia_tlf || null].filter(Boolean).join(' · ') || '—'],
        ['Dirección', persona.direccion || resumenDireccionFichaBancaria(leerFichaBancaria(persona.datos_pago)) || '—'],
        ...(resumenDireccionFichaBancaria(leerFichaBancaria(persona.datos_pago)) &&
        persona.direccion &&
        persona.direccion !== resumenDireccionFichaBancaria(leerFichaBancaria(persona.datos_pago))
          ? [['Desglose habitación', resumenDireccionFichaBancaria(leerFichaBancaria(persona.datos_pago))] as [string, string]]
          : []),
      ]} />

      {leerCuentas(persona.datos_pago).length > 0 && (
        <BloqueFicha titulo="Datos bancarios" pares={leerCuentas(persona.datos_pago).map((c) => {
          const i = infoTipo(c.tipo);
          return [`${i.label} (${i.moneda})${c.principal ? ' · principal' : ''}`, textoCuenta(c).split('\n').slice(1).join(' · ')] as [string, string];
        })} />
      )}

      {/* Antes de los datos laborales: es lo que hay que saber si a la persona
          le pasa algo, no un dato administrativo más. */}
      <BloqueFicha titulo="Condiciones de salud" pares={
        renglonesSalud(persona).map((r) => [r.etiqueta, r.valor] as [string, string])
      } />

      <BloqueFicha titulo="Datos laborales" pares={[
        ['Cargo', persona.cargo || '—'],
        ['Departamento', persona.departamento || '—'],
        ['Fecha de ingreso', persona.fecha_ingreso ? date(persona.fecha_ingreso) : '—'],
        ['Antigüedad', antiguedad(persona.fecha_ingreso)],
        ['Sueldo base mensual', Number(persona.sueldo_base) > 0 ? money(persona.sueldo_base) : '—'],
        ['Empresa', emp.razonSocial],
      ]} />

      {/* Carga familiar */}
      <div style={{ marginTop: '.9rem' }}>
        <div style={{ color: 'var(--primary)', fontWeight: 800, fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.04em', borderBottom: '1px solid var(--primary)', paddingBottom: '.25rem', marginBottom: '.5rem' }}>
          Carga familiar
        </div>
        {loading && <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />}
        {!loading && !familia.length && <div className="muted" style={{ fontSize: '.85rem' }}>Sin carga familiar registrada.</div>}
        {!loading && familia.length > 0 && (
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.82rem' }}>
              <thead><tr><th>Nombre</th><th>Parentesco</th><th>Nacimiento</th><th style={{ textAlign: 'center' }}>Edad</th><th>Género</th><th>Observación</th></tr></thead>
              <tbody>
                {familia.map((x) => (
                  <tr key={x.id}>
                    <td>{x.nombre}</td>
                    <td><span className="badge">{labelParentesco(x.parentesco)}</span></td>
                    <td className="mono muted">{x.fechaNacimiento ? date(x.fechaNacimiento) : '—'}</td>
                    <td className="mono" style={{ textAlign: 'center' }}>{textoEdad(x.fechaNacimiento)}</td>
                    <td className="muted">{x.genero ? labelGenero(x.genero) : '—'}</td>
                    <td className="muted">{x.observacion || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Un bloque de la ficha: título con línea y los datos de a dos por renglón. */
function BloqueFicha({ titulo, pares }: { titulo: string; pares: [string, string][] }) {
  return (
    <div style={{ marginBottom: '.9rem' }}>
      <div style={{ color: 'var(--primary)', fontWeight: 800, fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.04em', borderBottom: '1px solid var(--primary)', paddingBottom: '.25rem', marginBottom: '.4rem' }}>
        {titulo}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 1.5rem' }}>
        {pares.map(([k, v]) => (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', padding: '.35rem 0', borderBottom: '1px solid var(--border)', fontSize: '.86rem' }}>
            <span className="muted">{k}</span>
            <span style={{ fontWeight: 700, textAlign: 'right' }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────── Documentación: cédula, RIF y currículum ───────── */
function DocumentacionModal({ persona, canWrite, actor, actorName, onClose, onCambio }: {
  persona: Personal; canWrite: boolean; actor: string; actorName: string | null;
  onClose: () => void; onCambio: () => void;
}) {
  const [docs, setDocs] = useState<DocumentoPersonal[]>([]);
  const [loading, setLoading] = useState(true);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [porQuitar, setPorQuitar] = useState<DocumentoPersonal | null>(null);
  /** Nombre del documento extra que se está por cargar. Se pide ANTES del
   *  archivo: sin nombre no hay forma de distinguirlo de los otros. */
  const [nombreNuevo, setNombreNuevo] = useState('');
  /** Documento al que se le está cambiando el nombre: id → texto en edición. */
  const [renombrando, setRenombrando] = useState<{ id: string; texto: string } | null>(null);

  const recargar = useCallback(async () => {
    try { setDocs(await listDocumentosPersonal(persona.id)); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la documentación'); }
    finally { setLoading(false); }
  }, [persona.id]);
  useEffect(() => { void recargar(); }, [recargar]);

  const porTipo = useMemo(() => {
    const m = new Map<string, DocumentoPersonal>();
    for (const d of docs) if (d.tipo !== TIPO_OTRO) m.set(d.tipo, d);
    return m;
  }, [docs]);
  /** Los papeles agregados a mano, del más viejo al más nuevo. */
  const otros = useMemo(
    () => docs.filter((d) => d.tipo === TIPO_OTRO).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')),
    [docs],
  );
  const hayLugar = otros.length < MAX_DOCUMENTOS_OTROS;

  async function subir(
    tipo: TipoDocumentoPersonal | 'otro', file: File | null,
    extra: { etiqueta?: string; reemplazaId?: string } = {},
  ) {
    if (!file) return;
    setError(null);
    // Se avisa ANTES de subir: no tiene sentido esperar a que viaje un archivo
    // de 40 MB para decir que no se acepta.
    const falla = validarArchivoDocumento(file);
    if (falla) { setError(falla); return; }
    if (tipo === TIPO_OTRO && !extra.reemplazaId) {
      const mal = errorEtiquetaDocumento(extra.etiqueta, otros.map((d) => d.etiqueta ?? ''));
      if (mal) { setError(mal); return; }
    }
    setSubiendo(extra.reemplazaId ?? tipo);
    try {
      await subirDocumentoPersonal(persona.id, tipo, file, { actor, actorName, ...extra });
      toast('Documento cargado', 'success');
      setNombreNuevo('');
      await recargar();
      onCambio();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir el documento'); }
    finally { setSubiendo(null); }
  }

  async function guardarNombre() {
    if (!renombrando) return;
    const d = docs.find((x) => x.id === renombrando.id);
    if (!d) { setRenombrando(null); return; }
    setError(null);
    try {
      await renombrarDocumentoPersonal(d, renombrando.texto);
      setRenombrando(null);
      toast('Nombre actualizado', 'success');
      await recargar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cambiar el nombre'); }
  }

  async function ver(d: DocumentoPersonal) {
    try { await previewFileUrl(await urlDocumentoPersonal(d.path), d.nombre, 'Documentación del trabajador'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo abrir el documento', 'error'); }
  }

  const completa = documentacionCompleta(docs);

  return (
    <Modal title={`📁 Documentación · ${persona.nombre} ${persona.apellido}`} size="lg" onClose={onClose}
      footer={<>
        <BotonPapeleraRegistros acciones={papeleraDocumentosPersonal} onChanged={() => { void recargar(); onCambio(); }} />
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      </>}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

      <div className="card" style={{ background: 'var(--bg-2)', marginBottom: '.75rem', display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '.88rem' }}>
          {loading ? <CargaEnLinea etiqueta={"Cargando…"} /> : completa
            ? <><strong style={{ color: 'var(--success)' }}>✓ Documentación completa</strong> — están los tres papeles.</>
            : <><strong>{resumenDocumentos(docs)}</strong> papeles cargados.</>}
        </span>
        <span className="muted" style={{ fontSize: '.78rem' }}>PDF o imagen · hasta 10 MB</span>
      </div>

      <div style={{ display: 'grid', gap: '.6rem' }}>
        {TIPOS_DOCUMENTO_PERSONAL.map((t) => {
          const d = porTipo.get(t.key);
          const cargando = subiendo === t.key;
          return (
            <div key={t.key} className="card" style={{ margin: 0, borderColor: d ? 'var(--success)' : 'var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{t.icono} {t.label}</div>
                  {d ? (
                    <div className="muted" style={{ fontSize: '.78rem', wordBreak: 'break-all' }}>
                      {d.nombre}{d.tamano ? ` · ${megas(d.tamano)}` : ''}
                      <div>Cargado {d.createdAt ? dateTime(d.createdAt) : ''}{d.subidoPorNombre ? ` por ${d.subidoPorNombre}` : ''}</div>
                    </div>
                  ) : (
                    <div className="muted" style={{ fontSize: '.78rem' }}>{t.ayuda} <strong>Falta cargarlo.</strong></div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {d && <button className="btn btn-sm btn-ghost" onClick={() => void ver(d)}>👁 Ver</button>}
                  {canWrite && (
                    <label className="btn btn-sm btn-ghost" style={{ cursor: cargando ? 'wait' : 'pointer', margin: 0 }}>
                      {cargando ? 'Subiendo…' : d ? '🔄 Reemplazar' : '📎 Cargar'}
                      <input type="file" accept="application/pdf,image/*" style={{ display: 'none' }} disabled={cargando}
                        onChange={(e) => { void subir(t.key, e.target.files?.[0] ?? null); e.target.value = ''; }} />
                    </label>
                  )}
                  {d && canWrite && (
                    <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }}
                      onClick={() => setPorQuitar(d)} title="Quitar">🗑</button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* ── Otros documentos ── Los tres de arriba son los obligatorios; acá va
            todo lo demás (título, certificado médico, contrato firmado…), que no
            se puede listar de antemano porque cada puesto pide lo suyo. */}
        <div className="card" style={{ margin: 0, background: 'var(--bg-2)' }}>
          <div style={{ fontWeight: 700, marginBottom: otros.length ? '.5rem' : '.35rem' }}>
            📎 Otros documentos <span className="muted" style={{ fontWeight: 400, fontSize: '.8rem' }}>· {otros.length} de {MAX_DOCUMENTOS_OTROS}</span>
          </div>

          {otros.map((d) => {
            const editando = renombrando?.id === d.id;
            return (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '.7rem', flexWrap: 'wrap', alignItems: 'center', padding: '.45rem 0', borderTop: '1px solid var(--border)' }}>
                <div style={{ minWidth: 220, flex: 1 }}>
                  {editando ? (
                    <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input className="input" autoFocus value={renombrando.texto} maxLength={60}
                        onChange={(e) => setRenombrando({ id: d.id, texto: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); void guardarNombre(); }
                          if (e.key === 'Escape') setRenombrando(null);
                        }}
                        style={{ maxWidth: 260 }} />
                      <button className="btn btn-sm btn-primary" onClick={() => void guardarNombre()}>✓</button>
                      <button className="btn btn-sm btn-ghost" onClick={() => setRenombrando(null)}>✕</button>
                    </div>
                  ) : (
                    <div style={{ fontWeight: 700 }}>{iconoDocumento(d.tipo)} {tituloDocumento(d)}</div>
                  )}
                  <div className="muted" style={{ fontSize: '.78rem', wordBreak: 'break-all' }}>
                    {d.nombre}{d.tamano ? ` · ${megas(d.tamano)}` : ''}
                    <div>Cargado {d.createdAt ? dateTime(d.createdAt) : ''}{d.subidoPorNombre ? ` por ${d.subidoPorNombre}` : ''}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => void ver(d)}>👁 Ver</button>
                  {canWrite && !editando && (
                    <button className="btn btn-sm btn-ghost" title="Cambiar el nombre"
                      onClick={() => setRenombrando({ id: d.id, texto: d.etiqueta ?? '' })}>✎ Nombre</button>
                  )}
                  {canWrite && (
                    <label className="btn btn-sm btn-ghost" style={{ cursor: subiendo === d.id ? 'wait' : 'pointer', margin: 0 }}>
                      {subiendo === d.id ? 'Subiendo…' : '🔄 Reemplazar'}
                      <input type="file" accept="application/pdf,image/*" style={{ display: 'none' }} disabled={subiendo === d.id}
                        onChange={(e) => { void subir(TIPO_OTRO, e.target.files?.[0] ?? null, { reemplazaId: d.id }); e.target.value = ''; }} />
                    </label>
                  )}
                  {canWrite && (
                    <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }}
                      onClick={() => setPorQuitar(d)} title="Quitar">🗑</button>
                  )}
                </div>
              </div>
            );
          })}

          {esCargoDeChofer(persona) && (
            <div className="aviso info" style={{ margin: '0 0 .55rem', padding: '.45rem .65rem', fontSize: '.8rem' }}>
              <span className="aviso-icono">🚛</span>
              <div>
                <strong>Ficha de conductor / chofer:</strong> Los documentos como <strong>Licencia de conducir</strong>, <strong>Certificado médico</strong> y <strong>Seguro</strong> que cargues acá se reflejarán automáticamente en el módulo de Choferes.
              </div>
            </div>
          )}

          {canWrite && (hayLugar ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.4rem', paddingTop: otros.length ? '.55rem' : 0, borderTop: otros.length ? '1px solid var(--border)' : undefined }}>
              <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="muted" style={{ fontSize: '.74rem' }}>Sugerencias:</span>
                {['Licencia de conducir', 'Certificado médico vial', 'Póliza de seguro', 'Carta de buena conducta'].map((sug) => (
                  <button key={sug} type="button" className="btn btn-sm btn-ghost" style={{ fontSize: '.72rem', padding: '2px 8px' }}
                    onClick={() => setNombreNuevo(sug)}>
                    + {sug}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {/* El nombre va primero: el archivo se sube recién cuando ya se sabe
                    cómo se va a llamar, así no queda un «documento sin nombre». */}
                <input className="input" value={nombreNuevo} maxLength={60}
                  onChange={(e) => setNombreNuevo(e.target.value)}
                  placeholder="Nombre del documento (ej.: Licencia de conducir, Título…)"
                  style={{ flex: 1, minWidth: 220 }} />
                <label className={`btn btn-sm ${nombreNuevo.trim().length >= MIN_ETIQUETA ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ cursor: nombreNuevo.trim().length >= MIN_ETIQUETA ? 'pointer' : 'not-allowed', margin: 0, opacity: nombreNuevo.trim().length >= MIN_ETIQUETA ? 1 : .6 }}
                  title={nombreNuevo.trim().length >= MIN_ETIQUETA ? 'Elegí el archivo' : `Escribí primero el nombre (mínimo ${MIN_ETIQUETA} caracteres)`}>
                  {subiendo === TIPO_OTRO ? 'Subiendo…' : '📎 Añadir documento'}
                  <input type="file" accept="application/pdf,image/*" style={{ display: 'none' }}
                    disabled={subiendo === TIPO_OTRO || nombreNuevo.trim().length < MIN_ETIQUETA}
                    onChange={(e) => { void subir(TIPO_OTRO, e.target.files?.[0] ?? null, { etiqueta: nombreNuevo }); e.target.value = ''; }} />
                </label>
              </div>
            </div>
          ) : (
            <small className="hint muted">Llegaste al tope de {MAX_DOCUMENTOS_OTROS} documentos extra. Quitá alguno para sumar otro.</small>
          ))}

          {!otros.length && !canWrite && <small className="hint muted">Sin documentos adicionales.</small>}
        </div>
      </div>

      <small className="hint muted" style={{ display: 'block', marginTop: '.6rem' }}>
        Son documentos de identidad: viven en un <strong>depósito privado</strong> y se abren con un enlace que
        <strong> caduca a los 10 minutos</strong>, no con una dirección pública como la foto del carnet.
        En los <strong>tres obligatorios</strong>, cargar de nuevo <strong>reemplaza</strong> el anterior: queda uno
        solo por tipo, para no tener diez versiones de la misma cédula sin saber cuál es la buena. En
        <strong> «Otros documentos»</strong> se pueden sumar hasta {MAX_DOCUMENTOS_OTROS}, cada uno con su
        nombre, y el nombre se cambia cuando haga falta con <strong>✎ Nombre</strong>.
      </small>

      {porQuitar && (
        <EnviarRegistroPapelera nombre={`«${tituloDocumento(porQuitar)}»`} onClose={() => setPorQuitar(null)}
          onConfirm={async (motivo) => {
            await archivarDocumentoPersonal(porQuitar.id, motivo);
            setPorQuitar(null);
            toast('Documento enviado a la papelera de RRHH', 'success');
            await recargar();
            onCambio();
          }} />
      )}
    </Modal>
  );
}

/* ───────── Historial de sueldos: cuándo cambió, cuánto y por qué ───────── */
function HistorialSueldoModal({ persona, canWrite, isAdmin, actor, actorName, onClose }: {
  persona: Personal; canWrite: boolean; isAdmin: boolean; actor: string; actorName: string | null; onClose: () => void;
}) {
  const [filas, setFilas] = useState<CambioSueldoRegistro[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cargarViejo, setCargarViejo] = useState(false);
  const [quitar, setQuitar] = useState<CambioSueldoRegistro | null>(null);

  const cargar = useCallback(() => {
    listHistorialSueldo(persona.id)
      .then((r) => { setFilas(r); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar el historial'))
      .finally(() => setLoading(false));
  }, [persona.id]);
  useEffect(() => { cargar(); }, [cargar]);
  useRealtime(['personal_sueldos'], cargar);

  // Los cambios reales son los que movieron el número; la carga inicial no lo es.
  const cambios = filas.filter((f) => f.tipo !== 'inicial').length;
  // En qué año cambió el sueldo, de un vistazo (09-10-2026).
  const porAnio = useMemo(() => sueldoPorAnio(filas), [filas]);

  async function quitarHistorico() {
    if (!quitar) return;
    try {
      await eliminarSueldoHistorico(quitar.id);
      toast('Renglón histórico quitado', 'success');
      setQuitar(null);
      cargar();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo quitar', 'error'); }
  }

  // PDF y Excel del historial de ESTA persona, en vista previa (09-10-2026).
  const [generando, setGenerando] = useState<'pdf' | 'xlsx' | null>(null);
  async function exportar(formato: 'pdf' | 'xlsx') {
    setGenerando(formato);
    try {
      const renglones = armarHistoricoSalarial(filas, [persona]);
      const o = { titulo: `Histórico salarial · ${persona.nombre} ${persona.apellido}`.trim(), subtitulo: `C.I. ${persona.cedula || '—'} · ${persona.cargo || 'sin cargo'}` };
      if (formato === 'pdf') await verHistoricoSalarialPdf(renglones, o);
      else await verHistoricoSalarialExcel(renglones, o);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el archivo', 'error'); }
    finally { setGenerando(null); }
  }

  return (
    <Modal title={`Historial de sueldos · ${persona.nombre} ${persona.apellido}`} size="lg" onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {canWrite && (
          <button className="btn" onClick={() => setCargarViejo(true)} disabled={loading} title="Cargar un sueldo de años anteriores (el histórico del Excel) sin tocar el sueldo actual">
            📜 Agregar sueldo anterior
          </button>
        )}
        <button className="btn" onClick={() => void exportar('xlsx')} disabled={loading || !!generando} title="Vista previa del Excel">
          {generando === 'xlsx' ? 'Generando…' : '📊 Excel'}
        </button>
        <button className="btn" onClick={() => void exportar('pdf')} disabled={loading || !!generando} title="Vista previa del PDF">
          {generando === 'pdf' ? 'Generando…' : '🖨 PDF'}
        </button>
      </>}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

      <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap', marginBottom: '.6rem', fontSize: '.86rem' }}>
        <div>
          <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase' }}>Sueldo actual</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
            {Number(persona.sueldo_base) > 0 ? money(persona.sueldo_base) : '—'}
          </div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase' }}>Cambios registrados</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{cambios}</div>
        </div>
        {porAnio.length > 1 && (
          <div style={{ flex: '1 1 260px' }}>
            <div className="muted" style={{ fontSize: '.72rem', textTransform: 'uppercase' }}>Sueldo por año</div>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', marginTop: '.2rem' }}>
              {porAnio.map((a) => (
                <span key={a.anio} className="badge mono" title={`${a.cambios} renglón(es) en ${a.anio}`}>{a.anio}: {money(a.sueldo)}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="table-wrap" style={{ maxHeight: 400, overflowY: 'auto' }}>
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead>
            <tr>
              <th>Rige desde</th><th>Tipo</th>
              <th style={{ textAlign: 'right' }}>Antes</th>
              <th style={{ textAlign: 'right' }}>Después</th>
              <th style={{ textAlign: 'right' }}>Variación</th>
              <th>Motivo</th><th>Cargado</th>{isAdmin && <th />}
            </tr>
          </thead>
          <tbody>
            {loading && <CargaFilas columnas={8} etiqueta={"Cargando…"} />}
            {!loading && !filas.length && (
              <tr><td colSpan={8}><EmptyState icon="💵" message="Sin cambios de sueldo registrados" /></td></tr>
            )}
            {!loading && filas.map((r) => {
              const v = variacionSueldo(r.sueldoAnterior, r.sueldoNuevo);
              return (
                <tr key={r.id}>
                  <td className="mono">
                    {date(r.vigenteDesde)}
                    {esRenglonHistorico(r) && <div className="muted" style={{ fontSize: '.7rem' }} title="Sueldo viejo cargado después: no movió el sueldo de la ficha">📜 histórico</div>}
                  </td>
                  <td><span className="badge" title={esRenglonSemilla(r) ? 'El sueldo con el que se creó la ficha, con la fecha de ingreso. Al cargar el sueldo actual con su fecha real, este renglón toma esa fecha.' : undefined}>{labelTipoCambio(r.tipo)}</span></td>
                  <td className="mono" style={{ textAlign: 'right' }}>{r.sueldoAnterior > 0 ? money(r.sueldoAnterior) : '—'}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(r.sueldoNuevo)}</td>
                  <td className="mono" style={{ textAlign: 'right', color: v.direccion === 'aumento' ? 'var(--success)' : v.direccion === 'rebaja' ? 'var(--danger)' : undefined }}>
                    {v.direccion === 'igual' ? '—' : `${v.monto > 0 ? '+' : ''}${money(v.monto)}${v.pct == null ? '' : ` (${v.pct > 0 ? '+' : ''}${v.pct}%)`}`}
                  </td>
                  <td style={{ maxWidth: 260, whiteSpace: 'normal' }}>{r.motivo}</td>
                  <td className="muted" style={{ fontSize: '.74rem' }}>
                    {r.createdAt ? dateTime(r.createdAt) : '—'}
                    <div><NombreUsuario nombre={r.actorName} correo={r.actor} vacio="" /></div>
                  </td>
                  {isAdmin && (
                    <td style={{ textAlign: 'center' }}>
                      {esRenglonHistorico(r) && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setQuitar(r)} title="Quitar este renglón histórico mal cargado (solo administrador)">🗑</button>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <small className="hint muted" style={{ display: 'block', marginTop: '.4rem' }}>
        Un renglón del historial <strong>no se edita ni se borra</strong>. Si alguno quedó mal cargado, se registra
        otro cambio que lo corrija: un historial que se puede reescribir no sirve para respaldar una nómina vieja.
        La excepción son los <strong>sueldos viejos cargados después</strong> (📜 histórico): no movieron la ficha, y el administrador puede quitarlos si quedaron mal.
        El renglón <strong>Carga inicial</strong> lleva la fecha de ingreso; al cargar el <strong>sueldo actual con su fecha real</strong>, ese renglón toma esa fecha en vez de duplicarse.
      </small>
      {cargarViejo && (
        <SueldoHistoricoForm persona={persona} historial={filas} actor={actor} actorName={actorName}
          onClose={() => setCargarViejo(false)} onGuardado={cargar} />
      )}
      {quitar && (
        <ConfirmDialog
          title="Quitar renglón histórico"
          message={`¿Quitar el sueldo de ${money(quitar.sueldoNuevo)} que rige desde el ${date(quitar.vigenteDesde)} del historial de ${persona.nombre}? Solo se quitan renglones cargados a mano como históricos.`}
          confirmText="Quitar" danger
          onConfirm={() => void quitarHistorico()}
          onCancel={() => setQuitar(null)} />
      )}
    </Modal>
  );
}

/* ───────── Cargar un sueldo VIEJO al historial (09-10-2026) ─────────
   Para pasar el histórico que se tiene en Excel: en qué año cambió el sueldo
   y a cuánto. No toca el sueldo actual de la ficha; la base rechaza fechas
   iguales o posteriores a la vigencia del sueldo de hoy y fechas a futuro. */
function SueldoHistoricoForm({ persona, historial, actor, actorName, onClose, onGuardado }: {
  persona: Personal; historial: CambioSueldoRegistro[]; actor: string; actorName: string | null;
  onClose: () => void; onGuardado: () => void;
}) {
  const [vigenteDesde, setVigenteDesde] = useState('');
  const [sueldo, setSueldo] = useState<number | null>(null);
  const [anterior, setAnterior] = useState<number | null>(null);
  const [anteriorTocado, setAnteriorTocado] = useState(false);
  const [motivo, setMotivo] = useState(MOTIVO_HISTORICO_POR_DEFECTO);
  const [guardando, setGuardando] = useState(false);
  const [cargados, setCargados] = useState(0);
  const [marcarActual, setMarcarActual] = useState(false);
  const hoy = hoyISO();
  const vigenciaActual = vigenciaSueldoActual(historial);
  const sueldoActual = Number(persona.sueldo_base) || 0;
  const semilla = semillaDe(historial);

  // El «anterior» se sugiere con el renglón previo ya cargado; si la persona lo tocó, se respeta.
  useEffect(() => {
    if (anteriorTocado) return;
    setAnterior(vigenteDesde ? sugerirSueldoAnterior(historial, vigenteDesde) : null);
  }, [vigenteDesde, historial, anteriorTocado]);

  const entrada = { vigenteDesde, sueldoNuevo: sueldo ?? '', sueldoAnterior: anterior ?? 0, motivo, hoy, vigenciaActual, historial, sueldoActual, marcarActual };
  const error = validarSueldoHistorico(entrada);
  const tocado = vigenteDesde !== '' || sueldo !== null;
  // ¿Este renglón es el sueldo de hoy con su fecha real? (corrige la carga inicial en vez de duplicarla)
  const esDeHoy = corrigeSemilla(entrada);
  const ofrecerMarcar = puedeMarcarSueldoActual(entrada);

  async function guardar(otro: boolean) {
    if (error) { toast(error, 'error'); return; }
    setGuardando(true);
    try {
      await registrarSueldoHistorico(persona.id, {
        sueldoAnterior: anterior ?? 0, sueldoNuevo: sueldo ?? 0, vigenteDesde, motivo, actor, actorName, esSueldoActual: esDeHoy,
      });
      toast(esDeHoy
        ? `Listo: el sueldo actual de ${persona.nombre} rige desde el ${date(vigenteDesde)} (se corrigió la carga inicial)`
        : `Sueldo desde el ${date(vigenteDesde)} cargado al historial de ${persona.nombre}`, 'success');
      onGuardado();
      if (!otro) { onClose(); return; }
      setCargados((n) => n + 1);
      setVigenteDesde(''); setSueldo(null); setAnterior(null); setAnteriorTocado(false); setMarcarActual(false);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo cargar el sueldo', 'error'); }
    finally { setGuardando(false); }
  }

  return (
    <Modal title={`Agregar sueldo anterior · ${persona.nombre} ${persona.apellido ?? ''}`.trim()} size="md" onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose} disabled={guardando}>{cargados ? 'Listo' : 'Cancelar'}</button>
        <button className="btn" onClick={() => void guardar(true)} disabled={guardando || !!error} title="Guarda este y deja el formulario listo para el siguiente renglón del Excel">
          {guardando ? 'Guardando…' : '💾 Guardar y agregar otro'}
        </button>
        <button className="btn btn-primary" onClick={() => void guardar(false)} disabled={guardando || !!error}>
          {guardando ? 'Guardando…' : '💾 Guardar'}
        </button>
      </>}>
      <div className="card" style={{ marginBottom: '.7rem', fontSize: '.84rem' }}>
        Es para pasar el <strong>histórico que está en Excel</strong>: desde cuándo rigió cada sueldo y a cuánto.
        <strong> No cambia el sueldo actual</strong> ({sueldoActual > 0 ? money(sueldoActual) : '—'}
        {vigenciaActual ? `, que rige desde el ${date(vigenciaActual)}` : ''}).
        {semilla && !vigenciaActual && <> La carga inicial dice que ese sueldo rige desde el <strong>{date(semilla.vigenteDesde)}</strong> (la fecha de ingreso):
          cargá primero el <strong>sueldo actual con la fecha real</strong> desde la que rige, y eso la corrige; después los anteriores.</>}
        {' '}Para cambiar el de hoy se usa «cambiar sueldo» en la ficha.
        {cargados > 0 && <div style={{ marginTop: '.3rem' }}>✔ {cargados} renglón(es) cargado(s) en esta tanda.</div>}
      </div>
      <div className="form-grid">
        <div className="form-row">
          <label>Rigió desde *</label>
          <input className="input" type="date" value={vigenteDesde} max={hoy} onChange={(e) => setVigenteDesde(e.target.value)} autoFocus />
          <small className="hint muted">La fecha del Excel desde la que la persona pasó a ganar ese sueldo.</small>
        </div>
        <div className="form-row">
          <label>Sueldo mensual (USD) *</label>
          <DecimalInput className="input mono" value={sueldo} onChange={setSueldo} placeholder="0,00" />
        </div>
        <div className="form-row">
          <label>Sueldo anterior (USD)</label>
          <DecimalInput className="input mono" value={anterior} onChange={(v) => { setAnterior(v); setAnteriorTocado(true); }} placeholder="0,00" />
          <small className="hint muted">Se sugiere con el renglón previo ya cargado; corregilo si el Excel dice otra cosa. 0 si no hay nada antes.</small>
        </div>
        <div className="form-row" style={{ gridColumn: '1 / -1' }}>
          <label>Motivo / de dónde sale el dato *</label>
          <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} />
        </div>
        {ofrecerMarcar && (
          <label className="form-row" style={{ gridColumn: '1 / -1', display: 'flex', gap: '.4rem', alignItems: 'flex-start', fontSize: '.84rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={marcarActual} onChange={(e) => setMarcarActual(e.target.checked)} />
            <span>Es el <strong>sueldo actual</strong> ({money(sueldoActual)}) con su fecha real: corregir la carga inicial, que hoy dice desde el {semilla ? date(semilla.vigenteDesde) : '—'}.</span>
          </label>
        )}
      </div>
      {tocado && error && <div className="muted" style={{ marginTop: '.5rem', fontSize: '.82rem', color: 'var(--warning)' }}>⚠ {error}</div>}
      {!error && vigenteDesde && sueldo !== null && (
        <div className="muted" style={{ marginTop: '.5rem', fontSize: '.82rem' }}>
          {esDeHoy
            ? <>Quedará: el <strong>sueldo actual</strong> ({money(sueldo ?? 0)}) rige desde el <strong>{date(vigenteDesde)}</strong>, viniendo de {(anterior ?? 0) > 0 ? money(anterior ?? 0) : '—'}. Se corrige la <span className="badge">Carga inicial</span>, no se duplica.</>
            : <>Quedará: desde el <strong>{date(vigenteDesde)}</strong>, de {(anterior ?? 0) > 0 ? money(anterior ?? 0) : '—'} a <strong>{money(sueldo ?? 0)}</strong>, marcado <span className="badge">Histórico (carga manual)</span>.</>}
        </div>
      )}
    </Modal>
  );
}


/* ───────── Histórico salarial de TODO el personal (09-10-2026) ─────────
   Cada cambio de sueldo de cada persona, con búsqueda, filtro por cargo y por
   rango de vigencia, y PDF / Excel de lo que se esté viendo. Los inactivos
   también salen: sus cambios respaldan nóminas viejas. */
function HistoricoSalarialModal({ personal, canWrite, isAdmin, actor, actorName, onClose }: {
  personal: Personal[]; canWrite: boolean; isAdmin: boolean; actor: string; actorName: string | null; onClose: () => void;
}) {
  const [cambios, setCambios] = useState<CambioSueldoRegistro[]>([]);
  // Cargar sueldos viejos desde acá: se elige la persona y se abre su historial (09-10-2026).
  const [elegirPersona, setElegirPersona] = useState(false);
  const [personaId, setPersonaId] = useState('');
  const [abrirDe, setAbrirDe] = useState<Personal | null>(null);
  const [cargarExcel, setCargarExcel] = useState(false);
  const opcionesPersonal = useMemo(() => [...personal]
    .sort((a, b) => `${a.nombre} ${a.apellido ?? ''}`.localeCompare(`${b.nombre} ${b.apellido ?? ''}`, 'es'))
    .map((p) => ({ value: p.id, label: `${p.nombre} ${p.apellido ?? ''}`.trim(), hint: `${p.cedula || ''} · ${p.cargo || ''}${p.activo === false ? ' · inactivo' : ''}` })), [personal]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [cargo, setCargo] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [generando, setGenerando] = useState<'pdf' | 'xlsx' | null>(null);

  const cargar = useCallback(() => {
    listCambiosSueldo()
      .then((r) => { setCambios(r); setError(null); })
      .catch((e) => setError(e instanceof Error ? e.message : 'No se pudo cargar el histórico'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useRealtime(['personal_sueldos'], cargar);

  const todos: RenglonHistoricoSalarial[] = useMemo(() => armarHistoricoSalarial(cambios, personal), [cambios, personal]);
  const filtro = { texto, cargo, desde, hasta };
  const visibles = useMemo(() => filtrarHistorico(todos, filtro), [todos, texto, cargo, desde, hasta]); // eslint-disable-line react-hooks/exhaustive-deps
  const cargos = useMemo(() => cargosDelHistorico(todos), [todos]);
  const hayFiltros = !!(texto || cargo || desde || hasta);

  async function exportar(formato: 'pdf' | 'xlsx') {
    setGenerando(formato);
    try {
      const o = { titulo: 'Histórico salarial · Todo el personal', subtitulo: textoRangoHistorico(filtro) };
      if (formato === 'pdf') await verHistoricoSalarialPdf(visibles, o);
      else await verHistoricoSalarialExcel(visibles, o);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo generar el archivo', 'error'); }
    finally { setGenerando(null); }
  }

  return (
    <Modal title="Histórico salarial · Todo el personal" size="xl" onClose={onClose}
      footer={<>
        <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {canWrite && (
          <>
            <button className="btn" onClick={() => setCargarExcel(true)} title="Subir el Excel con los sueldos de años anteriores: todo o nada, sin tocar los sueldos de hoy">
              📥 Cargar históricos (Excel)
            </button>
            <button className="btn btn-ghost" onClick={() => setElegirPersona(true)} title="Cargar sueldos anteriores a mano, persona por persona">
              📜 Uno a mano
            </button>
          </>
        )}
        <button className="btn" onClick={() => void exportar('xlsx')} disabled={loading || !!generando} title="Vista previa del Excel con lo que se está viendo">
          {generando === 'xlsx' ? 'Generando…' : '📊 Excel'}
        </button>
        <button className="btn" onClick={() => void exportar('pdf')} disabled={loading || !!generando} title="Vista previa del PDF con lo que se está viendo">
          {generando === 'pdf' ? 'Generando…' : '🖨 PDF'}
        </button>
      </>}>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}

      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.6rem' }}>
        <input className="input" placeholder="Buscar: nombre, cédula, cargo, motivo…" value={texto} onChange={(e) => setTexto(e.target.value)} style={{ minWidth: 240, flex: '1 1 240px' }} />
        <select className="select" value={cargo} onChange={(e) => setCargo(e.target.value)} style={{ minWidth: 200 }}>
          <option value="">Todos los cargos</option>
          {cargos.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.3rem', fontSize: '.82rem' }}>
          <span className="muted">Vigente desde</span>
          <input className="input" type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.3rem', fontSize: '.82rem' }}>
          <span className="muted">hasta</span>
          <input className="input" type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
        </label>
        {hayFiltros && <button className="btn btn-sm btn-ghost" onClick={() => { setTexto(''); setCargo(''); setDesde(''); setHasta(''); }}>✕ Limpiar</button>}
        <span className="muted" style={{ fontSize: '.82rem', marginLeft: 'auto' }}>{visibles.length} de {todos.length} cambio(s)</span>
      </div>

      <div className="table-wrap" style={{ maxHeight: 460, overflowY: 'auto' }}>
        <table className="table" style={{ fontSize: '.8rem' }}>
          <thead>
            <tr>
              <th>Fecha del cambio</th><th>Empleado</th><th>Cédula</th><th>Cargo</th>
              <th style={{ textAlign: 'right' }}>Sueldo anterior</th>
              <th style={{ textAlign: 'right' }}>Sueldo nuevo</th>
              <th style={{ textAlign: 'center' }}>Var. %</th>
              <th>Motivo</th><th>Vigente desde</th><th>Cambiado por</th>
            </tr>
          </thead>
          <tbody>
            {loading && <CargaFilas columnas={10} etiqueta={"Cargando…"} />}
            {!loading && !visibles.length && (
              <tr><td colSpan={10}><EmptyState icon="💵" message={hayFiltros ? 'Ningún cambio coincide con los filtros' : 'Sin cambios de sueldo registrados'} /></td></tr>
            )}
            {!loading && visibles.map((r) => (
              <tr key={r.id}>
                <td className="mono muted" style={{ fontSize: '.74rem', whiteSpace: 'nowrap' }}>{r.fechaCambio ? dateTime(r.fechaCambio) : '—'}</td>
                <td><strong>{r.empleado}</strong></td>
                <td className="mono">{r.cedula || '—'}</td>
                <td>{r.cargo || '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{r.sueldoAnterior > 0 ? money(r.sueldoAnterior) : '—'}</td>
                <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(r.sueldoNuevo)}</td>
                <td className="mono" style={{ textAlign: 'center', color: r.variacion.direccion === 'aumento' ? 'var(--success)' : r.variacion.direccion === 'rebaja' ? 'var(--danger)' : undefined }}>{textoPct(r.variacion)}</td>
                <td style={{ maxWidth: 260, whiteSpace: 'normal' }}><span className="badge" style={{ marginRight: '.3rem' }}>{r.tipo}</span>{r.motivo}</td>
                <td className="mono">{date(r.vigenteDesde)}</td>
                <td className="muted" style={{ fontSize: '.74rem' }}><NombreUsuario nombre={r.cambiadoPor} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="hint muted" style={{ display: 'block', marginTop: '.4rem' }}>
        El PDF y el Excel salen con <strong>lo que se está viendo</strong> (búsqueda, cargo y rango puestos), en vista previa.
        Un renglón del histórico <strong>no se edita ni se borra</strong>; los sueldos viejos cargados después (📜 histórico) los puede quitar el administrador.
      </small>
      {cargarExcel && (
        <CargarSueldosHistoricosModal personal={personal} actor={actor} actorName={actorName}
          onClose={() => setCargarExcel(false)} onCargado={cargar} />
      )}
      {elegirPersona && (
        <Modal title="¿De quién es el sueldo viejo?" size="sm" onClose={() => setElegirPersona(false)}
          footer={<>
            <button className="btn btn-ghost" onClick={() => setElegirPersona(false)}>Cancelar</button>
            <button className="btn btn-primary" disabled={!personaId}
              onClick={() => { const p = personal.find((x) => x.id === personaId); if (p) { setAbrirDe(p); setElegirPersona(false); } }}>
              Abrir su historial
            </button>
          </>}>
          <div className="form-row">
            <label>Persona</label>
            <SearchSelect options={opcionesPersonal} value={personaId} onChange={setPersonaId} placeholder="Buscar por nombre, cédula o cargo…" />
            <small className="hint muted">Se abre su historial de sueldos con el botón <strong>📜 Agregar sueldo anterior</strong>, para cargar los renglones uno por uno.</small>
          </div>
        </Modal>
      )}
      {abrirDe && <HistorialSueldoModal persona={abrirDe} canWrite={canWrite} isAdmin={isAdmin} actor={actor} actorName={actorName} onClose={() => setAbrirDe(null)} />}
    </Modal>
  );
}

function HistoricoPersonaModal({ persona, onClose }: { persona: Personal; onClose: () => void }) {
  const [rows, setRows] = useState<NominaRenglon[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    listHistoricoPersona(persona.id).then(setRows).catch(() => setRows([])).finally(() => setLoading(false));
  }, [persona.id]);

  const pagados = rows.filter((r) => r.estado === 'pagada');
  const totalPagado = pagados.reduce((a, r) => a + (Number(r.neto_usd) || 0), 0);

  return (
    <Modal title={`Histórico de pagos · ${persona.nombre} ${persona.apellido}`} size="lg" onClose={onClose} footer={
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    }>
      <div className="muted" style={{ marginBottom: '.5rem', fontSize: '.85rem' }}>
        {pagados.length} pago(s) · Total pagado <strong className="mono">{money(totalPagado)}</strong>
      </div>
      <div className="table-wrap" style={{ maxHeight: 380, overflowY: 'auto' }}>
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>Nómina</th><th>Período</th><th style={{ textAlign: 'right' }}>Días</th><th style={{ textAlign: 'right' }}>Neto</th><th style={{ textAlign: 'center' }}>Estado</th><th>Pagada</th></tr></thead>
          <tbody>
            {loading && <CargaFilas columnas={6} etiqueta={"Cargando…"} />}
            {!loading && !rows.length && <tr><td colSpan={6}><EmptyState message="Sin pagos registrados" /></td></tr>}
            {!loading && rows.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.periodo?.codigo ?? '—'}</td>
                <td className="muted">{r.periodo?.periodo_desde ? `${date(r.periodo.periodo_desde)} → ${date(r.periodo.periodo_hasta)}` : '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{r.dias_trabajados}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(r.neto_usd)}</td>
                <td style={{ textAlign: 'center' }}>
                  <span className="badge" style={{ color: r.estado === 'pagada' ? 'var(--success)' : 'var(--warning)' }}>{r.estado === 'pagada' ? 'Pagada' : 'Por pagar'}</span>
                </td>
                <td className="muted">{r.pagada_en ? dateTime(r.pagada_en) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/**
 * Vencimiento del carnet (05-10-2026): por MES y AÑO (vale hasta el último día
 * del mes) o por DURACIÓN desde hoy (días, semanas, meses o años).
 */
function VenceCarnetCampo({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [modo, setModo] = useState<'mes' | 'duracion'>('mes');
  const [cantidad, setCantidad] = useState('1');
  const [unidad, setUnidad] = useState<UnidadDuracion>('anios');
  const anioActual = new Date().getFullYear();
  const mes = value ? Number(value.slice(5, 7)) : 0;
  const anio = value ? Number(value.slice(0, 4)) : 0;
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  function aplicarDuracion(c: string, u: UnidadDuracion) {
    const v = venceTras(new Date().toISOString().slice(0, 10), Number(c), u);
    if (v) onChange(v);
  }
  return (
    <div className="form-row">
      <label>Carnet válido hasta</label>
      <div className="view-toggle" role="tablist" style={{ margin: '0 0 .35rem' }}>
        <button type="button" className={modo === 'mes' ? 'active' : ''} onClick={() => setModo('mes')}>Mes y año</button>
        <button type="button" className={modo === 'duracion' ? 'active' : ''} onClick={() => setModo('duracion')}>Por duración</button>
      </div>
      {modo === 'mes' ? (
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          <select className="select" value={mes || ''} onChange={(e) => { const v = finDeMes(Number(e.target.value), anio || anioActual); if (v) onChange(v); }}>
            <option value="" disabled>Mes</option>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select className="select" value={anio || ''} onChange={(e) => { const v = finDeMes(mes || 12, Number(e.target.value)); if (v) onChange(v); }}>
            <option value="" disabled>Año</option>
            {Array.from({ length: 8 }, (_, i) => anioActual - 1 + i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '.85rem' }}>Desde hoy,</span>
          <input className="input mono" type="number" min={1} step={1} style={{ width: 80 }} value={cantidad}
            onChange={(e) => { setCantidad(e.target.value); aplicarDuracion(e.target.value, unidad); }} />
          <select className="select" value={unidad} onChange={(e) => { const u = e.target.value as UnidadDuracion; setUnidad(u); aplicarDuracion(cantidad, u); }}>
            {UNIDADES_DURACION.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}
          </select>
        </div>
      )}
      <small className="hint muted" style={value && carnetVencido(value) ? { color: 'var(--danger)' } : undefined}>
        {value
          ? <>Vence el <strong className="mono">{textoVence(value)}</strong>{carnetVencido(value) ? ' · ya venció' : ''}. Se imprime en el carnet.</>
          : 'Sin fecha: el carnet sale sin vencimiento.'}
      </small>
    </div>
  );
}
