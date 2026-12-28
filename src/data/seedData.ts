import type {
  AppDataSnapshot,
  Cliente,
  Compra,
  EmpresaConfig,
  Factura,
  FacturaItem,
  Pago,
  Producto,
  Proveedor,
} from '../types/models';
import {
  addDaysISO,
  calculateIGVBreakdown,
  computePenConversion,
  getTodayISO,
  syncComprasEstados,
  syncFacturasEstados,
} from '../utils/finance';

/**
 * Generates deterministic realistic Peruvian test data anchored relative to `todayISO`
 * covering PEN + USD with recorded exchange rates (TC), products catalog, and invoice items.
 */
export function buildSeedData(todayISO: string = getTodayISO()): AppDataSnapshot {
  const clientes: Cliente[] = [
    {
      id: 'cli_seed_01',
      ruc: '20548796321',
      razon_social: 'Constructora e Ingeniería Pacífico S.A.C.',
      contacto: 'Carlos Mendoza Ríos',
      telefono: '+51 987 412 500',
      correo: 'tesoreria@constructorapacifico.pe',
      dias_credito_defecto: 30,
      notas: 'Solicita adjuntar orden de compra y constancia de detracción.',
    },
    {
      id: 'cli_seed_02',
      ruc: '20603148952',
      razon_social: 'Distribuidora Comercial Andina E.I.R.L.',
      contacto: 'Lucía Paredes Vargas',
      telefono: '+51 994 203 811',
      correo: 'pagos@comercialandina.pe',
      dias_credito_defecto: 15,
      notas: 'Paga habitualmente los viernes vía transferencia BCP.',
    },
    {
      id: 'cli_seed_03',
      ruc: '20100152356',
      razon_social: 'Agroexportadora Valle del Norte S.A.',
      contacto: 'Javier Quispe Saldaña',
      telefono: '+51 945 618 220',
      correo: 'cuentasporpagar@vallenged.pe',
      dias_credito_defecto: 45,
      notas: 'Facturación habitual en dólares (USD) por servicios logísticos.',
    },
    {
      id: 'cli_seed_04',
      ruc: '20512987410',
      razon_social: 'Clínica Integral San Borja S.A.C.',
      contacto: 'Patricia Alarcón Torres',
      telefono: '+51 981 334 902',
      correo: 'administracion@clinicasanborja.pe',
      dias_credito_defecto: 30,
      notas: 'Recepción de facturas electrónicas hasta el día 25 de cada mes.',
    },
    {
      id: 'cli_seed_05',
      ruc: '20608745123',
      razon_social: 'Servicios Mineros del Sur S.R.L.',
      contacto: 'Fernando Huamán León',
      telefono: '+51 952 770 145',
      correo: 'finanzas@minerosdelsur.pe',
      dias_credito_defecto: 60,
      notas: 'Requiere conformidad de servicio firmada para programar pago.',
    },
  ];

  const productos: Producto[] = [
    {
      id: 'prod_seed_01',
      codigo: 'TAB-EL-01',
      unidad_medida: 'NIU/UND',
      descripcion: 'Tablero eléctrico trifásico industrial 220V',
      precio_unitario: 2500.0,
      moneda: 'PEN',
    },
    {
      id: 'prod_seed_02',
      codigo: 'SERV-MANT',
      unidad_medida: 'ZZ/SERV',
      descripcion: 'Servicio de mantenimiento preventivo de equipos',
      precio_unitario: 3500.0,
      moneda: 'PEN',
    },
    {
      id: 'prod_seed_03',
      codigo: 'REP-IND-04',
      unidad_medida: 'CAJA',
      descripcion: 'Kit de repuestos industriales y consumibles',
      precio_unitario: 1250.0,
      moneda: 'PEN',
    },
    {
      id: 'prod_seed_04',
      codigo: 'SERV-CONS',
      unidad_medida: 'ZZ/SERV',
      descripcion: 'Consultoría especializada en seguridad operativa',
      precio_unitario: 10000.0,
      moneda: 'PEN',
    },
    {
      id: 'prod_seed_05',
      codigo: 'LOG-FLETE',
      unidad_medida: 'ZZ/SERV',
      descripcion: 'Flete refrigerado contenedor exportación',
      precio_unitario: 1500.0,
      moneda: 'USD',
    },
    {
      id: 'prod_seed_06',
      codigo: 'ADU-EXP-01',
      unidad_medida: 'ZZ/SERV',
      descripcion: 'Gestión aduanera y desaduanaje marítimo',
      precio_unitario: 900.0,
      moneda: 'USD',
    },
  ];

  const makeFactura = (
    id: string,
    serie_numero: string,
    cliente: Cliente,
    emisionOffsetDays: number,
    dias_credito: number,
    moneda: 'PEN' | 'USD',
    total: number,
    tipoCambio: number,
    observaciones: string
  ): Factura => {
    const fecha_emision = addDaysISO(todayISO, emisionOffsetDays);
    const fecha_vencimiento = addDaysISO(fecha_emision, dias_credito);
    const breakdown = calculateIGVBreakdown(total);
    const pen = computePenConversion(
      breakdown.subtotal,
      breakdown.igv,
      breakdown.importe_total,
      moneda,
      tipoCambio
    );
    return {
      id,
      serie_numero,
      fecha_emision,
      ruc_cliente: cliente.ruc,
      razon_social: cliente.razon_social,
      dias_credito,
      fecha_vencimiento,
      moneda,
      importe_total: breakdown.importe_total,
      subtotal: breakdown.subtotal,
      igv: breakdown.igv,
      tipo_cambio: pen.tipo_cambio,
      total_pen: pen.total_pen,
      igv_pen: pen.igv_pen,
      observaciones,
      estado: 'Pendiente',
    };
  };

  const rawFacturas: Factura[] = [
    makeFactura(
      'fac_seed_01',
      'F001-000412',
      clientes[0],
      -42,
      30,
      'PEN',
      14750.0,
      1.0,
      'Suministro de tableros eléctricos obra Miraflores'
    ),
    makeFactura(
      'fac_seed_02',
      'F001-000418',
      clientes[3],
      -36,
      30,
      'PEN',
      8260.0,
      1.0,
      'Mantenimiento preventivo equipos biomédicos'
    ),
    makeFactura(
      'fac_seed_03',
      'F001-000421',
      clientes[1],
      -20,
      15,
      'PEN',
      5900.0,
      1.0,
      'Lote de repuestos industriales entrega inmediata'
    ),
    makeFactura(
      'fac_seed_04',
      'F001-000425',
      clientes[1],
      -13,
      15,
      'PEN',
      4130.0,
      1.0,
      'Despacho mensual almacén Ate'
    ),
    makeFactura(
      'fac_seed_05',
      'F001-000429',
      clientes[0],
      -10,
      30,
      'PEN',
      11800.0,
      1.0,
      'Servicio de instalación de red estructurada'
    ),
    makeFactura(
      'fac_seed_06',
      'F001-000433',
      clientes[4],
      -4,
      60,
      'PEN',
      23600.0,
      1.0,
      'Consultoría de seguridad operativa unidad Arequipa'
    ),
    makeFactura(
      'fac_seed_07',
      'F002-000084',
      clientes[2],
      -50,
      45,
      'USD',
      3540.0,
      3.755,
      'Flete refrigerado contenedor Paita - Callao'
    ),
    makeFactura(
      'fac_seed_08',
      'F002-000087',
      clientes[2],
      -18,
      15,
      'USD',
      2124.0,
      3.745,
      'Servicio aduanero exportación campaña diciembre'
    ),
  ];

  const facturaItems: FacturaItem[] = [
    {
      id: 'fitem_seed_01',
      id_factura: 'fac_seed_01',
      serie_numero: 'F001-000412',
      orden: 1,
      cantidad: 5,
      unidad_medida: 'NIU/UND',
      codigo_producto: 'TAB-EL-01',
      descripcion: 'Tablero eléctrico trifásico industrial 220V',
      precio_unitario: 2500.0,
      importe: 12500.0,
    },
    {
      id: 'fitem_seed_02',
      id_factura: 'fac_seed_02',
      serie_numero: 'F001-000418',
      orden: 1,
      cantidad: 2,
      unidad_medida: 'ZZ/SERV',
      codigo_producto: 'SERV-MANT',
      descripcion: 'Servicio de mantenimiento preventivo de equipos biomédicos',
      precio_unitario: 3500.0,
      importe: 7000.0,
    },
    {
      id: 'fitem_seed_03',
      id_factura: 'fac_seed_03',
      serie_numero: 'F001-000421',
      orden: 1,
      cantidad: 4,
      unidad_medida: 'CAJA',
      codigo_producto: 'REP-IND-04',
      descripcion: 'Kit de repuestos industriales y consumibles',
      precio_unitario: 1250.0,
      importe: 5000.0,
    },
    {
      id: 'fitem_seed_04',
      id_factura: 'fac_seed_04',
      serie_numero: 'F001-000425',
      orden: 1,
      cantidad: 1,
      unidad_medida: 'ZZ/SERV',
      codigo_producto: 'SERV-MANT',
      descripcion: 'Despacho mensual almacén Ate y soporte operativo',
      precio_unitario: 3500.0,
      importe: 3500.0,
    },
    {
      id: 'fitem_seed_05',
      id_factura: 'fac_seed_05',
      serie_numero: 'F001-000429',
      orden: 1,
      cantidad: 4,
      unidad_medida: 'NIU/UND',
      codigo_producto: 'TAB-EL-01',
      descripcion: 'Instalación de red estructurada y tableros secundarios',
      precio_unitario: 2500.0,
      importe: 10000.0,
    },
    {
      id: 'fitem_seed_06',
      id_factura: 'fac_seed_06',
      serie_numero: 'F001-000433',
      orden: 1,
      cantidad: 2,
      unidad_medida: 'ZZ/SERV',
      codigo_producto: 'SERV-CONS',
      descripcion: 'Consultoría especializada en seguridad operativa unidad Arequipa',
      precio_unitario: 10000.0,
      importe: 20000.0,
    },
    {
      id: 'fitem_seed_07',
      id_factura: 'fac_seed_07',
      serie_numero: 'F002-000084',
      orden: 1,
      cantidad: 2,
      unidad_medida: 'ZZ/SERV',
      codigo_producto: 'LOG-FLETE',
      descripcion: 'Flete refrigerado contenedor Paita - Callao',
      precio_unitario: 1500.0,
      importe: 3000.0,
    },
    {
      id: 'fitem_seed_08',
      id_factura: 'fac_seed_08',
      serie_numero: 'F002-000087',
      orden: 1,
      cantidad: 2,
      unidad_medida: 'ZZ/SERV',
      codigo_producto: 'ADU-EXP-01',
      descripcion: 'Gestión aduanera y desaduanaje marítimo campaña diciembre',
      precio_unitario: 900.0,
      importe: 1800.0,
    },
  ];

  const pagos: Pago[] = [
    {
      id_pago: 'pag_seed_01',
      id_factura: 'fac_seed_02',
      serie_numero: 'F001-000418',
      fecha_pago: addDaysISO(todayISO, -25),
      monto: 991.2,
      moneda: 'PEN',
      medio_pago: 'Detracción',
      nro_operacion: 'BN-00482910',
      observaciones: 'Constancia de depósito SPOT 12%',
    },
    {
      id_pago: 'pag_seed_02',
      id_factura: 'fac_seed_03',
      serie_numero: 'F001-000421',
      fecha_pago: addDaysISO(todayISO, -12),
      monto: 3000.0,
      moneda: 'PEN',
      medio_pago: 'Transferencia',
      nro_operacion: 'BCP-7741209',
      observaciones: 'Primer abono 50%',
    },
    {
      id_pago: 'pag_seed_03',
      id_factura: 'fac_seed_03',
      serie_numero: 'F001-000421',
      fecha_pago: addDaysISO(todayISO, -6),
      monto: 2900.0,
      moneda: 'PEN',
      medio_pago: 'Yape/Plin',
      nro_operacion: 'YP-9120384',
      observaciones: 'Cancelación saldo final',
    },
    {
      id_pago: 'pag_seed_04',
      id_factura: 'fac_seed_05',
      serie_numero: 'F001-000429',
      fecha_pago: addDaysISO(todayISO, -3),
      monto: 5000.0,
      moneda: 'PEN',
      medio_pago: 'Transferencia',
      nro_operacion: 'BBVA-450192',
      observaciones: 'Adelanto por avance de obra',
    },
    {
      id_pago: 'pag_seed_05',
      id_factura: 'fac_seed_08',
      serie_numero: 'F002-000087',
      fecha_pago: addDaysISO(todayISO, -4),
      monto: 2124.0,
      moneda: 'USD',
      medio_pago: 'Transferencia',
      nro_operacion: 'IBK-USD-88321',
      observaciones: 'Cancelación total factura USD',
    },
  ];

  const proveedores: Proveedor[] = [
    {
      id: 'prov_seed_01',
      ruc: '20504789123',
      razon_social: 'Suministros Eléctricos Lima S.A.C.',
      contacto: 'Jorge Luis Castro',
      telefono: '+51 982 114 300',
      correo: 'ventas@suministroslima.pe',
      dias_credito_defecto: 30,
      notas: 'Proveedor principal de tableros, cables y materiales eléctricos.',
    },
    {
      id: 'prov_seed_02',
      ruc: '20601982345',
      razon_social: 'Transportes y Carga Rápida del Perú S.R.L.',
      contacto: 'Miriam Salazar Gómez',
      telefono: '+51 991 550 822',
      correo: 'facturacion@cargarapida.pe',
      dias_credito_defecto: 15,
      notas: 'Servicio de flete nacional sujeto a detracción 4% si supera S/ 400.',
    },
    {
      id: 'prov_seed_03',
      ruc: '20491234567',
      razon_social: 'Estudio Contable y Tributario Soluciones S.A.C.',
      contacto: 'CPC Raúl Gutiérrez',
      telefono: '+51 944 820 110',
      correo: 'cobranzas@estudiosoluciones.pe',
      dias_credito_defecto: 0,
      notas: 'Asesoría mensual contable y declaración PDT 621.',
    },
    {
      id: 'prov_seed_04',
      ruc: '20557891234',
      razon_social: 'Operador Logístico Callao Express S.A.',
      contacto: 'Andrea Velásquez',
      telefono: '+51 977 312 640',
      correo: 'cuentas@callaoexpress.pe',
      dias_credito_defecto: 30,
      notas: 'Desaduanaje y almacenaje en dólares (USD).',
    },
  ];

  const makeCompra = (
    id: string,
    serie_numero: string,
    proveedor: Proveedor,
    tipo_gasto: string,
    emisionOffsetDays: number,
    dias_credito: number,
    moneda: 'PEN' | 'USD',
    total: number,
    tipoCambio: number,
    monto_pagado: number,
    observaciones: string
  ): Compra => {
    const fecha_emision = addDaysISO(todayISO, emisionOffsetDays);
    const fecha_vencimiento = addDaysISO(fecha_emision, dias_credito);
    const breakdown = calculateIGVBreakdown(total);
    const pen = computePenConversion(
      breakdown.subtotal,
      breakdown.igv,
      breakdown.importe_total,
      moneda,
      tipoCambio
    );
    return {
      id,
      serie_numero,
      fecha_emision,
      ruc_proveedor: proveedor.ruc,
      razon_social: proveedor.razon_social,
      tipo_gasto,
      dias_credito,
      fecha_vencimiento,
      moneda,
      importe_total: breakdown.importe_total,
      subtotal: breakdown.subtotal,
      igv_credito_fiscal: breakdown.igv,
      tipo_cambio: pen.tipo_cambio,
      total_pen: pen.total_pen,
      igv_credito_fiscal_pen: pen.igv_pen,
      estado_pago: 'Pendiente',
      monto_pagado,
      observaciones,
    };
  };

  const rawCompras: Compra[] = [
    makeCompra(
      'com_seed_01',
      'F004-001820',
      proveedores[0],
      'Insumos',
      -35,
      30,
      'PEN',
      6490.0,
      1.0,
      2000.0,
      'Compra de interruptores termomagnéticos y cableado'
    ),
    makeCompra(
      'com_seed_02',
      'F004-001905',
      proveedores[0],
      'Insumos',
      -8,
      30,
      'PEN',
      9440.0,
      1.0,
      0,
      'Materiales eléctricos para proyecto Miraflores'
    ),
    makeCompra(
      'com_seed_03',
      'F002-000514',
      proveedores[1],
      'Transporte',
      -13,
      15,
      'PEN',
      2360.0,
      1.0,
      0,
      'Flete Lima - Arequipa traslado de equipos'
    ),
    makeCompra(
      'com_seed_04',
      'E001-000289',
      proveedores[2],
      'Servicios',
      -5,
      0,
      'PEN',
      1770.0,
      1.0,
      1770.0,
      'Honorarios contables y liquidación de impuestos mensual'
    ),
    makeCompra(
      'com_seed_05',
      'F002-000528',
      proveedores[1],
      'Logística',
      -3,
      15,
      'PEN',
      3540.0,
      1.0,
      1500.0,
      'Distribución urbana y descarga en almacén Ate'
    ),
    makeCompra(
      'com_seed_06',
      'F010-000142',
      proveedores[3],
      'Logística',
      -6,
      30,
      'USD',
      1180.0,
      3.755,
      0,
      'Almacenaje temporal contenedor importado Callao'
    ),
  ];

  const empresaConfig: EmpresaConfig = {
    razon_social: 'Soluciones Industriales del Pacífico S.A.C.',
    ruc: '20609451280',
    direccion: 'Av. Javier Prado Este 4200, Of. 602, Surco - Lima',
    telefono: '+51 987 654 321',
    correo: 'facturacion@solucionespacifico.pe',
    tipo_cambio_defecto: 3.75,
  };

  const facturas = syncFacturasEstados(rawFacturas, pagos, todayISO);
  const compras = syncComprasEstados(rawCompras, todayISO);
  return {
    clientes,
    facturas,
    facturaItems,
    pagos,
    productos,
    proveedores,
    compras,
    empresaConfig,
  };
}
