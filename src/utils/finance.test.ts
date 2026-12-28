import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysISO,
  buildCollectionsTimeline,
  calculateIGVBreakdown,
  calculateTotalsFromItems,
  computeComprasDashboardMetrics,
  computeDashboardMetrics,
  computeFiscalIgvComparison,
  computePenConversion,
  diffDaysISO,
  enrichCompras,
  enrichFacturas,
  filterFacturas,
} from './finance';
import {
  UTF8_BOM,
  parseClientesCsv,
  parseComprasCsv,
  parseFacturaItemsCsv,
  parseFacturasCsv,
  parsePagosCsv,
  parseProductosCsv,
  parseProveedoresCsv,
  serializeClientesCsv,
  serializeComprasCsv,
  serializeFacturaItemsCsv,
  serializeFacturasCsv,
  serializePagosCsv,
  serializeProductosCsv,
  serializeProveedoresCsv,
} from './csv';
import { amountToSpanishWords, buildUbl21InvoiceXml } from './ublXmlGenerator';
import {
  buildSfsBaseFileName,
  buildSfsZipBytes,
  generateSfsBatch,
  generateSfsFilesForInvoice,
  parseSerieCorrelativo,
} from './sfsGenerator';
import { computeCrc32 } from './zipBuilder';
import type {
  Cliente,
  Compra,
  EmpresaConfig,
  Factura,
  FacturaItem,
  Pago,
  Producto,
  Proveedor,
} from '../types/models';

test('IGV 18% calculation maintains exact cent sum (subtotal + igv === total)', () => {
  const cases = [118, 100, 14750, 3540.55, 999.99, 1.18, 0.01];
  for (const total of cases) {
    const res = calculateIGVBreakdown(total);
    assert.equal(
      Math.round((res.subtotal + res.igv) * 100),
      Math.round(res.importe_total * 100),
      `Mismatch for total=${total}`
    );
  }
});

test('Line items calculation matches Peruvian B2B invoice math (e.g. 1 x 314.97 -> 371.66)', () => {
  const totals = calculateTotalsFromItems([
    { cantidad: 1, precio_unitario: 314.97 },
  ]);
  assert.equal(totals.subtotal, 314.97);
  assert.equal(totals.igv, 56.69);
  assert.equal(totals.importe_total, 371.66);

  const multi = calculateTotalsFromItems([
    { cantidad: 2, precio_unitario: 100 },
    { cantidad: 3, precio_unitario: 50.5 },
  ]);
  assert.equal(multi.subtotal, 351.5);
  assert.equal(multi.igv, 63.27);
  assert.equal(multi.importe_total, 414.77);
});

test('Calendar date arithmetic avoids UTC drift across month/leap-year boundaries', () => {
  assert.equal(addDaysISO('2026-01-31', 30), '2026-03-02');
  assert.equal(addDaysISO('2024-02-28', 1), '2024-02-29');
  assert.equal(diffDaysISO('2026-12-28', '2026-12-30'), 2);
  assert.equal(diffDaysISO('2026-12-28', '2026-12-16'), -12);
});

test('CSV round-trip preserves UTF-8 BOM, Spanish accents, semicolons, quotes, and newlines', () => {
  const clientes: Cliente[] = [
    {
      id: 'cli_1',
      ruc: '20548796321',
      razon_social: 'Construcción & Diseño "El Sol"; S.A.C.',
      contacto: 'José María Peña',
      telefono: '+51 987 111 222',
      correo: 'pagos@elsol.pe',
      dias_credito_defecto: 30,
      notas: 'Línea 1\nLínea 2; con punto y coma',
    },
  ];
  const csv = serializeClientesCsv(clientes);
  assert.ok(csv.startsWith(UTF8_BOM));
  const parsed = parseClientesCsv(csv);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0], clientes[0]);
});

test('Productos and FacturaItems CSV round-trip preserves BOM, unit codes, and 4-decimal unit prices', () => {
  const productos: Producto[] = [
    {
      id: 'prod_1',
      codigo: 'SERV-001',
      unidad_medida: 'ZZ/SERV',
      descripcion: 'Mantenimiento técnico especializado; turno noche',
      precio_unitario: 314.97,
      moneda: 'USD',
    },
  ];
  const prodCsv = serializeProductosCsv(productos);
  assert.ok(prodCsv.startsWith(UTF8_BOM));
  const parsedProd = parseProductosCsv(prodCsv);
  assert.equal(parsedProd.length, 1);
  assert.deepEqual(parsedProd[0], productos[0]);

  const items: FacturaItem[] = [
    {
      id: 'fitem_1',
      id_factura: 'fac_1',
      serie_numero: 'F002-000099',
      orden: 1,
      cantidad: 1,
      unidad_medida: 'NIU/UND',
      codigo_producto: 'DED-001',
      descripcion: 'DEDUCIBLE POR SINIESTRO',
      precio_unitario: 314.97,
      importe: 314.97,
    },
  ];
  const itemsCsv = serializeFacturaItemsCsv(items);
  assert.ok(itemsCsv.startsWith(UTF8_BOM));
  const parsedItems = parseFacturaItemsCsv(itemsCsv);
  assert.equal(parsedItems.length, 1);
  assert.deepEqual(parsedItems[0], items[0]);
});

test('Legacy facturas.csv and compras.csv rows without tipo_cambio safely default PEN to 1.000', () => {
  const legacyFacturasCsv =
    '\uFEFFid;serie_numero;fecha_emision;ruc_cliente;razon_social;dias_credito;fecha_vencimiento;moneda;importe_total;subtotal;igv;observaciones;estado\r\n' +
    'fac_old;F001-000010;2026-12-01;20111222333;Cliente Antiguo S.A.C.;30;2026-12-31;PEN;1180.00;1000.00;180.00;Sin TC;Pendiente\r\n';
  const parsedFac = parseFacturasCsv(legacyFacturasCsv, 3.75);
  assert.equal(parsedFac.length, 1);
  assert.equal(parsedFac[0].tipo_cambio, 1);
  assert.equal(parsedFac[0].total_pen, 1180);
  assert.equal(parsedFac[0].igv_pen, 180);
  assert.equal(parsedFac[0].estado_sunat, 'Borrador');

  const legacyComprasCsv =
    '\uFEFFid;serie_numero;fecha_emision;ruc_proveedor;razon_social;tipo_gasto;dias_credito;fecha_vencimiento;moneda;importe_total;subtotal;igv_credito_fiscal;estado_pago;monto_pagado;observaciones\r\n' +
    'com_old;F004-000100;2026-12-05;20504789123;Proveedor S.A.C.;Insumos;30;2027-01-04;PEN;590.00;500.00;90.00;Pendiente;0.00;Legacy\r\n';
  const parsedCom = parseComprasCsv(legacyComprasCsv, 3.75);
  assert.equal(parsedCom.length, 1);
  assert.equal(parsedCom[0].tipo_cambio, 1);
  assert.equal(parsedCom[0].total_pen, 590);
  assert.equal(parsedCom[0].igv_credito_fiscal_pen, 90);
});

test('USD exchange rate (TC) round-trip and SUNAT consolidated PEN metrics + IGV comparison', () => {
  const today = '2026-12-28';

  const penFacConv = computePenConversion(1000, 180, 1180, 'PEN', 3.8);
  assert.equal(penFacConv.tipo_cambio, 1);
  assert.equal(penFacConv.total_pen, 1180);

  const usdFacConv = computePenConversion(1000, 180, 1180, 'USD', 3.755);
  assert.equal(usdFacConv.tipo_cambio, 3.755);
  assert.equal(usdFacConv.total_pen, 4430.9);
  assert.equal(usdFacConv.igv_pen, 675.9);

  const facturas: Factura[] = [
    {
      id: 'f_pen',
      serie_numero: 'F001-000001',
      fecha_emision: '2026-12-10',
      ruc_cliente: '20111111111',
      razon_social: 'Cliente PEN',
      dias_credito: 30,
      fecha_vencimiento: '2027-01-09',
      moneda: 'PEN',
      importe_total: 1180,
      subtotal: 1000,
      igv: 180,
      tipo_cambio: 1,
      total_pen: 1180,
      igv_pen: 180,
      observaciones: '',
      estado: 'Pendiente',
      estado_sunat: 'Borrador',
    },
    {
      id: 'f_usd',
      serie_numero: 'F002-000001',
      fecha_emision: '2026-12-12',
      ruc_cliente: '20222222222',
      razon_social: 'Cliente USD',
      dias_credito: 10,
      fecha_vencimiento: '2026-12-22', // Vencida 6d
      moneda: 'USD',
      importe_total: 1180,
      subtotal: 1000,
      igv: 180,
      tipo_cambio: 3.755,
      total_pen: 4430.9,
      igv_pen: 675.9,
      observaciones: '',
      estado: 'Vencido',
      estado_sunat: 'Exportado SFS',
    },
  ];

  // Verify CSV preserves tipo_cambio, total_pen, igv_pen, and estado_sunat
  const roundTrippedFac = parseFacturasCsv(serializeFacturasCsv(facturas));
  assert.equal(roundTrippedFac[0].estado_sunat, 'Borrador');
  assert.equal(roundTrippedFac[1].tipo_cambio, 3.755);
  assert.equal(roundTrippedFac[1].total_pen, 4430.9);
  assert.equal(roundTrippedFac[1].igv_pen, 675.9);
  assert.equal(roundTrippedFac[1].estado_sunat, 'Exportado SFS');

  const compras: Compra[] = [
    {
      id: 'c_pen',
      serie_numero: 'F004-000010',
      fecha_emision: '2026-12-08',
      ruc_proveedor: '20504789123',
      razon_social: 'Prov PEN',
      tipo_gasto: 'Insumos',
      dias_credito: 30,
      fecha_vencimiento: '2027-01-07',
      moneda: 'PEN',
      importe_total: 1180,
      subtotal: 1000,
      igv_credito_fiscal: 180,
      tipo_cambio: 1,
      total_pen: 1180,
      igv_credito_fiscal_pen: 180,
      estado_pago: 'Pendiente',
      monto_pagado: 0,
      observaciones: '',
    },
    {
      id: 'c_usd',
      serie_numero: 'F010-000020',
      fecha_emision: '2026-12-15',
      ruc_proveedor: '20557891234',
      razon_social: 'Prov USD',
      tipo_gasto: 'Logística',
      dias_credito: 30,
      fecha_vencimiento: '2027-01-14',
      moneda: 'USD',
      importe_total: 590,
      subtotal: 500,
      igv_credito_fiscal: 90,
      tipo_cambio: 3.75,
      total_pen: 2212.5,
      igv_credito_fiscal_pen: 337.5,
      estado_pago: 'Pendiente',
      monto_pagado: 0,
      observaciones: '',
    },
  ];

  const pagos: Pago[] = [
    {
      id_pago: 'p1',
      id_factura: 'f_pen',
      serie_numero: 'F001-000001',
      fecha_pago: '2026-12-20',
      monto: 500,
      moneda: 'PEN',
      medio_pago: 'Transferencia',
      nro_operacion: 'OP-1',
      observaciones: '',
    },
  ];
  assert.equal(parsePagosCsv(serializePagosCsv(pagos)).length, 1);

  const enrichedFac = enrichFacturas(facturas, pagos, today);
  const enrichedCom = enrichCompras(compras, today);

  // Consolidated PEN sums PEN + USD*TC
  const dashConsol = computeDashboardMetrics(enrichedFac, pagos, 'CONSOLIDADO_PEN', '2026-12', today);
  assert.equal(dashConsol.totalFacturadoMes, 5610.9); // 1180 + 4430.90
  assert.equal(dashConsol.totalCobrado, 500);
  assert.equal(dashConsol.totalPorCobrarEnPlazo, 680); // 1180 - 500
  assert.equal(dashConsol.totalVencido, 4430.9); // USD 1180 * 3.755
  assert.equal(dashConsol.igvVentasMesPEN, 855.9); // 180 + 675.90

  const comMetrics = computeComprasDashboardMetrics(enrichedCom, 'CONSOLIDADO_PEN', '2026-12', today);
  assert.equal(comMetrics.totalComprasMes, 3392.5); // 1180 + 2212.50
  assert.equal(comMetrics.igvCreditoFiscalMesPEN, 517.5); // 180 + 337.50

  // Fiscal IGV comparison: IGV Ventas (855.90) - IGV Compras (517.50) = 338.40 a pagar
  const fiscal = computeFiscalIgvComparison(enrichedFac, enrichedCom, '2026-12');
  assert.equal(fiscal.igvVentasPEN, 855.9);
  assert.equal(fiscal.igvComprasPEN, 517.5);
  assert.equal(fiscal.igvNetoPEN, 338.4);

  // Timeline produces monthly & weekly points separating Cobrado, Por Cobrar, Vencido
  const monthly = buildCollectionsTimeline(enrichedFac, pagos, 'CONSOLIDADO_PEN', 'mensual', today);
  const dec = monthly.find((m) => m.bucketKey === '2026-12');
  const jan = monthly.find((m) => m.bucketKey === '2027-01');
  assert.ok(dec);
  assert.ok(jan);
  assert.equal(dec.cobrado, 500);
  assert.equal(dec.vencido, 4430.9);
  assert.equal(jan.porCobrar, 680);

  const weekly = buildCollectionsTimeline(enrichedFac, pagos, 'CONSOLIDADO_PEN', 'semanal', today);
  assert.ok(weekly.length >= 6);
});

test('vencidas_por_vencer filter returns overdue and due-soon (<=3 days) invoices', () => {
  const today = '2026-12-28';
  const base = (id: string, venc: string): Factura => ({
    id,
    serie_numero: `F001-${id}`,
    fecha_emision: '2026-12-01',
    ruc_cliente: '20111111111',
    razon_social: 'Cliente Test',
    dias_credito: 15,
    fecha_vencimiento: venc,
    moneda: 'PEN',
    importe_total: 1000,
    subtotal: 847.46,
    igv: 152.54,
    tipo_cambio: 1,
    total_pen: 1000,
    igv_pen: 152.54,
    observaciones: '',
    estado: 'Pendiente',
    estado_sunat: 'Borrador',
  });
  const enriched = enrichFacturas(
    [
      base('overdue', '2026-12-20'), // overdue
      base('duesoon', '2026-12-30'), // due in 2 days (por_vencer_pronto)
      base('far', '2027-01-25'), // far in future
    ],
    [],
    today
  );

  const filtered = filterFacturas(enriched, {
    estado: 'vencidas_por_vencer',
    clienteRuc: '',
    moneda: 'TODAS',
    fechaDesde: '',
    fechaHasta: '',
    busqueda: '',
  });
  assert.deepEqual(
    filtered.map((f) => f.id).sort(),
    ['duesoon', 'overdue']
  );
});

test('UBL 2.1 XML generator produces valid draft XML with items, SUNAT tags, and Spanish words', () => {
  assert.equal(
    amountToSpanishWords(371.66, 'USD'),
    'TRESCIENTOS SETENTA Y UNO CON 66/100 DOLARES AMERICANOS'
  );

  const empresa: EmpresaConfig = {
    razon_social: 'Representaciones & Inversiones P & B S.A.C.',
    ruc: '20452814936',
    direccion: 'Car. Panamericana Sur Km. 299 - Ica',
    telefono: '+51 987 000 111',
    correo: 'facturacion@pyb.pe',
    tipo_cambio_defecto: 3.755,
  };
  const fac: Factura = {
    id: 'fac_xml',
    serie_numero: 'F002-000451',
    fecha_emision: '2026-10-20',
    ruc_cliente: '20602872760',
    razon_social: 'LOS OLIVOS DE VILLACURI S.A.C.',
    dias_credito: 0,
    fecha_vencimiento: '2026-10-20',
    moneda: 'USD',
    importe_total: 371.66,
    subtotal: 314.97,
    igv: 56.69,
    tipo_cambio: 3.755,
    total_pen: 1395.58,
    igv_pen: 212.87,
    observaciones: 'Pago de deducible',
    estado: 'Pendiente',
    estado_sunat: 'Borrador',
  };
  const items: FacturaItem[] = [
    {
      id: 'it_1',
      id_factura: 'fac_xml',
      serie_numero: 'F002-000451',
      orden: 1,
      cantidad: 1,
      unidad_medida: 'NIU/UND',
      codigo_producto: 'DED-001',
      descripcion: 'DEDUCIBLE POR SINIESTRO',
      precio_unitario: 314.97,
      importe: 314.97,
    },
  ];
  const enriched = enrichFacturas([fac], [], '2026-10-20', items)[0];
  const xml = buildUbl21InvoiceXml(enriched, empresa);

  assert.ok(xml.includes('<cbc:UBLVersionID>2.1</cbc:UBLVersionID>'));
  assert.ok(xml.includes('<cbc:CustomizationID>2.0</cbc:CustomizationID>'));
  assert.ok(xml.includes('<cbc:ID>F002-000451</cbc:ID>'));
  assert.ok(xml.includes('20452814936'));
  assert.ok(xml.includes('20602872760'));
  assert.ok(xml.includes('unitCode="NIU"'));
  assert.ok(xml.includes('DEDUCIBLE POR SINIESTRO'));
  assert.ok(xml.includes('<cbc:PayableAmount currencyID="USD">371.66</cbc:PayableAmount>'));
  assert.ok(xml.includes('TRESCIENTOS SETENTA Y UNO CON 66/100 DOLARES AMERICANOS'));

  // Keep proveedores CSV round-trip covered too
  const provs: Proveedor[] = [
    {
      id: 'prov_1',
      ruc: '20504789123',
      razon_social: 'Suministros Eléctricos Lima S.A.C.',
      contacto: 'Jorge Castro',
      telefono: '+51 982 114 300',
      correo: 'ventas@suministroslima.pe',
      dias_credito_defecto: 30,
      notas: 'Proveedor principal',
    },
  ];
  assert.deepEqual(parseProveedoresCsv(serializeProveedoresCsv(provs))[0], provs[0]);
});

test('SUNAT SFS generator produces valid .CAB, .DET, .TRI, .LEY flat files and valid PKWARE .ZIP', () => {
  assert.deepEqual(parseSerieCorrelativo('F001-000412'), {
    serie: 'F001',
    correlativo: '00000412',
  });
  assert.equal(
    buildSfsBaseFileName('20609451280', 'F002-84'),
    '20609451280-01-F002-00000084'
  );

  const empresa: EmpresaConfig = {
    razon_social: 'Soluciones Industriales del Pacífico S.A.C.',
    ruc: '20609451280',
    direccion: 'Av. Javier Prado Este 4200, Surco - Lima',
    telefono: '+51 987 654 321',
    correo: 'facturacion@solucionespacifico.pe',
    tipo_cambio_defecto: 3.755,
  };

  const fac: Factura = {
    id: 'fac_sfs_1',
    serie_numero: 'F002-000451',
    fecha_emision: '2026-10-20',
    ruc_cliente: '20602872760',
    razon_social: 'LOS OLIVOS | VILLACURI S.A.C.',
    dias_credito: 30,
    fecha_vencimiento: '2026-11-19',
    moneda: 'USD',
    importe_total: 371.66,
    subtotal: 314.97,
    igv: 56.69,
    tipo_cambio: 3.755,
    total_pen: 1395.58,
    igv_pen: 212.87,
    observaciones: 'Orden de servicio 0001/0084571',
    estado: 'Pendiente',
    estado_sunat: 'Borrador',
  };

  const items: FacturaItem[] = [
    {
      id: 'it_sfs_1',
      id_factura: 'fac_sfs_1',
      serie_numero: 'F002-000451',
      orden: 1,
      cantidad: 1,
      unidad_medida: 'NIU/UND',
      codigo_producto: 'DED-001',
      descripcion: 'DEDUCIBLE | POR SINIESTRO',
      precio_unitario: 314.97,
      importe: 314.97,
    },
  ];

  const enriched = enrichFacturas([fac], [], '2026-10-20', items)[0];
  const bundle = generateSfsFilesForInvoice(enriched, empresa);

  assert.equal(bundle.baseName, '20609451280-01-F002-00000451');
  assert.deepEqual(
    bundle.files.map((f) => f.fileName),
    [
      '20609451280-01-F002-00000451.CAB',
      '20609451280-01-F002-00000451.DET',
      '20609451280-01-F002-00000451.TRI',
      '20609451280-01-F002-00000451.LEY',
    ]
  );

  // Ensure UTF-8 WITHOUT BOM (critical for SUNAT SFS parser)
  for (const file of bundle.files) {
    assert.ok(!file.content.startsWith(UTF8_BOM), `${file.fileName} must not include BOM`);
  }

  const cab = bundle.files.find((f) => f.ext === 'CAB')!.content.trim();
  const cabCols = cab.split('|');
  assert.equal(cabCols[0], '0101');
  assert.equal(cabCols[1], '2026-10-20');
  assert.equal(cabCols[3], '2026-11-19');
  assert.equal(cabCols[4], '0000');
  assert.equal(cabCols[5], '6');
  assert.equal(cabCols[6], '20602872760');
  assert.equal(cabCols[7], 'LOS OLIVOS VILLACURI S.A.C.'); // pipe sanitized
  assert.equal(cabCols[8], 'USD');
  assert.equal(cabCols[9], '56.69');
  assert.equal(cabCols[10], '314.97');
  assert.equal(cabCols[11], '371.66');
  assert.equal(cabCols[15], '371.66');

  const det = bundle.files.find((f) => f.ext === 'DET')!.content.trim();
  const detCols = det.split('|');
  assert.equal(detCols[0], 'NIU');
  assert.equal(detCols[1], '1.00');
  assert.equal(detCols[2], 'DED-001');
  assert.equal(detCols[4], 'DEDUCIBLE POR SINIESTRO');
  assert.equal(detCols[5], '314.9700');
  assert.equal(detCols[6], '56.69');
  assert.equal(detCols[7], '1000');
  assert.equal(detCols[8], '56.69');
  assert.equal(detCols[9], '314.97');
  assert.equal(detCols[10], 'IGV');
  assert.equal(detCols[11], 'VAT');
  assert.equal(detCols[12], '10');
  assert.equal(detCols[13], '18.00');
  assert.equal(detCols[33], '371.66');
  assert.equal(detCols[34], '314.97');

  const tri = bundle.files.find((f) => f.ext === 'TRI')!.content.trim();
  assert.equal(tri, '1000|IGV|VAT|314.97|56.69|');

  const ley = bundle.files.find((f) => f.ext === 'LEY')!.content.trim();
  assert.equal(ley, '1000|TRESCIENTOS SETENTA Y UNO CON 66/100 DOLARES AMERICANOS|');

  // Verify ZIP builder integrity (local header PK\x03\x04, central dir, EOCD, CRC32)
  assert.equal(computeCrc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const batch = generateSfsBatch([enriched], empresa);
  const zipBytes = buildSfsZipBytes(batch.allFiles);
  const view = new DataView(zipBytes.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50); // PK\x03\x04
  assert.equal(view.getUint32(zipBytes.length - 22, true), 0x06054b50); // EOCD PK\x05\x06
  assert.equal(view.getUint16(zipBytes.length - 12, true), 4); // 4 entries in ZIP
});
