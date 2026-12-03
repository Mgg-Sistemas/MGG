interface TablaDiagrama {
  id: string;
  columnas: { nombre: string; tipo: string; clave: string }[];
  referencias: { destino: string; nombre: string }[];
}

const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => {
  const entidades: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  return entidades[c];
});

export function imagenEsquema(tablas: TablaDiagrama[], empresa: string, foco?: string) {
  const vecinos = new Set([foco, ...(tablas.find((t) => t.id === foco)?.referencias.map((r) => r.destino) ?? [])]);
  if (foco) tablas.forEach((t) => { if (t.referencias.some((r) => r.destino === foco)) vecinos.add(t.id); });
  const visibles = foco ? tablas.filter((t) => vecinos.has(t.id)) : tablas;
  const cantidadGrupos = Math.max(1, Math.ceil(Math.sqrt(visibles.length)));
  const grupos = foco ? [
    visibles.filter((t) => t.id !== foco && t.referencias.some((r) => r.destino === foco)),
    visibles.filter((t) => t.id === foco),
    visibles.filter((t) => t.id !== foco && !t.referencias.some((r) => r.destino === foco)),
  ] : Array.from({ length: cantidadGrupos }, (_, i) =>
    visibles.filter((_, j) => j % cantidadGrupos === i));
  const margen = 30;
  const fila = 21;
  const cabecera = 30;
  const separacion = 100;
  const anchoTarjeta = Math.max(300, ...visibles.flatMap((t) => [t.id.length * 10 + 24, ...t.columnas.map((c) => (c.nombre.length + c.tipo.length + c.clave.length) * 8 + 45)]));
  const tarjetas = grupos.flatMap((grupo, i) => {
    let y = 90;
    return grupo.map((tabla) => {
      const alto = cabecera + tabla.columnas.length * fila + 8;
      const tarjeta = { ...tabla, x: margen + i * (anchoTarjeta + separacion), y, alto };
      y += alto + separacion / 2;
      return tarjeta;
    });
  });
  const ancho = margen * 2 + grupos.length * anchoTarjeta + (grupos.length - 1) * separacion;
  const alto = Math.max(130, ...tarjetas.map((t) => t.y + t.alto + margen));
  const porId = new Map(tarjetas.map((t) => [t.id, t]));
  const enlaces = tarjetas.flatMap((t) => t.referencias.map((r, i) => {
    const destino = porId.get(r.destino);
    if (!destino) return '';
    const y1 = t.y + cabecera / 2 + (i % 5) * 3;
    const y2 = destino.y + cabecera / 2;
    const izquierda = destino.x < t.x;
    const x1 = izquierda ? t.x : t.x + anchoTarjeta;
    const x2 = izquierda ? destino.x + anchoTarjeta : destino.x;
    const curva = (x1 + x2) / 2;
    const desvio = x1 + 22 + (i % 5) * 5;
    const ruta = t.id === destino.id
      ? `M ${x1} ${y1} H ${desvio} V ${y2 + 20} H ${x1}`
      : destino.x === t.x
        ? `M ${x1} ${y1} H ${desvio} V ${y2} H ${x1}`
        : `M ${x1} ${y1} H ${curva} V ${y2} H ${x2}`;
    return `<path d="${ruta}" fill="none" stroke="#60738a" stroke-width="1.5" marker-end="url(#referencia)"><title>${escapar(r.nombre)}</title></path>`;
  }));
  const bloques = tarjetas.map((t) => {
    const columnas = t.columnas.map((c, i) => {
      const y = cabecera + fila * i;
      const nombre = (c.clave ? c.clave + ' · ' : '') + c.nombre;
      return `<rect x="1" y="${y}" width="${anchoTarjeta - 2}" height="${fila}" fill="${i % 2 ? '#f1f5f9' : '#fff'}"/><text x="10" y="${y + 15}">${escapar(nombre)}</text><text x="${anchoTarjeta - 10}" y="${y + 15}" text-anchor="end" fill="#475569">${escapar(c.tipo)}</text>`;
    }).join('');
    return `<g transform="translate(${t.x},${t.y})"><rect width="${anchoTarjeta}" height="${t.alto}" rx="6" fill="#fff" stroke="#94a3b8"/><rect width="${anchoTarjeta}" height="${cabecera}" rx="5" fill="${t.id === foco ? '#b45309' : '#1e293b'}"/><text x="10" y="20" fill="#fff" font-size="15" font-weight="bold">${escapar(t.id)}</text>${columnas}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}"><defs><marker id="referencia" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#60738a"/></marker></defs><rect width="100%" height="100%" fill="#e9edf2"/><g fill="#172236" font-family="Arial, sans-serif" font-size="12"><text x="${margen}" y="38" font-size="22" font-weight="bold">${escapar(empresa)} · Diagrama de relaciones</text><text x="${margen}" y="63">PK = clave primaria · FK = clave foránea · ${foco ? escapar(foco) + ' y sus relaciones directas' : visibles.length + ' tablas y vistas'}</text>${enlaces.join('')}${bloques.join('')}</g></svg>`;
  return { svg, ancho, alto };
}

export async function diagramaPng(imagen: ReturnType<typeof imagenEsquema>): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([imagen.svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1.5, 8192 / Math.max(imagen.ancho, imagen.alto), Math.sqrt(24_000_000 / (imagen.ancho * imagen.alto)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(imagen.ancho * escala);
    canvas.height = Math.ceil(imagen.alto * escala);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no pudo preparar la imagen.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('El navegador no pudo guardar la imagen.'));
    }, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
