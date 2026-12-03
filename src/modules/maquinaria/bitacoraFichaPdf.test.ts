import { it, expect, vi } from 'vitest';
import { previewPdf } from '@/shared/lib/reportePreview';
import { fichaEquipoPdf } from './flotaPdf';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';

vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn() }));
vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null }));
vi.mock('@/shared/lib/directorioUsuarios', () => ({ quienSync: () => '' }));
vi.mock('./osFotos.repository', () => ({ fotosOrdenConUrl: async () => [] }));

it.each(['tabla', 'ficha'] as const)('integra identificación e historial filtrado en formato %s', async (formato) => {
  const equipo = { equipo: 'EXCAVADORA PRUEBA', marca: 'Marca prueba', serial: 'PIN-009', placa: 'ABC123' } as MaquinariaEquipo;
  await fichaEquipoPdf(equipo, { horometro: 90, km: null, restantesHrs: 30, restantesKm: null, ultimoSurtido: null }, [], [], [], {
    movimientos: [{ fecha: '2026-12-02', origen: 'Bitácora', tipo: 'Cambio de aceite', detalle: 'Filtro instalado', repuesto: 'Filtro 10' }],
    formato,
    filtros: 'Filtro aplicado',
  });
  const [doc, nombre] = vi.mocked(previewPdf).mock.lastCall!;
  const pdf = new TextDecoder().decode(doc.output('arraybuffer') as ArrayBuffer);
  for (const texto of ['EXCAVADORA PRUEBA', 'PIN-009', 'ABC123', 'Filtro aplicado', 'Cambio de aceite', 'Filtro instalado', 'Filtro 10']) expect(pdf).toContain(texto);
  expect(nombre).toContain('Ficha de bitácora');
});
