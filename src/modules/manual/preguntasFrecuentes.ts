import type { PreguntaFrecuente } from './manualTipos';

export const PREGUNTAS_FRECUENTES: PreguntaFrecuente[] = [
  {
    id: 'qa-retencion-isae-deshabilitado',
    pregunta: '¿Por qué aparece deshabilitado ISAE (Municipal) o IVA en el formulario de Retenciones aunque seamos Contribuyente Especial?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'El formulario consulta la configuración activa por impuesto en Parámetros › Régimen y los indicadores fiscales de la empresa (retiene IVA, ISLR, ISAE Municipal Caroní, Timbre Estadal). Si faltaba el indicador municipal en base de datos o en la ficha, el botón aparecía bloqueado.',
    causaRaiz:
      'MGG opera como Contribuyente Especial en Municipio Caroní con IVA, ISLR e ISAE activos (y solo Timbre Estadal inactivo). Cuando la tabla retencion_empresas_receptoras o Parámetros › Régimen no tiene sincronizada la marca de ISAE o la página de parámetros tenía datos viejos en memoria, el formulario impedía seleccionar ISAE.',
    accionSolucion:
      '1. Entra a Retenciones › botón «Parámetros» › pestaña «Régimen» y verifica que IVA, ISLR e ISAE (Municipal Caroní) estén marcados activos y Timbre Estadal desmarcado.\n2. Si editaste el régimen, pulsa guardar para sincronizar en vivo Parámetros, la ficha fiscal y las reglas de agente.\n3. Abre nuevamente «+ Retener factura»; el botón «+ Retener ISAE (Municipal)» estará habilitado en línea con la configuración actual.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ir a Retenciones y Parámetros',
    palabrasClave: ['isae', 'municipal', 'caroni', 'deshabilitado', 'contribuyente especial', 'regimen', 'parametros'],
  },
  {
    id: 'qa-retencion-post-pago',
    pregunta: '¿Qué hago si una OC ya se pagó al 100 % al proveedor y luego necesitamos emitir su retención?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'Emite la retención normalmente eligiendo la modalidad de Reintegro pendiente. El sistema registra la retención fiscal, genera el comprobante PDF y crea automáticamente la cuenta por cobrar en «Reintegros» hasta que el proveedor devuelva el dinero a Tesorería.',
    causaRaiz:
      'Ocurre cuando Tesorería canceló el 100 % de la factura antes de aplicar el descuento tributario. Como la empresa igualmente debe declarar y enterar esa retención al fisco (SENIAT / Caroní), el proveedor queda obligado a reintegrar el monto retenido.',
    accionSolucion:
      '1. En Retenciones › «Por hacer» o «Control de Retenciones › + Retener factura», selecciona la factura y registra la retención.\n2. Si la orden ya está pagada al 100 %, marca «Pago completo al 100 % (espera reintegro)».\n3. Entrega el comprobante PDF R14 / ISLR / ISAE al proveedor para solicitar la devolución.\n4. Cuando el proveedor transfiera, entra a Retenciones › pestaña «Reintegros» y pulsa «Cobrar reintegro» o «Vincular ingreso existente» conectado con Tesorería.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Abrir Retenciones › Reintegros',
    palabrasClave: ['reintegro', 'postpago', 'pagada', 'devolucion', 'tesoreria', 'cobrar'],
  },
  {
    id: 'qa-modo-rapido-iva-porcentaje-decreto1808',
    pregunta: '¿Cómo funciona «Monto» vs «% Calcula» en el IVA de la factura y por qué bloquea si pongo el total en la base de ISLR/ISAE?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'En Modo Rápido puedes escribir el monto exacto del IVA impreso en la factura o cambiar a «% Calcula» (16 %, 8 %, 0 % Exenta) para que el sistema desglose IVA y Base neta automáticamente. Además, por el Decreto 1.808, la base de ISLR e ISAE nunca puede incluir el IVA.',
    causaRaiz:
      'Es común que un operador escriba «16» pensando en el porcentaje dentro del campo del monto en bolívares, o copie el total bruto con IVA dentro de la base de ISLR/ISAE. Ambos errores distorsionan los comprobantes ante el SENIAT y la Alcaldía.',
    accionSolucion:
      '1. Si tienes el monto exacto del IVA en Bs/USD de la factura física, déjalo en «Monto» y escríbelo.\n2. Si prefieres que el sistema lo calcule desde el total, pulsa el selector «% Calcula» y elige 16 %, 8 % o 0 % Exenta.\n3. Para ISLR e ISAE usa el botón «💡 Usar base sin IVA» si la base no se ajustó sola.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ir a Registrar Retención',
    palabrasClave: ['iva', 'porcentaje', 'calcula', '16%', '8%', 'decreto 1808', 'base gravable', 'islr', 'isae'],
  },
  {
    id: 'qa-anular-comprobante-r14',
    pregunta: '¿Puedo reutilizar el número correlativo de un comprobante de retención que fue anulado?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'No. Cada comprobante (IVA R14, ISLR o ISAE) tiene numeración consecutiva única. Si anulas un comprobante por error material, ese número queda anulado en historial para auditoría y la nueva retención tomará el correlativo siguiente.',
    causaRaiz:
      'La Providencia SNAT/2025/000054 y la G.O. 43.484 prohíben reusar o saltar correlativos manualmente; duplicar números provoca rechazo directo al cargar el TXT en el portal SENIAT.',
    accionSolucion:
      '1. Localiza el comprobante en Retenciones › «Control de Retenciones» o «Realizadas».\n2. Pulsa «Anular» indicando el motivo obligatorio.\n3. Vuelve a emitir la retención corregida; el sistema asignará automáticamente el próximo correlativo disponible.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Abrir Control de Retenciones',
    palabrasClave: ['anular', 'correlativo', 'r14', 'reutilizar', 'seniat', 'libro fiscal'],
  },
  {
    id: 'qa-buzon-movil-y-parciales',
    pregunta: '¿Cómo se atienden facturas del Buzón Móvil y por qué algunas siguen en «Por hacer» tras retener IVA?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'Las facturas subidas desde teléfono aparecen en Buzón Móvil y en la cola «Por hacer». Si la empresa practica varios tributos (p. ej. IVA, ISLR e ISAE) y solo retuviste IVA, los otros impuestos quedan pendientes en cola hasta retenerlos o marcarlos como «No aplica».',
    causaRaiz:
      'Cada impuesto se controla por separado por factura. Esto permite retener IVA en quincena y luego completar ISLR o ISAE, o justificar formalmente por qué uno de ellos no aplica según la naturaleza del proveedor.',
    accionSolucion:
      '1. Desde Retenciones › «Por hacer» o «Buzón Móvil» puedes usar el botón «Registrar Impuesto» y elegir «Buzón Móvil» sin volver a subir la foto.\n2. Si algún impuesto restante no procede (ej. proveedor exento de ISAE o servicio no sujeto), pulsa «No aplica» indicando la causal.\n3. Usa «Editar» en Buzón Móvil si debes corregir RIF, número de factura o fecha de carga/factura.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Ir a Por hacer y Buzón',
    palabrasClave: ['buzon movil', 'por hacer', 'no aplica', 'parcial', 'impuesto pendiente', 'adjunto'],
  },
  {
    id: 'qa-reporte-txt-xml-seniat',
    pregunta: '¿Dónde descargo el TXT quincenal de IVA, el XML de ISLR, el comprobante anual ARC y la trazabilidad de auditoría?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'Todo está centralizado en Retenciones › pestaña «Reportes» (y el visor completo de eventos en «Auditoría»): TXT SENIAT de IVA, XML mensual de ISLR, relación ISAE municipal, resumen de buzón y libro Excel/PDF.',
    causaRaiz:
      'Los archivos tributarios requieren períodos exactos (quincena 1 o 2 en IVA, mes completo AAAAMM en ISLR/ISAE) y consolidan solo comprobantes activos no anulados.',
    accionSolucion:
      '1. Entra a Retenciones › «Reportes».\n2. Elige el año, mes, quincena o rango según el tributo.\n3. Ordena por factura, proveedor o comprobante y descarga el TXT (IVA), XML (ISLR), ARC o Excel de Auditoría.',
    rutaRecomendada: '/app/retenciones',
    textoRuta: 'Abrir Reportes de Retenciones',
    palabrasClave: ['txt', 'xml', 'seniat', 'arc', 'excel', 'reportes', 'auditoria', 'quincena'],
  },
  {
    id: 'qa-conciliacion-entradas',
    pregunta: '¿Cómo funciona el módulo de Conciliación y cuándo una OC aparece en «Esperando reintegro»?',
    area: 'FISCAL_RETENCIONES',
    respuestaCorta:
      'Conciliación cruza en tiempo real las Órdenes de Compra / Compras Directas con sus Pagos en Tesorería, Facturas recibidas y Retenciones emitidas. Solo pasan a «Esperando reintegro» las órdenes efectivamente pagadas al 100 % cuya retención está pendiente de devolución.',
    causaRaiz:
      'Antes bastaba tener marcada una modalidad post-pago sin haber pagado la orden todavía; ahora Conciliación exige orden pagada/ejecutada para evitar falsos reintegros antes de desembolsar caja.',
    accionSolucion:
      '1. Abre «Conciliación» en el menú principal.\n2. Filtra por estatus, tipo (OC/CS/directas), vía de pago o estado de retención, o cruza el archivo de movimientos bancarios.\n3. En la subvista de reintegros verás las órdenes elegibles para cobrar o vincular ingreso en Tesorería.',
    rutaRecomendada: '/app/conciliacion',
    textoRuta: 'Ir a Conciliación',
    palabrasClave: ['conciliacion', 'reintegro', 'cruce', 'orden pagada', 'tesoreria', 'drive', 'banco'],
  },
  {
    id: 'qa-compras-sp-multiproveedor',
    pregunta: '¿Cuál es el flujo desde una Solicitud de Pedido (SP) hasta la Orden de Compra y cómo se divide entre varios proveedores?',
    area: 'COMPRAS_DELIVERY',
    respuestaCorta:
      'Una Solicitud de Pedido (SP) pasa primero por revisión de Almacén (si está habilitado en configuración), luego Compras solicita cotizaciones y puede adjudicar toda la SP a un proveedor o repartir renglones entre múltiples proveedores creando sub-OC independientes.',
    causaRaiz:
      'En minería no siempre un solo proveedor tiene todos los repuestos o insumos al mejor precio; repartir por renglón permite adjudicar cada ítem en su unidad real y mantener la trazabilidad bajo la misma SP madre.',
    accionSolucion:
      '1. Crea la solicitud en Pedidos / Compras › «+ Nueva solicitud».\n2. Si Almacén tiene stock, la atiende por despacho interno; los faltantes pasan a cotización.\n3. Al adjudicar ofertas, selecciona un único proveedor o marca reparto multi-proveedor verificando unidad cotizada y precio.\n4. Aprobada la OC, Tesorería registra el pago y la compra pasa a recepción o Delivery.',
    rutaRecomendada: '/app/pedidos',
    textoRuta: 'Abrir Pedidos / Compras',
    palabrasClave: ['sp', 'solicitud de pedido', 'oc', 'orden de compra', 'multiproveedor', 'cotizacion', 'ofertas'],
  },
  {
    id: 'qa-delivery-circuito',
    pregunta: '¿Cómo funciona Delivery desde que se paga una OC hasta que entra a Almacén?',
    area: 'COMPRAS_DELIVERY',
    respuestaCorta:
      'Cuando una OC está pagada y requiere traslado, aparece en Delivery. El motorizado o encargado registra el retiro en proveedor, sube evidencia opcional/disponible de entrega en planta y el responsable en almacén confirma la recepción final.',
    causaRaiz:
      'Separa la compra administrativa de la custodia logística en calle para saber siempre quién tiene el repuesto o insumo antes de ingresar al inventario.',
    accionSolucion:
      '1. El chofer o motorizado usa su vista móvil «Delivery» (`/app/delivery/telefono` o carga pesada) para tomar el retiro.\n2. Registra la salida con ubicación/observación y entrega en mina o almacén Matanza.\n3. La foto durante la entrega confirma el cierre y deja la OC lista para recepción definitiva en inventario.',
    rutaRecomendada: '/app/delivery',
    textoRuta: 'Ir a Delivery',
    palabrasClave: ['delivery', 'motorizado', 'carga pesada', 'retiro', 'entrega', 'foto', 'movil'],
  },
  {
    id: 'qa-recepciones-casiterita-copias',
    pregunta: '¿Cómo se manejan múltiples centros en Recepciones de Casiterita y para qué sirve «Guardar copia» en Recepción General?',
    area: 'MINERAL_FUNDICION',
    respuestaCorta:
      'Cada centro (La Esperanza, El Burro Navil, El Burro Autana, etc.) registra sus recepciones y pesajes húmedos/secos independientes. Cuando se cierra una recepción en un centro o se pulsa «Guardar recepción», Recepción General congela una copia histórica inalterable.',
    causaRaiz:
      'Los sistemas externos de origen o nuevas recepciones pueden cerrarse o reiniciarse por lote (N° 74, 75, 76...). Congelar la copia en Recepción General garantiza que el peso neto seco recibido y su detalle queden resguardados para auditoría y comparación.',
    accionSolucion:
      '1. Entra a Recepciones y selecciona el centro activo para registrar o cerrar pesajes.\n2. Abre «Recepción General» para visualizar el consolidado por centro (MGG + externo) con total kg recibido, neto húmedo y neto seco.\n3. Usa «Guardar copia» para congelar el corte de un lote y «Resumen por WhatsApp» o «Reporte del día» para emitir el parte diario puntual.',
    rutaRecomendada: '/app/recepciones',
    textoRuta: 'Abrir Recepciones',
    palabrasClave: ['recepciones', 'casiterita', 'recepcion general', 'copia', 'autana', 'navil', 'esperanza', 'neto seco'],
  },
  {
    id: 'qa-reporte-diario-whatsapp-recepciones',
    pregunta: '¿Qué información muestra el Reporte del Día por WhatsApp en Recepciones, Acopio y Retenciones?',
    area: 'MINERAL_FUNDICION',
    respuestaCorta:
      'Genera automáticamente un mensaje formateado para WhatsApp con el resumen de actividad real de la jornada: qué usuarios crearon centros/registros, qué recepciones se cerraron con su neto seco, cuántas copias se guardaron, o qué retenciones se practicaron (o si no hubo actividad).',
    causaRaiz:
      'La gerencia requiere partes diarios puntuales y confiables directamente en WhatsApp sin tener que entrar pantalla por pantalla ni redactar mensajes manualmente.',
    accionSolucion:
      '1. En Recepciones (o en Cajas Centro de Costo / Maquinaria / Retenciones), pulsa el botón «Reporte del día» o «Resumen por WhatsApp».\n2. El sistema consulta la bitácora de actividad exacta de la fecha.\n3. Copia o abre WhatsApp Web / app con un clic para enviar el reporte oficial de Mineral Group Guayana, C.A.',
    rutaRecomendada: '/app/recepciones',
    textoRuta: 'Ir a Recepciones › Reporte del día',
    palabrasClave: ['reporte del dia', 'whatsapp', 'actividad diaria', 'creo', 'cerro', 'guardo copia', 'resumen'],
  },
  {
    id: 'qa-fundicion-refinacion-acopio',
    pregunta: '¿Cómo se relacionan Recepciones, Fundición, Refinación y Cajas Centro de Costo (Acopio)?',
    area: 'MINERAL_FUNDICION',
    respuestaCorta:
      'El mineral recibido en Recepciones pasa a Fundición (lingotes/coladas) y Refinación de Material, mientras que Cajas Centro de Costo (La Esperanza, Global Mineral TIN, Peramanal, Los Pijiguaos) controla el flujo financiero y gastos operativos de cada frente minero.',
    causaRaiz:
      'Permite separar la trazabilidad física del mineral (kg brutos, humedad, ley, lingotes fundidos) del control administrativo de cajas chicas y costos por frente en el Reporte Preliminar.',
    accionSolucion:
      '1. Registra pesajes y análisis de laboratorio en «Recepciones».\n2. Carga las hornadas y consumos en «Fundición» y procesos posteriores en «Refinación de Material».\n3. Lleva los ingresos/gastos de cada sede minera en «Cajas Centro de Costo» y consolídalos en «Reporte Preliminar».',
    rutaRecomendada: '/app/produccion',
    textoRuta: 'Ir a Fundición / Producción',
    palabrasClave: ['fundicion', 'refinacion', 'acopio', 'caja', 'costo', 'preliminar', 'esperanza', 'gmt', 'peramanal'],
  },
  {
    id: 'qa-inventario-sedes-busqueda',
    pregunta: '¿Cómo funciona la búsqueda y separación entre Inventario Matanza, Depósito y los Almacenes de cada sede?',
    area: 'ALMACEN_TRASLADOS',
    respuestaCorta:
      'Cada sede (Los Pinos, El Burro, La Esperanza, Los Pijiguaos, Parguaza) y el Inventario central en Matanza mantienen su propio stock. En Inventario puedes buscar productos incluso si no tienen fila de existencia en esa sede (por código SKU, nombre o descripción) paginados de 15 en 15 en PC y móvil.',
    causaRaiz:
      'El movimiento continuo entre planta Matanza y las minas requiere ver existencias reales por ubicación sin mezclar almacenes ni ocultar ítems nuevos con saldo en cero.',
    accionSolucion:
      '1. Entra a Inventario Matanza o a la sede específica en el submenú «Almacenes».\n2. Usa la barra de búsqueda superior (en PC o vista móvil) para filtrar en tiempo real con paginación de 15 registros.\n3. Usa «Salidas / Traslados» cuando transfieras material hacia una mina o lo entregues a un equipo/trabajador.',
    rutaRecomendada: '/app/inventario',
    textoRuta: 'Ir a Inventario Matanza',
    palabrasClave: ['inventario', 'matanza', 'deposito', 'los pinos', 'el burro', 'parguaza', 'traslados', 'paginacion'],
  },
  {
    id: 'qa-combustible-maquinaria-surtidor',
    pregunta: '¿Por qué no puedo surtir gasoil a un equipo en Combustible o qué control existe sobre mermas y órdenes de servicio?',
    area: 'COMBUSTIBLE_FLOTA',
    respuestaCorta:
      'El surtidor solo permite despachar combustible a equipos activos/operativos en flota (no inactivos ni en reparación cerrada), registrando horómetro/kilometraje. Además, las mermas de almacenamiento tienen validación decimal flexible (incluso 0 %) y las fallas se gestionan en Órdenes de Servicio y Averías.',
    causaRaiz:
      'Evitar consumos fantasma sobre máquinas fuera de servicio y mantener integrado el expediente de cada equipo: lavados, averías, repuestos instalados, mantenimiento preventivo y consumo de gasoil.',
    accionSolucion:
      '1. Si una máquina volvió a operar, actualiza su estado en «Control de Maquinaria y Vehículos».\n2. En el surtidor (PC o teléfono), selecciona equipo, chofer y cantidad despachada.\n3. Abre el expediente del equipo para ver todo su historial de repuestos comprados, órdenes de servicio y lavados.',
    rutaRecomendada: '/app/maquinaria',
    textoRuta: 'Abrir Control de Maquinaria',
    palabrasClave: ['combustible', 'surtidor', 'gasoil', 'merma', 'maquinaria', 'averias', 'lavados', 'repuestos'],
  },
  {
    id: 'qa-tesoreria-tasas-sudeban-feriados',
    pregunta: '¿Cómo determina el sistema la tasa BCV cuando es fin de semana o feriado bancario SUDEBAN?',
    area: 'TESORERIA_CONTABILIDAD',
    respuestaCorta:
      'En fines de semana y feriados bancarios SUDEBAN, el sistema aplica automáticamente el calendario oficial venezolano: toma la tasa vigente o del siguiente día hábil bancario sin que debas calcularla ni buscarla afuera (aunque en retenciones puedes sobrescribirla manualmente si hace falta).',
    causaRaiz:
      'El BCV no realiza mesas cambiarias en días feriados ni fines de semana; para facturación y retenciones se usa la tasa oficial aplicable a la fecha del documento.',
    accionSolucion:
      '1. Revisa la cinta superior del sistema donde siempre figura la tasa BCV y Binance del día.\n2. En Tesorería puedes consultar el histórico de tasas y validar feriados.\n3. Al registrar una factura en Retenciones, la fecha de factura consulta sola su tasa BCV (o la de hoy al abrir mientras indicas la fecha).',
    rutaRecomendada: '/app/tesoreria',
    textoRuta: 'Ir a Tesorería',
    palabrasClave: ['tasa', 'bcv', 'feriado', 'sudeban', 'fin de semana', 'binance', 'dolar', 'bolivares'],
  },
  {
    id: 'qa-ventas-permutas-contabilidad',
    pregunta: '¿Cómo se registran Ventas, Permutas y asientos hacia Contabilidad?',
    area: 'TESORERIA_CONTABILIDAD',
    respuestaCorta:
      'En Ventas puedes facturar operaciones estándar y registrar Permutas de mineral o bienes; Tesorería asienta los cobros en cuentas jurídicas/personales o Binance con su referencia bancaria, y Contabilidad consolida períodos, cierres y reportes dinámicos bimoneda multi-empresa.',
    causaRaiz:
      'Mantener trazabilidad contable unificada (PCGA / bimoneda) entre lo facturado, lo cobrado en bancos y las retenciones practicadas o recibidas.',
    accionSolucion:
      '1. Registra la operación en «Ventas» (venta normal o permuta).\n2. Concilia los ingresos y transferencias reales en «Tesorería» indicando cuenta y referencia.\n3. Verifica los comprobantes y períodos fiscales en «Contabilidad».',
    rutaRecomendada: '/app/contabilidad',
    textoRuta: 'Abrir Contabilidad',
    palabrasClave: ['ventas', 'permuta', 'contabilidad', 'bimoneda', 'asientos', 'cierre', 'periodo'],
  },
  {
    id: 'qa-rrhh-carnet-cocina-asignaciones',
    pregunta: '¿Cómo se emite el Carnet QR público del personal y cómo funcionan Cocina y Asignaciones?',
    area: 'RRHH_NOMINA',
    respuestaCorta:
      'Cada trabajador en RRHH cuenta con ficha laboral completa, nómina, préstamos/anticipos y un código QR público verificable sin iniciar sesión (`/carnet/:id`). Cocina controla comidas diarias (también en vista móvil) y Asignaciones rastrea EPP, herramientas y dotación entregada.',
    causaRaiz:
      'Seguridad patrimonial en garitas y minas necesita validar en segundos si un colaborador está activo mediante QR, al igual que controlar la dotación entregada para exigir retorno al egreso.',
    accionSolucion:
      '1. En RRHH / Nómina abre la ficha del trabajador para descargar o imprimir su Carnet QR.\n2. Registra dotaciones (botas, cascos, radios) en «Asignaciones» para llevar historial de custodia.\n3. Registra raciones diarias y menús desde «Control de Alimentación (Cocina)».',
    rutaRecomendada: '/app/rrhh',
    textoRuta: 'Ir a RRHH / Nómina',
    palabrasClave: ['rrhh', 'carnet', 'qr', 'nomina', 'cocina', 'alimentacion', 'asignaciones', 'epp'],
  },
  {
    id: 'qa-telefono-ayudas-auditoria-respaldo',
    pregunta: '¿Para qué sirve la vista Teléfono, el botón (?) de ayudas, la Auditoría de Usuarios y el Respaldo de Data?',
    area: 'SISTEMA_CONFIG',
    respuestaCorta:
      'Los roles operativos pueden acceder a vistas optimizadas para teléfono (`/app/telefono`), cualquier usuario puede ocultar o mostrar los textos explicativos con el botón `(?)` arriba a la derecha, los administradores revisan cada acción en Auditoría de Usuarios y pueden generar/enviar por correo el respaldo `.sql` completo en «Respaldo de Data».',
    causaRaiz:
      'MGG combina usuarios de escritorio en administración/gerencia con operadores en campo desde celular; todo cambio crítico queda auditado y protegido ante contingencias mediante respaldos periódicos automáticos cada 30 días o manuales en `.zip`.',
    accionSolucion:
      '1. En Usuarios asigna roles y pantallas móviles permitidas («Delivery», «Surtidor», «Inventario», «Retenciones», «Tesorería», etc.).\n2. Pulsa «(?)» en la barra superior si deseas ver u ocultar ayudas inline en pantalla.\n3. En «Auditoría de Usuarios» filtra por usuario, acción o módulo; en «Respaldo de Data» descarga el `.sql` o envíalo comprimido por correo.',
    rutaRecomendada: '/app/usuarios',
    textoRuta: 'Ir a Usuarios y Permisos',
    palabrasClave: ['telefono', 'movil', 'ayudas', 'auditoria', 'respaldo', 'sql', 'zip', 'hora', 'usuarios'],
  },
];
