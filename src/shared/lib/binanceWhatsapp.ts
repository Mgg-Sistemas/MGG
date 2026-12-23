const CAMPOS = [
  ['nombre', 'Nombre'], ['correo', 'Correo'], ['alias', 'Alias'], ['id', 'ID'], ['trc20', 'TRC20'],
] as const;

export function camposBinance(datos: Record<string, string> = {}) {
  const legado = datos.email_o_id?.trim() ?? '';
  const seleccion = datos.binance_whatsapp?.split(',');
  return CAMPOS.map(([clave, etiqueta]) => {
    const coincideLegado = (clave === 'correo' && legado.includes('@')) || (clave === 'id' && /^\d+$/.test(legado));
    const anterior = coincideLegado ? legado : '';
    const valor = (datos[clave] || (clave === 'correo' ? datos.email : '') || anterior || '');
    return { clave, etiqueta, valor, incluido: seleccion ? seleccion.includes(clave) : Boolean(valor.trim()) };
  });
}

export function lineasBinanceWhatsapp(datos: Record<string, string> = {}, soloSeleccionados = true): string[] {
  const lineas = camposBinance(datos).filter((campo) => (!soloSeleccionados || campo.incluido) && campo.valor.trim()).map(({ etiqueta, valor }) => etiqueta + ': ' + valor.trim());
  const legado = datos.email_o_id?.trim();
  if ((!soloSeleccionados || datos.binance_whatsapp === undefined) && legado && !legado.includes('@') && !/^\d+$/.test(legado)) {
    lineas.push('Correo/ID: ' + legado);
  }
  return lineas;
}

export function pagoSoloDivisaOBinance(metodos: readonly { metodo: string }[] | null | undefined): boolean {
  return Boolean(metodos?.length && metodos.every(
    ({ metodo }) => metodo === 'divisas_efectivo' || metodo === 'binance_usdt' || metodo === 'zelle',
  ));
}
