import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const rrhh = process.argv[2] === '--check-rrhh' || process.argv[2] === '--sync-rrhh';
const inventario = ['--check-inventario', '--sync-inventario'].includes(process.argv[2]);
const carga = ['--check-carga', '--sync-carga'].includes(process.argv[2]);
const binance = ['--check-binance', '--sync-binance'].includes(process.argv[2]);
const pdf = ['--check-pdf', '--sync-pdf'].includes(process.argv[2]);
const facturas = ['--check-facturas', '--sync-facturas'].includes(process.argv[2]);
const vacaciones = ['--check-vacaciones', '--sync-vacaciones'].includes(process.argv[2]);
const cuentasRrhh = ['--check-cuentas-rrhh', '--sync-cuentas-rrhh'].includes(process.argv[2]);
const lockName = cuentasRrhh ? 'product-line.cuentas-rrhh.lock.json' : vacaciones ? 'product-line.vacaciones.lock.json' : facturas ? 'product-line.facturas.lock.json' : pdf ? 'product-line.pdf.lock.json' : binance ? 'product-line.binance.lock.json' : carga ? 'product-line.carga.lock.json' : inventario ? 'product-line.inventario.lock.json' : rrhh ? 'product-line.rrhh.lock.json' : 'product-line.lock.json';
const lockFile = new URL(lockName, root);
const lock = JSON.parse(readFileSync(lockFile, 'utf8'));

function gitBlob(text) {
  const bytes = Buffer.from(text.replace(/\r\n/g, '\n'), 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function check() {
  for (const [path, hash] of Object.entries(lock.assets)) {
    if (!(cuentasRrhh ? /^src\/modules\/rrhh\/(?:(?:reporteCuentasBancarias|SelectorTasaCsv|SelectorColumnasRrhh|DescargarAbonosRrhh|SeleccionarNominaAbonos)\.tsx|archivoAbonosNomina\.ts)$/ : vacaciones ? /^src\/modules\/rrhh\/vacacionesPlan(?:\.repository)?\.ts$/ : facturas ? /^src\/modules\/retenciones\/(?:ReporteFacturasSistema\.tsx|navegacionRetenciones\.ts|MensajeCobroReintegroModal\.tsx|SoportesReintegro\.tsx|ReintegrosRetencionesAcceso\.tsx|ReporteReintegroProveedores\.tsx|ReporteReintegrosCompras\.tsx|EnlaceOrdenReintegro\.tsx|reintegrosProveedoresPdf\.ts|AvisoReintegroProveedor\.tsx|TablaIslrModal\.tsx|baseIslrServicios(?:\.test)?\.ts|islrFiscalParaPago\.ts|tablaIslrDecreto1808\.json)$/ : pdf ? /^src\/shared\/lib\/descargaPdf\.ts$/ : binance ? /^src\/shared\/lib\/binanceWhatsapp\.ts$/ : carga ? /^src\/(?:shared\/ui\/CargaModulo\.(?:css|tsx)|modules\/delivery\/VehiculosPanel\.tsx)$/ : rrhh ? /^src\/modules\/rrhh\/(?:(?:ControlPermisos|ReportePermisosModal)\.tsx|(?:controlPermisosPdf|permisosLottt)\.ts)$/ : /^src\/modules\/(?:recepciones|pedidos|maquinaria|inventario)\/[A-Za-z0-9.]+\.tsx?$/).test(path)) {
      throw new Error(`Ruta de activo inválida: ${path}`);
    }
    if (gitBlob(readFileSync(new URL(path, root), 'utf8')) !== hash) {
      throw new Error(`El activo ${path} difiere de la versión indicada en product-line.lock.json`);
    }
  }
}

const [action, sourceDirectory, commit, extra] = process.argv.slice(2);
try {
  if ((action === '--check' || action === '--check-rrhh' || action === '--check-inventario' || action === '--check-carga' || action === '--check-binance' || action === '--check-pdf' || action === '--check-facturas' || action === '--check-vacaciones' || action === '--check-cuentas-rrhh') && !sourceDirectory) {
    check();
    console.log(`Los activos coinciden con ${lock.source}@${lock.commit}`);
  } else if ((action === '--sync' || action === '--sync-rrhh' || action === '--sync-inventario' || action === '--sync-carga' || action === '--sync-binance' || action === '--sync-pdf' || action === '--sync-facturas' || action === '--sync-vacaciones' || action === '--sync-cuentas-rrhh') && sourceDirectory && /^[a-f0-9]{40}$/.test(commit ?? '') && !extra) {
    check();
    // Lee todos los activos antes de escribir para detectar revisiones incompletas.
    const contents = Object.keys(lock.assets).map((path) => [
      path, execFileSync('git', ['-C', sourceDirectory, 'show', `${commit}:${path}`], { encoding: 'utf8' }),
    ]);
    for (const [path, text] of contents) {
      const hash = gitBlob(text);
      if (hash !== lock.assets[path]) writeFileSync(new URL(path, root), text);
      lock.assets[path] = hash;
    }
    lock.commit = commit;
    writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
    check();
    console.log(`Activos compartidos actualizados a ${commit}`);
  } else {
    throw new Error('Usa --check o --sync <ruta a GT> <commit>, o sus variantes por módulo para rrhh, inventario y carga');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
