import { readFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';
import { afterEach, expect, it, vi } from 'vitest';
import { fragmentosParrafoActa } from './actas';
import { dibujarParrafoActa } from './dibujarParrafoActa';
import { cargarLogoActa, dibujarLogoActa } from './logoActa';

vi.mock('@/shared/lib/supabase', () => ({ supabase: {} }));
afterEach(() => vi.unstubAllGlobals());

it('dibuja en negrita al destinatario, su cédula y el bien entregado', () => {
  const partes = fragmentosParrafoActa({
    empresa: 'Empresa de prueba', entregaNombre: 'Lucía Gómez', entregaCedula: 'V12345678',
    entregaCargo: 'Gerente', recibeNombre: 'María Pérez', recibeCedula: 'V22345678',
    items: [{ descripcion: 'radio portátil', cantidad: 1, unidad: null, serial: 'AB123', numero_linea: null, retornable: true }],
  });
  const doc = new jsPDF({ unit: 'pt' });
  const estilos = new Map<string, string>();
  const texto = doc.text.bind(doc);
  vi.spyOn(doc, 'text').mockImplementation((palabra, x, y) => {
    estilos.set(String(palabra), doc.getFont().fontStyle);
    expect(y).toBeGreaterThanOrEqual(50);
    expect(x + doc.getTextWidth(String(palabra))).toBeLessThanOrEqual(300.001);
    return texto(palabra, x, y);
  });
  expect(dibujarParrafoActa(doc, partes, 50, 50, 250)).toBeGreaterThan(80);
  for (const palabra of ['MARÍA', 'PÉREZ', 'V-22.345.678)', 'RADIO', 'PORTÁTIL,', 'AB123.']) {
    expect(estilos.get(palabra)).toBe('bold');
  }
  expect(estilos.get('LUCÍA')).toBe('normal');
});

it('incrusta el logo propio para cada empresa conocida y omite los logos ajenos', async () => {
  const fetchLogo = vi.fn(async (url: string) => {
    const archivo = new URL(url, 'https://sistema.example').pathname.split('/').at(-1)!;
    return new Response(readFileSync('public/' + decodeURIComponent(archivo)));
  });
  vi.stubGlobal('fetch', fetchLogo);
  for (const [clave, archivo] of Object.entries({
    GT: 'Logo Golden Touch.jpg', MGG: 'Mineral Group Guayana.jpg', MTO: 'Logo MTO.png',
  })) {
    const logo = await cargarLogoActa(clave);
    expect(fetchLogo.mock.lastCall?.[0]).toContain(encodeURIComponent(archivo));
    expect(logo).not.toBeNull();
    const doc = new jsPDF({ unit: 'pt' });
    dibujarLogoActa(doc, logo!, 50, 50, 50);
    expect(doc.output()).toContain('/Subtype /Image');
  }
  expect(await cargarLogoActa('OTRA')).toBeNull();
  expect(fetchLogo).toHaveBeenCalledTimes(3);
  const personalizada = {
    id: 'otra', clave: 'OTRA', nombre: 'Otra empresa', rif: null, moneda: null,
    logoPath: 'https://archivos.example/Mineral%20Group%20Guayana.jpg', activa: true, orden: 1,
  };
  expect(await cargarLogoActa('OTRA', personalizada)).not.toBeNull();
  expect(fetchLogo.mock.lastCall?.[0]).toBe(personalizada.logoPath);
});
