import type {
  Cliente,
  Compra,
  EstadoFactura,
  EstadoSunat,
  Factura,
  FacturaItem,
  MedioPago,
  Moneda,
  Pago,
  Producto,
  Proveedor,
} from '../types/models';
import { MEDIOS_PAGO } from '../types/models';

export const UTF8_BOM = '\uFEFF';
export const CSV_DELIMITER = ';';

export const CLIENTES_HEADERS = [
  'id',
  'ruc',
  'razon_social',
  'contacto',
  'telefono',
  'correo',
  'dias_credito_defecto',
  'notas',
] as const;

export const PROVEEDORES_HEADERS = [
  'id',
  'ruc',
  'razon_social',
  'contacto',
  'telefono',
  'correo',
  'dias_credito_defecto',
  'notas',
] as const;

export const PRODUCTOS_HEADERS = [
  'id',
  'codigo',
  'unidad_medida',
  'descripcion',
  'precio_unitario',
  'moneda',
] as const;

export const FACTURAS_HEADERS = [
  'id',
  'serie_numero',
  'fecha_emision',
  'ruc_cliente',
  'razon_social',
  'dias_credito',
  'fecha_vencimiento',
  'moneda',
  'importe_total',
  'subtotal',
  'igv',
  'tipo_cambio',
  'total_pen',
  'igv_pen',
  'observaciones',
  'estado',
  'estado_sunat',
] as const;

export const FACTURA_ITEMS_HEADERS = [
  'id',
  'id_factura',
  'serie_numero',
  'orden',
  'cantidad',
  'unidad_medida',
  'codigo_producto',
  'descripcion',
  'precio_unitario',
  'importe',
] as const;

export const COMPRAS_HEADERS = [
  'id',
  'serie_numero',
  'fecha_emision',
  'ruc_proveedor',
  'razon_social',
  'tipo_gasto',
  'dias_credito',
  'fecha_vencimiento',
  'moneda',
  'importe_total',
  'subtotal',
  'igv_credito_fiscal',
  'tipo_cambio',
  'total_pen',
  'igv_credito_fiscal_pen',
  'estado_pago',
  'monto_pagado',
  'observaciones',
] as const;

export const PAGOS_HEADERS = [
  'id_pago',
  'id_factura',
  'serie_numero',
  'fecha_pago',
  'monto',
  'moneda',
  'medio_pago',
  'nro_operacion',
  'observaciones',
] as const;

function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function round3(v: number): number {
  return Math.round((v + Number.EPSILON) * 1000) / 1000;
}

function round4(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}

/**
 * Escapes a single CSV field according to RFC 4180 using semicolon delimiter.
 */
export function escapeCsvField(
  value: string | number | null | undefined,
  delimiter = CSV_DELIMITER
): string {
  const str = value === null || value === undefined ? '' : String(value);
  const needsQuotes =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (!needsQuotes) {
    return str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Serializes rows into a UTF-8 with BOM CSV string compatible with Spanish Excel.
 */
export function serializeCsv(
  headers: readonly string[],
  rows: ReadonlyArray<Record<string, string | number | null | undefined>>,
  delimiter = CSV_DELIMITER,
  includeBom = true
): string {
  const headerLine = headers.map((h) => escapeCsvField(h, delimiter)).join(delimiter);
  const dataLines = rows.map((row) =>
    headers.map((h) => escapeCsvField(row[h], delimiter)).join(delimiter)
  );
  const body = [headerLine, ...dataLines].join('\r\n') + '\r\n';
  return includeBom ? UTF8_BOM + body : body;
}

/**
 * Detects whether a CSV file predominantly uses ';' or ',' on its header line.
 */
export function detectCsvDelimiter(content: string): ';' | ',' {
  const cleaned = content.replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/)[0] ?? '';
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return semicolons >= commas ? ';' : ',';
}

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted delimiters,
 * escaped quotes (""), and embedded newlines.
 */
export function parseCsvMatrix(content: string, delimiter?: string): string[][] {
  const cleaned = content.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) return [];

  const sep = delimiter ?? detectCsvDelimiter(cleaned);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === sep) {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export function parseCsvObjects(content: string, delimiter?: string): Record<string, string>[] {
  const matrix = parseCsvMatrix(content, delimiter);
  if (matrix.length < 2) return [];

  const rawHeaders = matrix[0].map((h) => h.trim().toLowerCase());
  const objects: Record<string, string>[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row.some((cell) => cell.trim() !== '')) continue;

    const obj: Record<string, string> = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      const key = rawHeaders[c];
      if (!key) continue;
      obj[key] = (row[c] ?? '').trim();
    }
    objects.push(obj);
  }

  return objects;
}

function parseSafeNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const normalized = raw.trim().replace(/\s/g, '');
  const candidate =
    normalized.includes(',') && !normalized.includes('.')
      ? normalized.replace(',', '.')
      : normalized.replace(/,/g, '');
  const num = Number(candidate);
  return Number.isFinite(num) ? num : fallback;
}

function parseSafeMoneda(raw: string | undefined): Moneda {
  const upper = (raw ?? '').trim().toUpperCase();
  if (
    upper === 'USD' ||
    upper === 'US$' ||
    upper === '$' ||
    upper === 'DOLARES' ||
    upper === 'DÓLARES'
  ) {
    return 'USD';
  }
  return 'PEN';
}

function parseSafeEstado(raw: string | undefined): EstadoFactura {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'pagado') return 'Pagado';
  if (val === 'pago parcial' || val === 'parcial') return 'Pago Parcial';
  if (val === 'vencido') return 'Vencido';
  return 'Pendiente';
}

export function parseSafeEstadoSunat(raw: string | undefined): EstadoSunat {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'aceptado sunat' || val === 'aceptado') return 'Aceptado SUNAT';
  if (val === 'exportado sfs' || val === 'exportado' || val === 'enviado') return 'Exportado SFS';
  return 'Borrador';
}

function parseSafeMedioPago(raw: string | undefined): MedioPago {
  const val = (raw ?? '').trim();
  const matched = MEDIOS_PAGO.find((m) => m.toLowerCase() === val.toLowerCase());
  if (matched) return matched;
  if (val.toLowerCase().includes('detracc')) return 'Detracción';
  if (val.toLowerCase().includes('yape') || val.toLowerCase().includes('plin')) return 'Yape/Plin';
  if (val.toLowerCase().includes('cheq')) return 'Cheque';
  if (val.toLowerCase().includes('efect')) return 'Efectivo';
  return 'Transferencia';
}

export function serializeClientesCsv(clientes: readonly Cliente[]): string {
  return serializeCsv(
    CLIENTES_HEADERS,
    clientes.map((c) => ({
      id: c.id,
      ruc: c.ruc,
      razon_social: c.razon_social,
      contacto: c.contacto,
      telefono: c.telefono,
      correo: c.correo,
      dias_credito_defecto: c.dias_credito_defecto,
      notas: c.notas,
    }))
  );
}

export function parseClientesCsv(content: string): Cliente[] {
  const rows = parseCsvObjects(content);
  const result: Cliente[] = [];

  rows.forEach((row, index) => {
    const ruc = (row.ruc ?? '').replace(/\D/g, '');
    const razonSocial =
      row.razon_social || row['razón_social'] || row['razon social'] || row.nombre || '';
    if (!ruc && !razonSocial) return;

    const dias = Math.max(
      0,
      Math.round(parseSafeNumber(row.dias_credito_defecto || row.dias_credito, 0))
    );
    result.push({
      id: row.id || `cli_${Date.now()}_${index}`,
      ruc,
      razon_social: razonSocial,
      contacto: row.contacto || '',
      telefono: row.telefono || row['teléfono'] || '',
      correo: row.correo || row.email || '',
      dias_credito_defecto: dias,
      notas: row.notas || '',
    });
  });

  return result;
}

export function serializeProductosCsv(productos: readonly Producto[]): string {
  return serializeCsv(
    PRODUCTOS_HEADERS,
    productos.map((p) => ({
      id: p.id,
      codigo: p.codigo,
      unidad_medida: p.unidad_medida,
      descripcion: p.descripcion,
      precio_unitario: round4(p.precio_unitario).toFixed(2),
      moneda: p.moneda,
    }))
  );
}

export function parseProductosCsv(content: string): Producto[] {
  const rows = parseCsvObjects(content);
  const result: Producto[] = [];

  rows.forEach((row, index) => {
    const descripcion = row.descripcion || row['descripción'] || row.nombre || '';
    const codigo = row.codigo || row['código'] || '';
    if (!descripcion && !codigo) return;

    result.push({
      id: row.id || `prod_${Date.now()}_${index}`,
      codigo: codigo || `PROD-${String(index + 1).padStart(3, '0')}`,
      unidad_medida: row.unidad_medida || row.unidad || 'NIU/UND',
      descripcion: descripcion || codigo,
      precio_unitario: Math.max(0, round4(parseSafeNumber(row.precio_unitario || row.precio, 0))),
      moneda: parseSafeMoneda(row.moneda),
    });
  });

  return result;
}

export function serializeFacturasCsv(facturas: readonly Factura[]): string {
  return serializeCsv(
    FACTURAS_HEADERS,
    facturas.map((f) => {
      const tc = f.moneda === 'PEN' ? 1 : f.tipo_cambio > 0 ? round3(f.tipo_cambio) : 1;
      const totalPen = f.moneda === 'PEN' ? round2(f.importe_total) : round2(f.total_pen || f.importe_total * tc);
      const igvPen = f.moneda === 'PEN' ? round2(f.igv) : round2(f.igv_pen || f.igv * tc);
      return {
        id: f.id,
        serie_numero: f.serie_numero,
        fecha_emision: f.fecha_emision,
        ruc_cliente: f.ruc_cliente,
        razon_social: f.razon_social,
        dias_credito: f.dias_credito,
        fecha_vencimiento: f.fecha_vencimiento,
        moneda: f.moneda,
        importe_total: f.importe_total.toFixed(2),
        subtotal: f.subtotal.toFixed(2),
        igv: f.igv.toFixed(2),
        tipo_cambio: tc.toFixed(3),
        total_pen: totalPen.toFixed(2),
        igv_pen: igvPen.toFixed(2),
        observaciones: f.observaciones,
        estado: f.estado,
        estado_sunat: f.estado_sunat || 'Borrador',
      };
    })
  );
}

export function parseFacturasCsv(content: string, fallbackUsdTc = 3.75): Factura[] {
  const rows = parseCsvObjects(content);
  const result: Factura[] = [];

  rows.forEach((row, index) => {
    const serieNumero = row.serie_numero || '';
    if (!serieNumero && !row.id) return;

    const moneda = parseSafeMoneda(row.moneda);
    const importeTotal = round2(parseSafeNumber(row.importe_total, 0));
    const subtotal =
      row.subtotal !== undefined && row.subtotal !== ''
        ? round2(parseSafeNumber(row.subtotal, 0))
        : round2(importeTotal / 1.18);
    const igv =
      row.igv !== undefined && row.igv !== ''
        ? round2(parseSafeNumber(row.igv, 0))
        : round2(importeTotal - subtotal);

    const parsedTc = parseSafeNumber(row.tipo_cambio, 0);
    const tipoCambio =
      moneda === 'PEN'
        ? 1
        : parsedTc > 0
        ? round3(parsedTc)
        : round3(fallbackUsdTc > 0 ? fallbackUsdTc : 1);

    const totalPen =
      row.total_pen !== undefined && row.total_pen !== ''
        ? round2(parseSafeNumber(row.total_pen, importeTotal * tipoCambio))
        : moneda === 'PEN'
        ? importeTotal
        : round2(importeTotal * tipoCambio);

    const igvPen =
      row.igv_pen !== undefined && row.igv_pen !== ''
        ? round2(parseSafeNumber(row.igv_pen, igv * tipoCambio))
        : moneda === 'PEN'
        ? igv
        : round2(igv * tipoCambio);

    result.push({
      id: row.id || `fac_${Date.now()}_${index}`,
      serie_numero: serieNumero,
      fecha_emision: row.fecha_emision || '',
      ruc_cliente: (row.ruc_cliente || '').replace(/\D/g, ''),
      razon_social: row.razon_social || '',
      dias_credito: Math.max(0, Math.round(parseSafeNumber(row.dias_credito, 0))),
      fecha_vencimiento: row.fecha_vencimiento || row.fecha_emision || '',
      moneda,
      importe_total: importeTotal,
      subtotal,
      igv,
      tipo_cambio: tipoCambio,
      total_pen: totalPen,
      igv_pen: igvPen,
      observaciones: row.observaciones || '',
      estado: parseSafeEstado(row.estado),
      estado_sunat: parseSafeEstadoSunat(row.estado_sunat),
    });
  });

  return result;
}

export function serializeFacturaItemsCsv(items: readonly FacturaItem[]): string {
  return serializeCsv(
    FACTURA_ITEMS_HEADERS,
    items.map((item) => ({
      id: item.id,
      id_factura: item.id_factura,
      serie_numero: item.serie_numero,
      orden: item.orden,
      cantidad: item.cantidad.toFixed(2),
      unidad_medida: item.unidad_medida,
      codigo_producto: item.codigo_producto,
      descripcion: item.descripcion,
      precio_unitario: round4(item.precio_unitario).toFixed(4),
      importe: round2(item.importe).toFixed(2),
    }))
  );
}

export function parseFacturaItemsCsv(content: string): FacturaItem[] {
  const rows = parseCsvObjects(content);
  const result: FacturaItem[] = [];

  rows.forEach((row, index) => {
    if (!row.id_factura && !row.serie_numero) return;
    const cantidad = Math.max(0, parseSafeNumber(row.cantidad, 1));
    const precioUnitario = Math.max(0, round4(parseSafeNumber(row.precio_unitario, 0)));
    const importe =
      row.importe !== undefined && row.importe !== ''
        ? round2(parseSafeNumber(row.importe, cantidad * precioUnitario))
        : round2(cantidad * precioUnitario);

    result.push({
      id: row.id || `fitem_${Date.now()}_${index}`,
      id_factura: row.id_factura || '',
      serie_numero: row.serie_numero || '',
      orden: Math.max(1, Math.round(parseSafeNumber(row.orden, index + 1))),
      cantidad,
      unidad_medida: row.unidad_medida || 'NIU/UND',
      codigo_producto: row.codigo_producto || '',
      descripcion: row.descripcion || '',
      precio_unitario: precioUnitario,
      importe,
    });
  });

  return result;
}

export function serializePagosCsv(pagos: readonly Pago[]): string {
  return serializeCsv(
    PAGOS_HEADERS,
    pagos.map((p) => ({
      id_pago: p.id_pago,
      id_factura: p.id_factura,
      serie_numero: p.serie_numero,
      fecha_pago: p.fecha_pago,
      monto: p.monto.toFixed(2),
      moneda: p.moneda,
      medio_pago: p.medio_pago,
      nro_operacion: p.nro_operacion,
      observaciones: p.observaciones,
    }))
  );
}

export function parsePagosCsv(content: string): Pago[] {
  const rows = parseCsvObjects(content);
  const result: Pago[] = [];

  rows.forEach((row, index) => {
    if (!row.id_factura && !row.id_pago) return;

    result.push({
      id_pago: row.id_pago || `pag_${Date.now()}_${index}`,
      id_factura: row.id_factura || '',
      serie_numero: row.serie_numero || '',
      fecha_pago: row.fecha_pago || '',
      monto: round2(parseSafeNumber(row.monto, 0)),
      moneda: parseSafeMoneda(row.moneda),
      medio_pago: parseSafeMedioPago(row.medio_pago),
      nro_operacion: row.nro_operacion || '',
      observaciones: row.observaciones || '',
    });
  });

  return result;
}

export function serializeProveedoresCsv(proveedores: readonly Proveedor[]): string {
  return serializeCsv(
    PROVEEDORES_HEADERS,
    proveedores.map((p) => ({
      id: p.id,
      ruc: p.ruc,
      razon_social: p.razon_social,
      contacto: p.contacto,
      telefono: p.telefono,
      correo: p.correo,
      dias_credito_defecto: p.dias_credito_defecto,
      notas: p.notas,
    }))
  );
}

export function parseProveedoresCsv(content: string): Proveedor[] {
  const rows = parseCsvObjects(content);
  const result: Proveedor[] = [];

  rows.forEach((row, index) => {
    const ruc = (row.ruc ?? '').replace(/\D/g, '');
    const razonSocial =
      row.razon_social || row['razón_social'] || row['razon social'] || row.nombre || '';
    if (!ruc && !razonSocial) return;

    const dias = Math.max(
      0,
      Math.round(parseSafeNumber(row.dias_credito_defecto || row.dias_credito, 0))
    );
    result.push({
      id: row.id || `prov_${Date.now()}_${index}`,
      ruc,
      razon_social: razonSocial,
      contacto: row.contacto || '',
      telefono: row.telefono || row['teléfono'] || '',
      correo: row.correo || row.email || '',
      dias_credito_defecto: dias,
      notas: row.notas || '',
    });
  });

  return result;
}

export function serializeComprasCsv(compras: readonly Compra[]): string {
  return serializeCsv(
    COMPRAS_HEADERS,
    compras.map((c) => {
      const tc = c.moneda === 'PEN' ? 1 : c.tipo_cambio > 0 ? round3(c.tipo_cambio) : 1;
      const totalPen =
        c.moneda === 'PEN' ? round2(c.importe_total) : round2(c.total_pen || c.importe_total * tc);
      const igvPen =
        c.moneda === 'PEN'
          ? round2(c.igv_credito_fiscal)
          : round2(c.igv_credito_fiscal_pen || c.igv_credito_fiscal * tc);
      return {
        id: c.id,
        serie_numero: c.serie_numero,
        fecha_emision: c.fecha_emision,
        ruc_proveedor: c.ruc_proveedor,
        razon_social: c.razon_social,
        tipo_gasto: c.tipo_gasto,
        dias_credito: c.dias_credito,
        fecha_vencimiento: c.fecha_vencimiento,
        moneda: c.moneda,
        importe_total: c.importe_total.toFixed(2),
        subtotal: c.subtotal.toFixed(2),
        igv_credito_fiscal: c.igv_credito_fiscal.toFixed(2),
        tipo_cambio: tc.toFixed(3),
        total_pen: totalPen.toFixed(2),
        igv_credito_fiscal_pen: igvPen.toFixed(2),
        estado_pago: c.estado_pago,
        monto_pagado: c.monto_pagado.toFixed(2),
        observaciones: c.observaciones,
      };
    })
  );
}

export function parseComprasCsv(content: string, fallbackUsdTc = 3.75): Compra[] {
  const rows = parseCsvObjects(content);
  const result: Compra[] = [];

  rows.forEach((row, index) => {
    const serieNumero = row.serie_numero || '';
    if (!serieNumero && !row.id) return;

    const moneda = parseSafeMoneda(row.moneda);
    const importeTotal = round2(parseSafeNumber(row.importe_total, 0));
    const subtotal =
      row.subtotal !== undefined && row.subtotal !== ''
        ? round2(parseSafeNumber(row.subtotal, 0))
        : round2(importeTotal / 1.18);
    const igvRaw = row.igv_credito_fiscal ?? row.igv;
    const igvCreditoFiscal =
      igvRaw !== undefined && igvRaw !== ''
        ? round2(parseSafeNumber(igvRaw, 0))
        : round2(importeTotal - subtotal);

    const parsedTc = parseSafeNumber(row.tipo_cambio, 0);
    const tipoCambio =
      moneda === 'PEN'
        ? 1
        : parsedTc > 0
        ? round3(parsedTc)
        : round3(fallbackUsdTc > 0 ? fallbackUsdTc : 1);

    const totalPen =
      row.total_pen !== undefined && row.total_pen !== ''
        ? round2(parseSafeNumber(row.total_pen, importeTotal * tipoCambio))
        : moneda === 'PEN'
        ? importeTotal
        : round2(importeTotal * tipoCambio);

    const igvPenRaw = row.igv_credito_fiscal_pen ?? row.igv_pen;
    const igvCreditoFiscalPen =
      igvPenRaw !== undefined && igvPenRaw !== ''
        ? round2(parseSafeNumber(igvPenRaw, igvCreditoFiscal * tipoCambio))
        : moneda === 'PEN'
        ? igvCreditoFiscal
        : round2(igvCreditoFiscal * tipoCambio);

    const montoPagado = Math.max(
      0,
      Math.min(importeTotal, round2(parseSafeNumber(row.monto_pagado, 0)))
    );

    result.push({
      id: row.id || `com_${Date.now()}_${index}`,
      serie_numero: serieNumero,
      fecha_emision: row.fecha_emision || '',
      ruc_proveedor: (row.ruc_proveedor || '').replace(/\D/g, ''),
      razon_social: row.razon_social || '',
      tipo_gasto: row.tipo_gasto || 'Varios',
      dias_credito: Math.max(0, Math.round(parseSafeNumber(row.dias_credito, 0))),
      fecha_vencimiento: row.fecha_vencimiento || row.fecha_emision || '',
      moneda,
      importe_total: importeTotal,
      subtotal,
      igv_credito_fiscal: igvCreditoFiscal,
      tipo_cambio: tipoCambio,
      total_pen: totalPen,
      igv_credito_fiscal_pen: igvCreditoFiscalPen,
      estado_pago: parseSafeEstado(row.estado_pago),
      monto_pagado: montoPagado,
      observaciones: row.observaciones || '',
    });
  });

  return result;
}
