/* ============================================================
   Software Product Line (GT + MGG) · Carga de datos para Reporte Dinámico de Casiterita
   Lee en paralelo todas las fuentes disponibles en el sistema actual:
     · casiterita_detalle (inventario físico Los Pinos — MGG)
     · existencias + productos de casiterita (fallback stock — GT / MGG)
     · casiterita_exportaciones + casiterita_lotes (exportaciones — MGG)
     · casiterita_libro + recepcion_cierres / recepciones_cierres (recepciones / PMP)
     · transferencias_casiterita_inter (traslados GT ↔ MGG)
   Tolera de forma explícita y silenciosa tablas ausentes entre productos de la línea.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import {
  normalizarNumeroRecepcion,
  round2,
  type AmbitoCasiterita,
  type FilaReporteCasiterita,
} from './casiteritaReporteDinamico';

type Row = Record<string, unknown>;

function faltaTabla(e: unknown): boolean {
  const msg = String((e as { message?: string })?.message ?? '');
  const code = String((e as { code?: string })?.code ?? '');
  return code === '42P01' || code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg);
}

async function leerTablaSegura(tabla: string, orderCol?: string, ascending = false, limit = 1500): Promise<Row[]> {
  try {
    let q = supabase.from(tabla).select('*');
    if (orderCol) q = q.order(orderCol, { ascending });
    const { data, error } = await q.limit(limit);
    if (error) {
      if (faltaTabla(error)) return [];
      return [];
    }
    return (data ?? []) as Row[];
  } catch {
    return [];
  }
}

const CAT_LABEL: Record<string, string> = {
  bigbag: 'BIG BAG',
  saco: 'SACO',
  tobo: 'TOBO',
  hielo: 'BOLSA DE HIELO',
};

const isoFecha = (v: unknown): string => {
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
};

export interface DatosReporteCasiterita {
  porAmbito: Record<AmbitoCasiterita, FilaReporteCasiterita[]>;
}

export async function cargarDatosReporteCasiterita(): Promise<DatosReporteCasiterita> {
  const [
    detalleRaw,
    exposRaw,
    lotesRaw,
    libroRaw,
    cierresMggRaw,
    cierresGtRaw,
    trasladosRaw,
    existenciasRaw,
    productosRaw,
  ] = await Promise.all([
    leerTablaSegura('casiterita_detalle', 'created_at', true, 2000),
    leerTablaSegura('casiterita_exportaciones', 'numero', false, 1000),
    leerTablaSegura('casiterita_lotes', 'fecha', false, 2000),
    leerTablaSegura('casiterita_libro', 'fecha', false, 2000),
    leerTablaSegura('recepcion_cierres', 'fecha', false, 500),
    leerTablaSegura('recepciones_cierres', 'fecha', false, 500),
    leerTablaSegura('transferencias_casiterita_inter', 'created_at', false, 1000),
    leerTablaSegura('existencias', undefined, true, 2000),
    leerTablaSegura('productos', undefined, true, 2000),
  ]);

  // 1. ÁMBITO: INVENTARIO CASITERITA
  const detalleActivos = detalleRaw.filter((r) => !r.eliminado_en);
  let inventario: FilaReporteCasiterita[] = detalleActivos.map((r, idx) => {
    const pesoNeto = round2(Number(r.peso_neto_kgs) || 0);
    const pesoCas = round2(Number(r.peso_casiterita_kgs) || 0);
    const tara = round2(pesoCas - pesoNeto);
    const prom = r.prom_sn != null && Number.isFinite(Number(r.prom_sn)) ? round2(Number(r.prom_sn)) : null;
    const puro = r.peso_puro_sn != null && Number.isFinite(Number(r.peso_puro_sn))
      ? round2(Number(r.peso_puro_sn))
      : (prom != null ? round2((prom * pesoCas) / 100) : 0);
    const tasa = r.tasa != null && Number.isFinite(Number(r.tasa)) ? round2(Number(r.tasa)) : null;
    const catKey = String(r.categoria ?? 'bigbag').toLowerCase();
    return {
      id: `inv-${String(r.id ?? idx)}`,
      ambito: 'inventario',
      item_orden: r.item_orden != null && Number.isFinite(Number(r.item_orden)) ? Number(r.item_orden) : idx + 1,
      fecha: isoFecha(r.fecha_analisis) || isoFecha(r.created_at),
      recepcion: normalizarNumeroRecepcion(r.recepcion as string | null, r.nota as string | null),
      aliado: String(r.procedencia ?? 'SIN PROCEDENCIA').trim().toUpperCase(),
      exportacion: '—',
      codigo: String(r.precinto ?? '').trim() || `Ítem ${r.item_orden ?? idx + 1}`,
      categoria: CAT_LABEL[catKey] ?? catKey.toUpperCase(),
      estado: 'En inventario',
      n_analisis: String(r.n_analisis ?? '').trim(),
      precinto: String(r.precinto ?? '').trim(),
      peso_neto_kg: pesoNeto,
      tara_kg: tara,
      peso_casiterita_kg: pesoCas,
      tenor_sn_pct: prom,
      peso_puro_sn_kg: puro,
      tasa_usd: tasa,
      valor_usd: round2(pesoCas * (tasa ?? 0)),
      kg_mgg: null,
      resguardo_kg: null,
      muestras_kg: null,
      merma_kg: null,
      nota: String(r.nota ?? '').trim(),
    };
  });

  // Fallback para sistemas sin tabla `casiterita_detalle` (p. ej. Golden Touch): leer stock de productos de casiterita
  if (!inventario.length && productosRaw.length) {
    const prodCas = new Map<string, Row>();
    for (const p of productosRaw) {
      const txt = `${String(p.nombre ?? '')} ${String(p.categoria ?? '')} ${String(p.sku ?? '')}`.toLowerCase();
      if (txt.includes('casiterita') || txt.includes('sno2') || txt.includes('sno₂')) {
        prodCas.set(String(p.id), p);
      }
    }
    inventario = existenciasRaw
      .filter((e) => prodCas.has(String(e.producto_id)) && Number(e.stock) > 0)
      .map((e, idx) => {
        const p = prodCas.get(String(e.producto_id))!;
        const kg = round2(Number(e.stock) || 0);
        const precio = Number(p.precio_unitario ?? p.costo_unitario ?? 0) || 0;
        return {
          id: `stk-${String(e.id ?? idx)}`,
          ambito: 'inventario',
          item_orden: idx + 1,
          fecha: isoFecha(e.updated_at ?? p.updated_at ?? p.created_at),
          recepcion: 'STOCK ACTUAL',
          aliado: String(e.almacen ?? 'ALMACÉN PRINCIPAL').toUpperCase(),
          exportacion: '—',
          codigo: String(p.sku ?? 'CASITERITA'),
          categoria: String(p.categoria ?? 'MINERAL').toUpperCase(),
          estado: 'En inventario',
          n_analisis: '',
          precinto: '',
          peso_neto_kg: kg,
          tara_kg: 0,
          peso_casiterita_kg: kg,
          tenor_sn_pct: null,
          peso_puro_sn_kg: 0,
          tasa_usd: precio > 0 ? round2(precio) : null,
          valor_usd: round2(kg * precio),
          kg_mgg: null,
          resguardo_kg: null,
          muestras_kg: null,
          merma_kg: null,
          nota: String(p.nombre ?? ''),
        };
      });
  }

  // 2. ÁMBITO: EXPORTACIONES Y LOTES
  const expoMap = new Map<string, Row>(exposRaw.map((e) => [String(e.id), e]));
  const exportaciones: FilaReporteCasiterita[] = lotesRaw.map((l, idx) => {
    const exp = expoMap.get(String(l.exportacion_id));
    const expNum = exp?.numero != null ? `EXP-${String(exp.numero).padStart(3, '0')}` : 'SIN EXPORTACIÓN';
    const kg = round2(Number(l.kg) || 0);
    const ley = l.ley_sgs != null && Number.isFinite(Number(l.ley_sgs))
      ? round2(Number(l.ley_sgs) <= 1 ? Number(l.ley_sgs) * 100 : Number(l.ley_sgs))
      : null;
    const snKg = ley != null ? round2((kg * ley) / 100) : 0;
    const costo = l.costo_hist != null && Number.isFinite(Number(l.costo_hist)) ? round2(Number(l.costo_hist)) : 0;
    const kgMgg = l.kg_mgg_hist != null && Number.isFinite(Number(l.kg_mgg_hist)) ? round2(Number(l.kg_mgg_hist)) : null;
    const muestras = l.muestras_kg != null && Number.isFinite(Number(l.muestras_kg)) ? round2(Number(l.muestras_kg)) : 0;
    const merma = l.merma_kg != null && Number.isFinite(Number(l.merma_kg)) ? round2(Number(l.merma_kg)) : 0;
    const compradorDest = [exp?.comprador, exp?.destino].filter(Boolean).join(' · ') || 'EXPORTACIÓN CASITERITA';
    return {
      id: `exp-${String(l.id ?? idx)}`,
      ambito: 'exportaciones',
      item_orden: idx + 1,
      fecha: isoFecha(l.fecha) || isoFecha(exp?.fecha),
      recepcion: expNum,
      aliado: String(compradorDest).toUpperCase(),
      exportacion: expNum,
      codigo: String(l.codigo ?? '').trim() || `LOTE ${idx + 1}`,
      categoria: l.historico === true ? 'HISTÓRICO' : 'LOTE EXPORTACIÓN',
      estado: String(l.estado) === 'despachado' ? 'Despachado' : 'En galpón',
      n_analisis: '',
      precinto: String(l.precintos ?? '').trim(),
      peso_neto_kg: round2(kg + muestras + merma),
      tara_kg: 0,
      peso_casiterita_kg: kg,
      tenor_sn_pct: ley,
      peso_puro_sn_kg: snKg,
      tasa_usd: kg > 0 && costo > 0 ? round2(costo / kg) : null,
      valor_usd: costo,
      kg_mgg: kgMgg,
      resguardo_kg: kgMgg != null ? round2(Math.max(0, kg - kgMgg)) : null,
      muestras_kg: muestras,
      merma_kg: merma,
      nota: [l.motivo, l.despachado_en ? `Despachado: ${isoFecha(l.despachado_en)}` : '', exp?.nota].filter(Boolean).join(' · '),
    };
  });

  // 3. ÁMBITO: RECEPCIONES Y LIBRO PMP
  const recepciones: FilaReporteCasiterita[] = [];
  for (const [idx, m] of libroRaw.entries()) {
    const kgG = round2(Number(m.kg_global ?? m.kg) || 0);
    const kgM = m.kg_mgg != null && Number.isFinite(Number(m.kg_mgg)) ? round2(Number(m.kg_mgg)) : null;
    const resg = kgM != null ? round2(Math.max(0, kgG - kgM)) : null;
    const tasa = m.tasa != null && Number.isFinite(Number(m.tasa)) ? round2(Number(m.tasa)) : null;
    const costo = m.costo != null && Number.isFinite(Number(m.costo)) ? round2(Number(m.costo)) : 0;
    const tipoStr = String(m.tipo ?? 'movimiento').toUpperCase();
    recepciones.push({
      id: `lib-${String(m.id ?? idx)}`,
      ambito: 'recepciones',
      item_orden: idx + 1,
      fecha: isoFecha(m.fecha),
      recepcion: normalizarNumeroRecepcion(m.recepcion_numero as number | null, `${String(m.descripcion ?? '')} ${String(m.nota ?? '')}`),
      aliado: String(m.procedencia ?? m.descripcion ?? 'LIBRO PMP').trim().toUpperCase(),
      exportacion: '—',
      codigo: String(m.descripcion ?? '').trim().slice(0, 40) || tipoStr,
      categoria: tipoStr,
      estado: String(m.origen) === 'excel' ? 'Histórico Excel' : 'Sistema',
      n_analisis: '',
      precinto: '',
      peso_neto_kg: kgG,
      tara_kg: 0,
      peso_casiterita_kg: kgG,
      tenor_sn_pct: null,
      peso_puro_sn_kg: 0,
      tasa_usd: tasa,
      valor_usd: costo,
      kg_mgg: kgM,
      resguardo_kg: resg,
      muestras_kg: null,
      merma_kg: null,
      nota: [m.descripcion, m.nota].filter(Boolean).join(' · '),
    });
  }

  // Si no hay `casiterita_libro` (p. ej. GT), construir desde cierres de recepción
  const cierresAll = [...cierresMggRaw, ...cierresGtRaw];
  if (!recepciones.length && cierresAll.length) {
    for (const [idx, c] of cierresAll.entries()) {
      const neto = round2(Number(c.neto_seco ?? c.peso_seco ?? c.total_kg) || 0);
      if (neto <= 0) continue;
      const tasa = c.tasa_final != null && Number.isFinite(Number(c.tasa_final)) ? round2(Number(c.tasa_final)) : null;
      recepciones.push({
        id: `cie-${String(c.id ?? idx)}`,
        ambito: 'recepciones',
        item_orden: idx + 1,
        fecha: isoFecha(c.fecha ?? c.created_at),
        recepcion: normalizarNumeroRecepcion(c.numero as number | null),
        aliado: String(c.grupo_nombre ?? c.procedencia ?? 'RECEPCIÓN').trim().toUpperCase(),
        exportacion: '—',
        codigo: `Cierre #${String(c.numero ?? idx + 1)}`,
        categoria: 'CIERRE RECEPCIÓN',
        estado: 'Cerrada',
        n_analisis: '',
        precinto: '',
        peso_neto_kg: neto,
        tara_kg: 0,
        peso_casiterita_kg: neto,
        tenor_sn_pct: null,
        peso_puro_sn_kg: 0,
        tasa_usd: tasa,
        valor_usd: round2(neto * (tasa ?? 0)),
        kg_mgg: neto,
        resguardo_kg: 0,
        muestras_kg: null,
        merma_kg: null,
        nota: String(c.almacen_neto ?? '').trim(),
      });
    }
  }

  // 4. ÁMBITO: TRASLADOS INTER-SISTEMA GT ↔ MGG
  const traslados: FilaReporteCasiterita[] = trasladosRaw.map((t, idx) => {
    const kg = round2(Number(t.kg ?? t.cantidad ?? t.peso_kg) || 0);
    const estRaw = String(t.estado ?? 'enviado').toLowerCase();
    const estadoMap: Record<string, string> = {
      confirmada: 'Confirmada',
      confirmado: 'Confirmada',
      enviada: 'Enviada',
      enviado: 'Enviada',
      pendiente: 'Pendiente',
      error: 'Con error',
      revertida: 'Revertida',
    };
    return {
      id: `tra-${String(t.id ?? idx)}`,
      ambito: 'traslados',
      item_orden: idx + 1,
      fecha: isoFecha(t.created_at ?? t.fecha),
      recepcion: normalizarNumeroRecepcion(t.recepcion as string | null, String(t.resumen ?? '')),
      aliado: String(t.destino_label ?? t.origen_almacen ?? t.almacen_origen ?? 'TRASLADO INTER-SISTEMA').trim().toUpperCase(),
      exportacion: '—',
      codigo: String(t.transf_id ?? t.codigo ?? `TR-${idx + 1}`).slice(0, 24),
      categoria: 'TRASLADO GT ↔ MGG',
      estado: estadoMap[estRaw] ?? estRaw.toUpperCase(),
      n_analisis: '',
      precinto: '',
      peso_neto_kg: kg,
      tara_kg: 0,
      peso_casiterita_kg: kg,
      tenor_sn_pct: null,
      peso_puro_sn_kg: 0,
      tasa_usd: null,
      valor_usd: 0,
      kg_mgg: null,
      resguardo_kg: null,
      muestras_kg: null,
      merma_kg: null,
      nota: [t.resumen, t.actor_name ? `Por: ${String(t.actor_name)}` : '', t.error_msg].filter(Boolean).join(' · '),
    };
  });

  return {
    porAmbito: {
      inventario,
      exportaciones,
      recepciones,
      traslados,
    },
  };
}
