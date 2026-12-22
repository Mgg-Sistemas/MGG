import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { listEntes, type Ente } from '@/modules/libroFiscal/entes.repository';
import {
  codigosDeEnte,
  r4Disponible,
  resumenValor,
  valorVigenteCodigo,
  type CodigoClasificacion,
} from '@/modules/libroFiscal/clasificaciones.repository';
import { sectorYRamoOrdenanza } from '@/modules/libroFiscal/clasificadorSectorRamo';
import { LABEL_LICENCIA, fechaCorta, labelContribuyente } from '@/modules/libroFiscal/parametrosR1';
import { labelSujeto } from '@/modules/libroFiscal/retencionesCalculo';
import {
  listActividades,
  perfilVigente,
  versionesPerfil,
  type ActividadContraparte,
  type PerfilFiscal,
} from '@/modules/libroFiscal/perfilesFiscales.repository';

export interface EstadoPerfilFiscalProveedor {
  cargando: boolean;
  error: string | null;
  perfil: PerfilFiscal | null;
  actividades: ActividadContraparte[];
  entes: Ente[];
  codigosOrdenanza: Map<string, CodigoClasificacion>;
  tienePerfil: boolean;
}

/**
 * Lee en solo lectura el perfil fiscal y sus N actividades de Ordenanza ISAE
 * desde el módulo de Retenciones para visualizarlo en Proveedores.
 */
export function usePerfilFiscalProveedor(proveedorId?: string | null): EstadoPerfilFiscalProveedor {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<PerfilFiscal | null>(null);
  const [actividades, setActividades] = useState<ActividadContraparte[]>([]);
  const [entes, setEntes] = useState<Ente[]>([]);
  const [codigosOrdenanza, setCodigosOrdenanza] = useState<Map<string, CodigoClasificacion>>(() => new Map());

  useEffect(() => {
    if (!proveedorId) {
      setPerfil(null);
      setActividades([]);
      setError(null);
      setCargando(false);
      return;
    }
    let vivo = true;
    setCargando(true);
    setError(null);
    Promise.all([
      versionesPerfil(proveedorId),
      listActividades(proveedorId),
      listEntes().catch(() => [] as Ente[]),
      r4Disponible().catch(() => false),
    ])
      .then(async ([vs, acts, listaEntes, conR4]) => {
        if (!vivo) return;
        setPerfil(perfilVigente(vs));
        setActividades(acts);
        setEntes(listaEntes);
        if (conR4) {
          const munIds = Array.from(
            new Set([
              ...acts.map((a) => a.enteId).filter((id): id is string => !!id),
              ...listaEntes.filter((e) => e.tipo === 'municipal' && e.activo && e.id !== 'agente').map((e) => e.id),
            ]),
          );
          const listas = await Promise.all(munIds.map((id) => codigosDeEnte(id).catch(() => [] as CodigoClasificacion[])));
          if (!vivo) return;
          const mapa = new Map<string, CodigoClasificacion>();
          for (const xs of listas) {
            for (const c of xs) mapa.set(c.codigo.trim().toUpperCase(), c);
          }
          setCodigosOrdenanza(mapa);
        } else {
          setCodigosOrdenanza(new Map());
        }
      })
      .catch((e) => {
        if (vivo) setError(e instanceof Error ? e.message : 'No se pudo consultar el perfil fiscal en Retenciones.');
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [proveedorId]);

  const tienePerfil = useMemo(
    () => Boolean(perfil || actividades.some((a) => a.activa !== false)),
    [perfil, actividades],
  );

  return { cargando, error, perfil, actividades, entes, codigosOrdenanza, tienePerfil };
}

export function PerfilFiscalProveedorModal({
  razonSocial,
  rif,
  estado,
  onClose,
}: {
  razonSocial: string;
  rif?: string | null;
  estado: EstadoPerfilFiscalProveedor;
  onClose: () => void;
}) {
  const { cargando, error, perfil, actividades, entes, codigosOrdenanza } = estado;
  const entesPorId = useMemo(() => new Map(entes.map((e) => [e.id, e.nombre])), [entes]);
  const activas = useMemo(() => actividades.filter((a) => a.activa !== false), [actividades]);
  const inactivas = useMemo(() => actividades.filter((a) => a.activa === false), [actividades]);

  return (
    <Modal
      title={`🏛️ Perfil fiscal · ${razonSocial}`}
      size="lg"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '.6rem', flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: '.76rem' }}>
            Solo lectura · Se edita desde <strong>Retenciones › Parámetros › Perfiles fiscales</strong>.
          </span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      }
    >
      {rif && (
        <div className="muted mono" style={{ fontSize: '.8rem', marginBottom: '.65rem' }}>
          RIF: {rif}
        </div>
      )}
      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}>
          {error}
        </div>
      )}
      {cargando ? (
        <CargaModulo tipo="tabla" etiqueta={"Consultando perfil fiscal en Retenciones…"} />
      ) : !perfil && activas.length === 0 ? (
        <div className="card" style={{ background: 'var(--bg-2)' }}>
          <strong>Sin perfil fiscal registrado</strong>
          <p className="muted" style={{ fontSize: '.82rem', margin: '.35rem 0 0' }}>
            Este proveedor aún no tiene perfil fiscal ni actividades económicas (Ordenanza ISAE) cargadas. Puedes asignarlos en <strong>Retenciones › Parámetros › Perfiles fiscales</strong>.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '.8rem' }}>
          <div className="card" style={{ background: 'var(--bg-2)' }}>
            <strong style={{ display: 'block', fontSize: '.88rem', marginBottom: '.45rem' }}>
              Datos fiscales vigentes
            </strong>
            {perfil ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.45rem .8rem', fontSize: '.82rem' }}>
                <div>
                  <span className="muted">Contribuyente:</span>{' '}
                  <strong>{labelContribuyente(perfil.tipoContribuyente)}</strong>
                </div>
                <div>
                  <span className="muted">Sujeto / Persona:</span>{' '}
                  <strong>{perfil.sujeto ? labelSujeto(perfil.sujeto) : '—'}</strong>
                </div>
                <div>
                  <span className="muted">Licencia municipal / RIM:</span>{' '}
                  <strong>
                    {LABEL_LICENCIA[perfil.licenciaEstado]}
                    {perfil.licenciaNumero ? ` · ${perfil.licenciaNumero}` : ''}
                  </strong>
                  {perfil.licenciaTipo ? ` (${perfil.licenciaTipo})` : ''}
                  {perfil.licenciaVence ? ` · vence ${fechaCorta(perfil.licenciaVence)}` : ''}
                </div>
                <div>
                  <span className="muted">Vigente desde:</span>{' '}
                  <strong>{fechaCorta(perfil.desde)}</strong>
                  {perfil.numeroId ? ` · ID: ${perfil.numeroId}` : ''}
                </div>
                {perfil.observacion && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span className="muted">Observación:</span> {perfil.observacion}
                  </div>
                )}
              </div>
            ) : (
              <p className="muted" style={{ fontSize: '.82rem', margin: 0 }}>
                Sin cabecera de perfil fiscal; únicamente tiene actividades cargadas.
              </p>
            )}
          </div>

          <div className="card" style={{ background: 'var(--bg-2)' }}>
            <strong style={{ display: 'block', fontSize: '.88rem', marginBottom: '.45rem' }}>
              Actividades económicas · Ordenanza ISAE ({activas.length})
            </strong>
            {activas.length === 0 ? (
              <p className="muted" style={{ fontSize: '.82rem', margin: 0 }}>
                Sin actividades económicas asignadas.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '.4rem' }}>
                {activas.map((a) => {
                  const cod = String(a.ordenanzaCodigo ?? a.ciiuCodigo ?? '').trim().toUpperCase();
                  const cat = cod ? codigosOrdenanza.get(cod) : undefined;
                  const val = cat ? valorVigenteCodigo(cat.valores, null) : null;
                  const sr = cod ? sectorYRamoOrdenanza(cod) : null;
                  return (
                    <div
                      key={a.id}
                      style={{
                        padding: '.5rem .65rem',
                        borderRadius: 6,
                        background: 'var(--bg-1)',
                        border: '1px solid var(--border)',
                        fontSize: '.82rem',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        {a.principal && <span className="badge" style={{ fontSize: '.7rem' }}>⭐ Principal</span>}
                        <span className="mono" style={{ fontWeight: 700 }}>{a.ordenanzaCodigo || a.ciiuCodigo || '—'}</span>
                        {val && <span className="badge" style={{ fontSize: '.72rem' }}>{resumenValor(val)}</span>}
                        {a.enteId && (
                          <span className="muted" style={{ fontSize: '.76rem' }}>
                            · {entesPorId.get(a.enteId) ?? a.enteId}
                          </span>
                        )}
                      </div>
                      {(a.descripcion || cat?.descripcion) && (
                        <div style={{ marginTop: '.2rem' }}>{a.descripcion || cat?.descripcion}</div>
                      )}
                      <div className="muted" style={{ fontSize: '.74rem', marginTop: '.15rem' }}>
                        {sr ? `${sr.ramo} · Sector ${sr.sector} · ` : ''}Desde {fechaCorta(a.desde)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {inactivas.length > 0 && (
              <p className="muted" style={{ fontSize: '.75rem', margin: '.5rem 0 0' }}>
                +{inactivas.length} actividad(es) dada(s) de baja en historial.
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
