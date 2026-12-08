import { useMemo } from 'react';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { date, money } from '@/shared/lib/format';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { totalizarFacturasBuzon as totalizar } from './facturasCargadasReporte';
import type { EmpresaReceptora } from './empresasReceptoras.repository';
import type { FacturaBuzon } from './facturasBuzon.repository';

export function ResumenBuzonEmpresa({
  empresa, facturas,
}: {
  empresa: EmpresaReceptora;
  facturas: FacturaBuzon[];
}) {
  const totalesEmpresa = useMemo(() => {
    const montos = totalizar(facturas);
    const proveedores = new Set(facturas.filter((f) => f.estatus !== 'descartada' && f.proveedorNombre).map((f) => f.proveedorNombre));
    return {
      ...montos,
      recibidas: facturas.filter((f) => f.estatus === 'recibida').length,
      enRevision: facturas.filter((f) => f.estatus === 'en_revision').length,
      retenidas: facturas.filter((f) => f.estatus === 'retenida').length,
      descartadas: facturas.filter((f) => f.estatus === 'descartada').length,
      total: facturas.length,
      proveedoresCount: proveedores.size,
    };
  }, [facturas]);

  const textoReporte = useMemo(() => {
    const lineas = [
      `📊 *REPORTE DE FACTURAS DEL BUZÓN*`,
      `🏢 *Empresa:* ${empresa.nombre}`,
      `🆔 *RIF:* ${empresa.rif || 'Sin RIF'}`,
      empresa.municipio ? `📍 *Ubicación:* ${empresa.municipio}${empresa.estado ? `, ${empresa.estado}` : ''}` : '',
      `📅 *Fecha del reporte:* ${date(hoyVenezuela())}`,
      `────────────────────────`,
      `📦 *Facturas cargadas:* ${totalesEmpresa.total}`,
      `📥 *Por revisar:* ${totalesEmpresa.recibidas} | ⏳ *En revisión:* ${totalesEmpresa.enRevision}`,
      `✅ *Retención hecha:* ${totalesEmpresa.retenidas} | ✖ *Descartadas:* ${totalesEmpresa.descartadas}`,
      `👥 *Proveedores:* ${totalesEmpresa.proveedoresCount}`,
      `🇻🇪 *Monto total (sin descartadas):* ${money(totalesEmpresa.bs, 'Bs')}`,
      totalesEmpresa.usd != null && totalesEmpresa.vigentes > 0 ? `💵 *Equivalente:* ${money(totalesEmpresa.usd, 'USD')}` : '',
      `────────────────────────`,
      `_Módulo de Retenciones_`,
    ];
    return lineas.filter(Boolean).join('\n');
  }, [empresa, totalesEmpresa]);

  return (
    <section>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ background: 'var(--surface-2)', padding: '0.85rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <strong style={{ fontSize: '1.05rem', display: 'block' }}>{empresa.nombre}</strong>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                RIF: {empresa.rif || 'Sin RIF'} {empresa.municipio ? `· ${empresa.municipio}` : ''}
              </div>
            </div>
            <span style={{ color: empresa.colorBadge, fontSize: '1.5rem' }}>●</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: '0.75rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border)' }}>
            <div>
              <small className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>TOTAL FACTURADO (BS)</small>
              <strong style={{ fontSize: '1.2rem', color: 'var(--primary-2)' }}>{money(totalesEmpresa.bs, 'Bs')}</strong>
              <small className="muted" style={{ display: 'block', fontSize: '0.72rem' }}>Sin las descartadas</small>
            </div>
            {totalesEmpresa.usd != null && totalesEmpresa.vigentes > 0 && (
              <div>
                <small className="muted" style={{ display: 'block', fontSize: '0.75rem' }}>EQUIVALENTE ($)</small>
                <strong style={{ fontSize: '1.2rem' }}>{money(totalesEmpresa.usd, 'USD')}</strong>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.5rem', textAlign: 'center' }}>
          <div style={{ background: 'var(--surface-1)', padding: '0.6rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800 }}>{totalesEmpresa.total}</div>
            <small className="muted" style={{ fontSize: '0.75rem' }}>Facturas cargadas</small>
          </div>
          <div style={{ background: 'var(--surface-1)', padding: '0.6rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#2563eb' }}>{totalesEmpresa.recibidas}</div>
            <small className="muted" style={{ fontSize: '0.75rem' }}>Por revisar</small>
          </div>
          <div style={{ background: 'var(--surface-1)', padding: '0.6rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#d97706' }}>{totalesEmpresa.enRevision}</div>
            <small className="muted" style={{ fontSize: '0.75rem' }}>En revisión</small>
          </div>
          <div style={{ background: 'var(--surface-1)', padding: '0.6rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#059669' }}>{totalesEmpresa.retenidas}</div>
            <small className="muted" style={{ fontSize: '0.75rem' }}>Retención hecha</small>
          </div>
        </div>

        <div style={{ marginTop: '0.5rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.35rem' }}>
            📱 Enviar el resumen de la empresa por WhatsApp:
          </div>
          <CompartirWhatsapp texto={textoReporte} />
        </div>
      </div>
    </section>
  );
}
