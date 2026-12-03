import { describe, expect, it } from 'vitest';
import { imagenEsquema } from './esquemaImagen';

describe('imagenEsquema', () => {
  const tablas = [
    { id: 'public.detalles', columnas: [{ nombre: 'orden_id', tipo: 'uuid', clave: 'FK' }], referencias: [{ destino: 'public.ordenes', nombre: 'FK "orden"' }] },
    { id: 'public.ordenes', columnas: [{ nombre: 'id', tipo: 'uuid', clave: 'PK' }], referencias: [] },
    { id: 'public.otra', columnas: [], referencias: [] },
  ];

  it('incluye columnas, claves y flechas en la imagen de toda la base', () => {
    const { svg } = imagenEsquema(tablas, 'GT & MGG');
    expect(svg).toContain('GT &amp; MGG');
    expect(svg).toContain('PK · id');
    expect(svg).toContain('FK · orden_id');
    expect(svg).toContain('public.otra');
    expect(svg).toContain('marker-end="url(#referencia)"');
  });

  it('limita la imagen de una tabla a las relaciones directas', () => {
    const { svg } = imagenEsquema(tablas, 'MGG', 'public.ordenes');
    expect(svg).toContain('public.detalles');
    expect(svg).not.toContain('public.otra');
  });
});
