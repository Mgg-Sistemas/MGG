import type { GuiaPasoAPaso } from './manualTipos';

export const GUIAS_PASO_A_PASO: GuiaPasoAPaso[] = [
  {
    id: 'guia-retencion-iva-islr-isae',
    titulo: 'Cómo registrar una retención por factura (IVA, ISLR e ISAE Caroní)',
    area: 'FISCAL_RETENCIONES',
    rolRequerido: 'Administración, Fiscal o Analista con permiso en Retenciones',
    rutaMenu: 'Operación › Retenciones › «Por hacer» o «+ Retener factura»',
    rutaDirecta: '/app/retenciones',
    resumen:
      'Emisión unificada de comprobantes legales (R14 de IVA, Decreto 1.808 ISLR e ISAE Caroní) con soporte PDF/imagen obligatorio y validación automática de tasas BCV.',
    pasos: [
      {
        numero: 1,
        titulo: 'Abrir la factura desde cola o creación directa',
        detalle:
          'En la pestaña «Por hacer», pulsa «Registrar Impuesto» sobre una OC/Compra/Buzón pendiente, o abre «Control de Retenciones › + Retener factura».',
        boton: '+ Retener factura',
      },
      {
        numero: 2,
        titulo: 'Verificar proveedor, moneda y tasa BCV',
        detalle:
          'Confirma RIF y sujeto pasivo. Si la factura está en USD o EUR, el sistema consulta automáticamente la tasa BCV de la fecha de la factura (o de hoy mientras indicas la fecha).',
      },
      {
        numero: 3,
        titulo: 'Cargar total bruto e IVA (Modo Monto o % Calcula)',
        detalle:
          'Escribe el Total bruto de la factura. Para el IVA puedes ingresar el monto exacto o cambiar a «% Calcula» y tocar 16 %, 8 % o 0 % Exenta; el sistema calcula la base gravable sin IVA.',
      },
      {
        numero: 4,
        titulo: 'Seleccionar tributos y emitir comprobantes',
        detalle:
          'Activa los botones de IVA (Especial), ISLR y/o ISAE (Municipal Caroní). Adjunta el soporte físico si no viene de OC/Buzón y pulsa Guardar/Emitir.',
        boton: 'Emitir retención',
      },
    ],
    resultado:
      'Se generan los comprobantes correlativos en Control de Retenciones y Realizadas, se habilita la descarga PDF (Original y Copia) y el envío inmediato por WhatsApp.',
    revertir:
      'Si hubo un error de datos o porcentaje, abre la retención en Control de Retenciones y pulsa «Anular» indicando la justificación; luego vuelve a registrarla con un nuevo correlativo.',
    palabrasClave: ['retencion', 'iva', 'islr', 'isae', 'caroni', 'comprobante', 'modo rapido', 'decreto 1808'],
  },
  {
    id: 'guia-reintegro-postpago',
    titulo: 'Cómo cobrar o vincular un reintegro pendiente de proveedor',
    area: 'FISCAL_RETENCIONES',
    rolRequerido: 'Administración o Tesorería',
    rutaMenu: 'Operación › Retenciones › pestaña «Reintegros» (o desde Conciliación)',
    rutaDirecta: '/app/retenciones',
    resumen:
      'Recuperación de fondos cuando una compra fue pagada al 100 % al proveedor antes de deducir la retención tributaria.',
    pasos: [
      {
        numero: 1,
        titulo: 'Identificar el reintegro pendiente',
        detalle:
          'Abre la pestaña «Reintegros» en Retenciones. Verás cada deuda con proveedor, OC, facturas, monto en Bs/USD y días en espera.',
      },
      {
        numero: 2,
        titulo: 'Enviar comprobante fiscal al proveedor',
        detalle:
          'Descarga el comprobante desde Control de Retenciones o Realizadas y remítelo al proveedor para que efectúe la transferencia de devolución.',
        boton: 'Descargar PDF',
      },
      {
        numero: 3,
        titulo: 'Registrar el cobro o vincular un ingreso ya cargado en Caja',
        detalle:
          'Al recibir el soporte bancario, pulsa «Cobrar reintegro» indicando caja, cuenta, referencia y adjunto (o «Vincular ingreso» si Tesorería ya registró el abono).',
        boton: 'Cobrar reintegro',
      },
    ],
    resultado:
      'El reintegro pasa a estado Reintegrado, desaparece de pendientes y el ingreso queda reflejado formalmente en Tesorería.',
    revertir:
      'Si se vinculó a una cuenta errónea en Tesorería, registra el ajuste o traspaso entre cajas en el módulo de Tesorería conservando la referencia.',
    palabrasClave: ['reintegro', 'postpago', 'devolucion', 'tesoreria', 'cobrar', 'vincular'],
  },
  {
    id: 'guia-reportes-seniat-auditoria',
    titulo: 'Cómo generar TXT IVA, XML ISLR, ARC y auditoría fiscal',
    area: 'FISCAL_RETENCIONES',
    rolRequerido: 'Administración / Fiscal / Auditoría',
    rutaMenu: 'Operación › Retenciones › pestañas «Reportes» y «Auditoría»',
    rutaDirecta: '/app/retenciones',
    resumen:
      'Exportación reglamentaria quincenal/mensual ante SENIAT y Alcaldía de Caroní junto con trazabilidad completa de eventos.',
    pasos: [
      {
        numero: 1,
        titulo: 'Seleccionar período y tipo de reporte',
        detalle:
          'En «Reportes», escoge año/mes y tipo: Declaración TXT IVA, XML ISLR, relación ISAE Caroní, facturas cargadas al Buzón Móvil o comprobantes ARC.',
      },
      {
        numero: 2,
        titulo: 'Ordenar y verificar totales',
        detalle:
          'Ordena por número de factura, proveedor o número de comprobante y confirma que no existan líneas pendientes sin justificar en «Por hacer».',
      },
      {
        numero: 3,
        titulo: 'Descargar archivo oficial o revisar trazabilidad',
        detalle:
          'Descarga el `.txt`, `.xml` o Excel/PDF. Para revisar quién creó, editó o anuló un comprobante, abre la pestaña «Auditoría».',
        boton: 'Descargar TXT / XML',
      },
    ],
    resultado:
      'Archivos validados y listos para cargar en el portal SENIAT y respaldo de auditoría interna en Excel.',
    revertir:
      'Los reportes son de solo lectura; si detectas una factura faltante o errónea antes de declarar, corrige en Libro Fiscal y vuelve a exportar.',
    palabrasClave: ['txt', 'xml', 'seniat', 'arc', 'reportes', 'auditoria', 'declaracion'],
  },
  {
    id: 'guia-compras-sp-multi-delivery',
    titulo: 'Ciclo completo de Compras: SP → Almacén → Multi-Proveedor → Delivery',
    area: 'COMPRAS_DELIVERY',
    rolRequerido: 'Solicitante, Almacén, Compras, Tesorería y Delivery',
    rutaMenu: 'Operación › Pedidos / Compras & Delivery',
    rutaDirecta: '/app/pedidos',
    resumen:
      'Flujo desde la necesidad de compra hasta la entrega física verificada en planta o almacén de mina.',
    pasos: [
      {
        numero: 1,
        titulo: 'Crear Solicitud de Pedido (SP)',
        detalle:
          'Registra materiales/repuestos requeridos con prioridad y centro de destino desde «+ Nueva solicitud».',
        boton: '+ Nueva solicitud',
      },
      {
        numero: 2,
        titulo: 'Revisión de Almacén (si aplica)',
        detalle:
          'Almacén verifica existencias disponibles en «Solicitudes de Pedido»; lo disponible se despacha internamente y el faltante avanza a Compras.',
      },
      {
        numero: 3,
        titulo: 'Cotizar y adjudicar (único o multi-proveedor)',
        detalle:
          'Compras carga ofertas de proveedores y elige ganador único o reparte renglones por ítem generando sub-OC individuales.',
      },
      {
        numero: 4,
        titulo: 'Pago en Tesorería y retiro por Delivery',
        detalle:
          'Pagada la OC, Delivery coordina retiro en proveedor, carga evidencia de entrega en destino y Almacén asienta la recepción final en Inventario.',
      },
    ],
    resultado:
      'Trazabilidad continua sin perder vínculo entre SP madre, órdenes de compra, pagos, delivery e ingreso al stock.',
    revertir:
      'Si un proveedor desiste o falta un dato antes de recepción final, usa las acciones de edición o re-selección de oferta dentro de la orden sin eliminar la SP original.',
    palabrasClave: ['compras', 'sp', 'oc', 'almacen', 'multiproveedor', 'delivery', 'cotizacion'],
  },
  {
    id: 'guia-recepciones-casiterita-whatsapp',
    titulo: 'Cómo gestionar Recepciones de Casiterita, Copias y Reporte del Día por WhatsApp',
    area: 'MINERAL_FUNDICION',
    rolRequerido: 'Laboratorio / Recepciones / Gerencia',
    rutaMenu: 'Operación › Recepciones',
    rutaDirecta: '/app/recepciones',
    resumen:
      'Control de recepción de mineral por centro, consolidado en Recepción General, cierre por lote con copias congeladas y emisión del reporte WhatsApp de actividad diaria.',
    pasos: [
      {
        numero: 1,
        titulo: 'Registrar o actualizar pesajes por centro',
        detalle:
          'Selecciona el centro (La Esperanza, El Burro Navil, El Burro Autana u otro activo) e ingresa los kilos brutos, humedad y neto seco.',
      },
      {
        numero: 2,
        titulo: 'Consolidar en Recepción General y guardar copia',
        detalle:
          'Abre «Recepción General» para verificar la sumatoria de MGG y externo. Pulsa «Guardar recepción» para congelar la copia histórica numerada aunque luego se cierre el lote.',
        boton: 'Guardar recepción',
      },
      {
        numero: 3,
        titulo: 'Cerrar recepción cuando culmina el lote',
        detalle:
          'Al cerrar la recepción (por ej. Recepción N° 74), el detalle queda preservado en el histórico de recepciones cerradas.',
      },
      {
        numero: 4,
        titulo: 'Enviar Reporte del Día por WhatsApp',
        detalle:
          'Pulsa «Resumen por WhatsApp» o «Reporte del día»: el sistema genera el detalle puntual por centro (quién creó, cerró o guardó copia y a qué hora) listo para compartir.',
        boton: 'Resumen por WhatsApp',
      },
    ],
    resultado:
      'Lote auditado por peso húmedo y neto seco, histórico congelado por copias y gerencia notificada por WhatsApp.',
    revertir:
      'Las copias guardadas no se sobrescriben; si hubo una corrección en centro abierto, registra los cambios y guarda una nueva copia actualizada.',
    palabrasClave: ['recepciones', 'casiterita', 'neto seco', 'recepcion general', 'copia', 'whatsapp', 'reporte del dia'],
  },
  {
    id: 'guia-inventario-traslados',
    titulo: 'Cómo buscar stock, registrar ingresos y ejecutar traslados entre sedes',
    area: 'ALMACEN_TRASLADOS',
    rolRequerido: 'Almacén Matanza / Encargados de Sede',
    rutaMenu: 'Operación › Inventario / Almacenes / Salidas y Traslados',
    rutaDirecta: '/app/salidas',
    resumen:
      'Búsqueda rápida de productos paginados (15 por página) y movimiento controlado de materiales desde Matanza hacia sedes mineras.',
    pasos: [
      {
        numero: 1,
        titulo: 'Consultar existencias por almacén',
        detalle:
          'Abre Inventario Matanza, Depósito o una sede en «Almacenes» (Los Pinos, El Burro, La Esperanza, Los Pijiguaos, Parguaza) y busca por SKU o nombre.',
      },
      {
        numero: 2,
        titulo: 'Crear Salida o Traslado',
        detalle:
          'En «Salidas / Traslados», indica sede origen/destino, persona que solicita o transporta y las cantidades exactas.',
        boton: 'Nueva salida / traslado',
      },
      {
        numero: 3,
        titulo: 'Confirmar recepción en destino',
        detalle:
          'El almacén receptor (también desde vista móvil) valida las cantidades recibidas y fotos si aplica.',
      },
    ],
    resultado:
      'Stock descontado en origen y sumado automáticamente en destino con historial auditable por responsable.',
    revertir:
      'Si un traslado salió con cantidad errónea antes de confirmarse, anúlalo o genera un traslado de retorno por la diferencia.',
    palabrasClave: ['inventario', 'traslado', 'salidas', 'matanza', 'los pinos', 'parguaza', 'stock'],
  },
  {
    id: 'guia-combustible-maquinaria',
    titulo: 'Control de Surtidor de Combustible, Flota y Órdenes de Servicio',
    area: 'COMBUSTIBLE_FLOTA',
    rolRequerido: 'Surtidor / Jefe de Taller / Maquinaria',
    rutaMenu: 'Operación › Combustible & Control de Maquinaria y Vehículos',
    rutaDirecta: '/app/maquinaria',
    resumen:
      'Despacho diario de combustible, registro de mermas en tanque y gestión integral de averías, lavados, repuestos y mantenimientos.',
    pasos: [
      {
        numero: 1,
        titulo: 'Validar estado operativo de la máquina',
        detalle:
          'Solo los equipos marcados como Operativos aparecen habilitados en el surtidor (PC o teléfono `/app/combustible/surtidor`).',
      },
      {
        numero: 2,
        titulo: 'Registrar despacho de gasoil/gasolina o merma',
        detalle:
          'Selecciona equipo, chofer, litros y horómetro/km. En cierres o verificación de tanque, registra la merma real (acepta desde 0 % en adelante).',
      },
      {
        numero: 3,
        titulo: 'Gestionar mantenimiento en Flota',
        detalle:
          'Abre «Control de Maquinaria» para registrar averías, abrir Órdenes de Servicio, controlar lavados o vincular repuestos comprados desde su expediente.',
      },
    ],
    resultado:
      'Rendimiento por hora/kilómetro calculado al día y hoja de vida completa de cada equipo minero y vehículo.',
    revertir:
      'Los despachos y movimientos móviles admiten edición autorizada desde vista móvil/PC en Combustible y Maquinaria con traza en bitácora.',
    palabrasClave: ['combustible', 'gasoil', 'surtidor', 'merma', 'maquinaria', 'orden de servicio', 'averias'],
  },
  {
    id: 'guia-tesoreria-conciliacion-tasas',
    titulo: 'Pagos en Tesorería, validación de tasas SUDEBAN y Conciliación Bancaria',
    area: 'TESORERIA_CONTABILIDAD',
    rolRequerido: 'Tesorería / Administración / Contabilidad',
    rutaMenu: 'Operación › Tesorería & Conciliación',
    rutaDirecta: '/app/tesoreria',
    resumen:
      'Ejecución de pagos y cobros bimoneda en cuentas jurídicas/personales o Binance respetando calendario oficial BCV/SUDEBAN y cruce en Conciliación.',
    pasos: [
      {
        numero: 1,
        titulo: 'Verificar tasa vigente en cabecera o pestaña de tasas',
        detalle:
          'En días feriados SUDEBAN y fines de semana, el sistema aplica la tasa oficial correspondiente sin intervención manual.',
      },
      {
        numero: 2,
        titulo: 'Registrar movimiento con cuenta real y referencia',
        detalle:
          'Selecciona la billetera o banco correcto (Bs, USD o Binance), ingresa la referencia bancaria y verifica saldo vivo antes de confirmar.',
      },
      {
        numero: 3,
        titulo: 'Conciliar compras, facturas y reintegros',
        detalle:
          'Abre «Conciliación» para cruzar automáticamente OC, compras/servicios directos, pagos de Tesorería, retenciones emitidas y extractos del banco.',
      },
    ],
    resultado:
      'Saldos bancarios reales cuadrados al centavo y visibilidad total sobre órdenes pagadas vs retenidas o por reintegrar.',
    revertir:
      'Un movimiento errado en caja puede anularse/reversarse desde Tesorería conservando el rastro en auditoría de movimientos.',
    palabrasClave: ['tesoreria', 'bancos', 'binance', 'tasa', 'bcv', 'sudeban', 'conciliacion', 'referencia'],
  },
];
