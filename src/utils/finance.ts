import type {
  Compra,
  CompraCalculada,
  ComprasDashboardMetrics,
  DashboardCurrencyView,
  DashboardMetrics,
  EstadoFactura,
  Factura,
  FacturaCalculada,
  FacturaItem,
  FiltrosCompras,
  FiltrosFacturas,
  FiscalIgvComparison,
  Moneda,
  Pago,
  SemaforoEstado,
  TimelineGranularity,
  TimelinePoint,
} from '../types/models';

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Rounds a number safely to 2 decimal places avoiding IEEE-754 float drift.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Rounds exchange rate values safely to 3 decimal places (SUNAT TC format, e.g. 3.755).
 */
export function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Rounds unit prices safely up to 4 decimal places.
 */
export function round4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

/**
 * Computes Peru IGV (18%) breakdown from an IGV-inclusive total amount.
 * Guarantees subtotal + igv === importe_total to the exact cent.
 */
export function calculateIGVBreakdown(importeTotal: number): {
  importe_total: number;
  subtotal: number;
  igv: number;
} {
  const total = Math.max(0, round2(importeTotal));
  const subtotal = round2(total / 1.18);
  const igv = round2(total - subtotal);
  return { importe_total: total, subtotal, igv };
}

/**
 * Computes Op. Gravada (Subtotal), IGV (18%), and Total General from base unit-price line items.
 * Matches Peruvian B2B billing: line importe = round2(cantidad * precio_unitario),
 * subtotal = sum(importe), igv = round2(subtotal * 0.18), total = round2(subtotal + igv).
 */
export function calculateTotalsFromItems(
  items: ReadonlyArray<{ cantidad: number; precio_unitario: number }>
): {
  subtotal: number;
  igv: number;
  importe_total: number;
} {
  let subtotalCents = 0;
  for (const item of items) {
    const qty = Math.max(0, Number.isFinite(item.cantidad) ? item.cantidad : 0);
    const unit = Math.max(0, Number.isFinite(item.precio_unitario) ? item.precio_unitario : 0);
    const lineImporte = round2(qty * unit);
    subtotalCents += Math.round(lineImporte * 100);
  }
  const subtotal = subtotalCents / 100;
  const igv = round2(subtotal * 0.18);
  const importe_total = round2(subtotal + igv);
  return { subtotal, igv, importe_total };
}

/**
 * Computes PEN equivalents using the recorded exchange rate (TC).
 * For PEN operations, tipo_cambio is fixed at 1.000.
 */
export function computePenConversion(
  subtotal: number,
  igv: number,
  importeTotal: number,
  moneda: Moneda,
  tipoCambioInput: number
): {
  tipo_cambio: number;
  subtotal_pen: number;
  igv_pen: number;
  total_pen: number;
} {
  const tc = moneda === 'PEN' ? 1 : round3(tipoCambioInput > 0 ? tipoCambioInput : 1);
  if (moneda === 'PEN') {
    return {
      tipo_cambio: 1,
      subtotal_pen: round2(subtotal),
      igv_pen: round2(igv),
      total_pen: round2(importeTotal),
    };
  }
  const total_pen = round2(importeTotal * tc);
  const igv_pen = round2(igv * tc);
  const subtotal_pen = round2(subtotal * tc);
  return {
    tipo_cambio: tc,
    subtotal_pen,
    igv_pen,
    total_pen,
  };
}

/**
 * Returns today's calendar date in local timezone formatted as YYYY-MM-DD.
 */
export function getTodayISO(referenceDate: Date = new Date()): string {
  const year = referenceDate.getFullYear();
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const day = String(referenceDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns YYYY-MM for a given YYYY-MM-DD date string or today.
 */
export function getYearMonth(isoDate?: string): string {
  if (isoDate && isoDate.length >= 7) {
    return isoDate.slice(0, 7);
  }
  return getTodayISO().slice(0, 7);
}

/**
 * Parses a strict YYYY-MM-DD string into UTC epoch milliseconds (midnight UTC)
 * so calendar day arithmetic never drifts across timezones (e.g. America/Lima UTC-5).
 */
export function parseISODateToUTCMs(isoDate: string): number | null {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const verify = new Date(utcMs);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

/**
 * Adds a number of calendar days to a YYYY-MM-DD string without timezone drift.
 */
export function addDaysISO(isoDate: string, days: number): string {
  const baseMs = parseISODateToUTCMs(isoDate);
  if (baseMs === null) return isoDate;
  const wholeDays = Math.trunc(Number.isFinite(days) ? days : 0);
  const target = new Date(baseMs + wholeDays * MS_PER_DAY);
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, '0');
  const day = String(target.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Computes exact whole calendar days between two YYYY-MM-DD dates: (toISO - fromISO).
 * Positive means `toISO` is in the future relative to `fromISO`.
 */
export function diffDaysISO(fromISO: string, toISO: string): number {
  const fromMs = parseISODateToUTCMs(fromISO);
  const toMs = parseISODateToUTCMs(toISO);
  if (fromMs === null || toMs === null) return 0;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Formats YYYY-MM-DD into Peruvian DD/MM/YYYY display format.
 */
export function formatDatePE(isoDate: string): string {
  const match = ISO_DATE_RE.exec((isoDate || '').trim());
  if (!match) return isoDate || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Formats currency amounts cleanly for Peru: S/ 1,250.00 or US$ 1,250.00
 */
export function formatCurrency(amount: number, moneda: Moneda): string {
  const safe = round2(amount);
  const formatted = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return moneda === 'PEN' ? `S/ ${formatted}` : `US$ ${formatted}`;
}

/**
 * Formats exchange rate cleanly with 3 decimal places (e.g. 3.755).
 */
export function formatExchangeRate(tc: number): string {
  const safe = tc > 0 ? round3(tc) : 1;
  return safe.toFixed(3);
}

/**
 * Formats a YYYY-MM string as "Diciembre 2026" in Spanish.
 */
export function formatMonthLabel(yearMonth: string): string {
  if (!yearMonth || yearMonth === 'ALL') return 'Todo el historial';
  const [yStr, mStr] = yearMonth.split('-');
  const monthIdx = Number(mStr) - 1;
  const months = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  if (monthIdx < 0 || monthIdx > 11 || !yStr) return yearMonth;
  return `${months[monthIdx]} ${yStr}`;
}

function formatShortMonthLabel(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-');
  const monthIdx = Number(mStr) - 1;
  const shortMonths = [
    'Ene',
    'Feb',
    'Mar',
    'Abr',
    'May',
    'Jun',
    'Jul',
    'Ago',
    'Sep',
    'Oct',
    'Nov',
    'Dic',
  ];
  if (monthIdx < 0 || monthIdx > 11 || !yStr) return yearMonth;
  return `${shortMonths[monthIdx]} ${yStr.slice(2)}`;
}

/**
 * Returns the Monday (YYYY-MM-DD) of the ISO week containing `isoDate`.
 */
function getWeekStartISO(isoDate: string): string {
  const ms = parseISODateToUTCMs(isoDate);
  if (ms === null) return isoDate;
  const d = new Date(ms);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addDaysISO(isoDate, diffToMonday);
}

/**
 * Validates Peruvian RUC (11 digits).
 */
export function isValidRuc(ruc: string): boolean {
  const clean = ruc.trim();
  return /^\d{11}$/.test(clean);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now()}_${rand}`;
}

/**
 * Computes the canonical status, paid amount, remaining balance, PEN equivalents,
 * and traffic light indicator for a single invoice.
 */
export function computeFacturaCalculada(
  factura: Factura,
  pagosFactura: readonly Pago[],
  todayISO: string = getTodayISO(),
  itemsFactura: readonly FacturaItem[] = []
): FacturaCalculada {
  const tc = factura.moneda === 'PEN' ? 1 : factura.tipo_cambio > 0 ? round3(factura.tipo_cambio) : 1;
  const totalPen =
    factura.moneda === 'PEN'
      ? round2(factura.importe_total)
      : round2(factura.total_pen > 0 ? factura.total_pen : factura.importe_total * tc);
  const igvPen =
    factura.moneda === 'PEN'
      ? round2(factura.igv)
      : round2(factura.igv_pen > 0 ? factura.igv_pen : factura.igv * tc);

  const totalCents = Math.round(round2(factura.importe_total) * 100);
  const pagadoCents = pagosFactura.reduce(
    (acc, p) => acc + Math.round(round2(p.monto) * 100),
    0
  );
  const monto_pagado = pagadoCents / 100;
  const saldoCents = Math.max(0, totalCents - pagadoCents);
  const saldo_pendiente = saldoCents / 100;

  const monto_pagado_pen = factura.moneda === 'PEN' ? monto_pagado : round2(monto_pagado * tc);
  const saldo_pendiente_pen =
    saldoCents === 0
      ? 0
      : factura.moneda === 'PEN'
      ? saldo_pendiente
      : round2(saldo_pendiente * tc);

  const dias_diferencia = diffDaysISO(todayISO, factura.fecha_vencimiento);

  let estado: EstadoFactura;
  let semaforo: SemaforoEstado;
  let dias_atraso = 0;
  let por_vencer_pronto = false;

  if (saldoCents === 0 && totalCents > 0) {
    estado = 'Pagado';
    semaforo = 'pagado';
  } else if (dias_diferencia < 0) {
    estado = 'Vencido';
    semaforo = 'vencido';
    dias_atraso = Math.abs(dias_diferencia);
  } else if (pagadoCents > 0) {
    estado = 'Pago Parcial';
    semaforo = 'parcial';
    por_vencer_pronto = dias_diferencia <= 3;
  } else {
    estado = 'Pendiente';
    por_vencer_pronto = dias_diferencia <= 3;
    semaforo = por_vencer_pronto ? 'por_vencer' : 'pendiente';
  }

  const pagosOrdenados = [...pagosFactura].sort((a, b) =>
    b.fecha_pago.localeCompare(a.fecha_pago)
  );
  const itemsOrdenados = [...itemsFactura].sort((a, b) => a.orden - b.orden);

  return {
    ...factura,
    tipo_cambio: tc,
    total_pen: totalPen,
    igv_pen: igvPen,
    estado,
    estado_sunat: factura.estado_sunat || 'Borrador',
    monto_pagado,
    saldo_pendiente,
    monto_pagado_pen,
    saldo_pendiente_pen,
    dias_diferencia,
    dias_atraso,
    por_vencer_pronto,
    semaforo,
    pagos: pagosOrdenados,
    items: itemsOrdenados,
  };
}

/**
 * Enriches all invoices with calculated totals, PEN equivalents, payments, and line items.
 */
export function enrichFacturas(
  facturas: readonly Factura[],
  pagos: readonly Pago[],
  todayISO: string = getTodayISO(),
  facturaItems: readonly FacturaItem[] = []
): FacturaCalculada[] {
  const pagosByFactura = new Map<string, Pago[]>();
  for (const pago of pagos) {
    const existing = pagosByFactura.get(pago.id_factura);
    if (existing) existing.push(pago);
    else pagosByFactura.set(pago.id_factura, [pago]);
  }

  const itemsByFactura = new Map<string, FacturaItem[]>();
  for (const item of facturaItems) {
    const existing = itemsByFactura.get(item.id_factura);
    if (existing) existing.push(item);
    else itemsByFactura.set(item.id_factura, [item]);
  }

  return facturas
    .map((f) =>
      computeFacturaCalculada(
        f,
        pagosByFactura.get(f.id) ?? [],
        todayISO,
        itemsByFactura.get(f.id) ?? []
      )
    )
    .sort((a, b) => {
      const dateCmp = b.fecha_emision.localeCompare(a.fecha_emision);
      if (dateCmp !== 0) return dateCmp;
      return b.serie_numero.localeCompare(a.serie_numero);
    });
}

/**
 * Synchronizes persisted `estado` and PEN equivalent columns on raw Factura records before writing CSV.
 */
export function syncFacturasEstados(
  facturas: readonly Factura[],
  pagos: readonly Pago[],
  todayISO: string = getTodayISO()
): Factura[] {
  const pagosByFactura = new Map<string, Pago[]>();
  for (const pago of pagos) {
    const list = pagosByFactura.get(pago.id_factura) ?? [];
    list.push(pago);
    pagosByFactura.set(pago.id_factura, list);
  }

  return facturas.map((f) => {
    const calc = computeFacturaCalculada(f, pagosByFactura.get(f.id) ?? [], todayISO);
    if (
      calc.estado === f.estado &&
      calc.tipo_cambio === f.tipo_cambio &&
      calc.total_pen === f.total_pen &&
      calc.igv_pen === f.igv_pen &&
      calc.estado_sunat === f.estado_sunat
    ) {
      return f;
    }
    return {
      ...f,
      estado: calc.estado,
      estado_sunat: calc.estado_sunat,
      tipo_cambio: calc.tipo_cambio,
      total_pen: calc.total_pen,
      igv_pen: calc.igv_pen,
    };
  });
}

/**
 * Filters enriched invoices by status (including 'vencidas_por_vencer'), client RUC,
 * currency, emission date range, and search query.
 */
export function filterFacturas(
  facturas: readonly FacturaCalculada[],
  filtros: FiltrosFacturas
): FacturaCalculada[] {
  const query = filtros.busqueda.trim().toLowerCase();

  return facturas.filter((f) => {
    if (filtros.estado === 'vencidas' && f.estado !== 'Vencido') return false;
    if (
      filtros.estado === 'vencidas_por_vencer' &&
      !(f.estado === 'Vencido' || (f.saldo_pendiente > 0 && f.por_vencer_pronto))
    ) {
      return false;
    }
    if (filtros.estado === 'pagadas' && f.estado !== 'Pagado') return false;
    if (filtros.estado === 'parcial' && !(f.monto_pagado > 0 && f.saldo_pendiente > 0)) {
      return false;
    }
    if (filtros.estado === 'por_cobrar' && f.saldo_pendiente <= 0) return false;

    if (filtros.clienteRuc && f.ruc_cliente !== filtros.clienteRuc) return false;
    if (filtros.moneda !== 'TODAS' && f.moneda !== filtros.moneda) return false;

    if (filtros.fechaDesde && f.fecha_emision < filtros.fechaDesde) return false;
    if (filtros.fechaHasta && f.fecha_emision > filtros.fechaHasta) return false;

    if (query) {
      const itemsText = f.items.map((it) => it.descripcion).join(' ');
      const haystack =
        `${f.serie_numero} ${f.ruc_cliente} ${f.razon_social} ${f.observaciones} ${itemsText}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

/**
 * Computes Dashboard KPI metrics.
 * - view === 'CONSOLIDADO_PEN': sums PEN operations + USD operations converted at each
 *   invoice's recorded `tipo_cambio` (SUNAT consolidated Soles reporting).
 * - view === 'PEN' or 'USD': strictly filters to that currency without conversion.
 */
export function computeDashboardMetrics(
  facturas: readonly FacturaCalculada[],
  pagos: readonly Pago[],
  view: DashboardCurrencyView,
  selectedMonth: string, // 'YYYY-MM' or 'ALL'
  todayISO: string = getTodayISO()
): DashboardMetrics {
  const isConsolidated = view === 'CONSOLIDADO_PEN';
  const displayMoneda: Moneda = view === 'USD' ? 'USD' : 'PEN';

  const facturasScope = isConsolidated
    ? facturas
    : facturas.filter((f) => f.moneda === displayMoneda);

  const tcByFacturaId = new Map<string, number>();
  for (const f of facturas) {
    tcByFacturaId.set(f.id, f.moneda === 'PEN' ? 1 : f.tipo_cambio > 0 ? f.tipo_cambio : 1);
  }

  const pagosScope = isConsolidated
    ? pagos
    : pagos.filter((p) => p.moneda === displayMoneda);

  const facturasMes =
    selectedMonth === 'ALL'
      ? facturasScope
      : facturasScope.filter((f) => f.fecha_emision.startsWith(selectedMonth));

  const pagosPeriodo =
    selectedMonth === 'ALL'
      ? pagosScope
      : pagosScope.filter((p) => p.fecha_pago.startsWith(selectedMonth));

  let totalFacturadoCents = 0;
  let igvVentasMesPENCents = 0;
  for (const f of facturasMes) {
    const val = isConsolidated ? f.total_pen : f.importe_total;
    totalFacturadoCents += Math.round(round2(val) * 100);
  }

  // IGV Ventas consolidated in PEN (SUNAT) for the selected month regardless of view
  const allFacturasMes =
    selectedMonth === 'ALL'
      ? facturas
      : facturas.filter((f) => f.fecha_emision.startsWith(selectedMonth));
  for (const f of allFacturasMes) {
    igvVentasMesPENCents += Math.round(round2(f.igv_pen) * 100);
  }

  let totalCobradoCents = 0;
  for (const p of pagosPeriodo) {
    const tc = p.moneda === 'PEN' ? 1 : tcByFacturaId.get(p.id_factura) ?? 1;
    const val = isConsolidated ? round2(p.monto * tc) : p.monto;
    totalCobradoCents += Math.round(round2(val) * 100);
  }

  let porCobrarEnPlazoCents = 0;
  let cantidadPorCobrarEnPlazo = 0;
  let vencidoCents = 0;
  let cantidadVencidas = 0;
  let facturasPorVencerPronto = 0;
  const rucsVencidos = new Set<string>();

  for (const f of facturasScope) {
    const saldoVal = isConsolidated ? f.saldo_pendiente_pen : f.saldo_pendiente;
    const saldoCents = Math.round(round2(saldoVal) * 100);
    if (saldoCents <= 0) continue;

    const dias = diffDaysISO(todayISO, f.fecha_vencimiento);
    if (dias < 0) {
      vencidoCents += saldoCents;
      cantidadVencidas++;
      rucsVencidos.add(f.ruc_cliente || f.razon_social);
    } else {
      porCobrarEnPlazoCents += saldoCents;
      cantidadPorCobrarEnPlazo++;
      if (dias <= 3) {
        facturasPorVencerPronto++;
      }
    }
  }

  return {
    view,
    displayMoneda,
    totalFacturadoMes: totalFacturadoCents / 100,
    cantidadFacturasMes: facturasMes.length,
    totalCobrado: totalCobradoCents / 100,
    cantidadPagosPeriodo: pagosPeriodo.length,
    totalPorCobrarEnPlazo: porCobrarEnPlazoCents / 100,
    cantidadPorCobrarEnPlazo,
    totalVencido: vencidoCents / 100,
    cantidadVencidas,
    clientesConDeudaVencida: rucsVencidos.size,
    facturasPorVencerPronto,
    igvVentasMesPEN: igvVentasMesPENCents / 100,
  };
}

/**
 * Extracts distinct YYYY-MM months present in invoices/payments/purchases plus current month.
 */
export function getAvailableMonths(
  facturas: readonly Factura[],
  pagos: readonly Pago[],
  todayISO: string = getTodayISO(),
  compras: readonly Compra[] = []
): string[] {
  const months = new Set<string>([todayISO.slice(0, 7)]);
  for (const f of facturas) {
    if (f.fecha_emision && f.fecha_emision.length >= 7) {
      months.add(f.fecha_emision.slice(0, 7));
    }
  }
  for (const p of pagos) {
    if (p.fecha_pago && p.fecha_pago.length >= 7) {
      months.add(p.fecha_pago.slice(0, 7));
    }
  }
  for (const c of compras) {
    if (c.fecha_emision && c.fecha_emision.length >= 7) {
      months.add(c.fecha_emision.slice(0, 7));
    }
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

/**
 * Computes canonical payment status, remaining balance, and PEN equivalents for a purchase.
 */
export function computeCompraCalculada(
  compra: Compra,
  todayISO: string = getTodayISO()
): CompraCalculada {
  const tc = compra.moneda === 'PEN' ? 1 : compra.tipo_cambio > 0 ? round3(compra.tipo_cambio) : 1;
  const totalPen =
    compra.moneda === 'PEN'
      ? round2(compra.importe_total)
      : round2(compra.total_pen > 0 ? compra.total_pen : compra.importe_total * tc);
  const igvPen =
    compra.moneda === 'PEN'
      ? round2(compra.igv_credito_fiscal)
      : round2(
          compra.igv_credito_fiscal_pen > 0
            ? compra.igv_credito_fiscal_pen
            : compra.igv_credito_fiscal * tc
        );
  const subtotalPen =
    compra.moneda === 'PEN' ? round2(compra.subtotal) : round2(compra.subtotal * tc);

  const totalCents = Math.round(round2(compra.importe_total) * 100);
  const pagadoCents = Math.min(
    totalCents,
    Math.max(0, Math.round(round2(compra.monto_pagado) * 100))
  );
  const monto_pagado = pagadoCents / 100;
  const saldoCents = Math.max(0, totalCents - pagadoCents);
  const saldo_pendiente = saldoCents / 100;
  const saldo_pendiente_pen =
    saldoCents === 0
      ? 0
      : compra.moneda === 'PEN'
      ? saldo_pendiente
      : round2(saldo_pendiente * tc);

  const dias_diferencia = diffDaysISO(todayISO, compra.fecha_vencimiento);

  let estado_pago: EstadoFactura;
  let semaforo: SemaforoEstado;
  let dias_atraso = 0;
  let por_vencer_pronto = false;

  if (saldoCents === 0 && totalCents > 0) {
    estado_pago = 'Pagado';
    semaforo = 'pagado';
  } else if (dias_diferencia < 0) {
    estado_pago = 'Vencido';
    semaforo = 'vencido';
    dias_atraso = Math.abs(dias_diferencia);
  } else if (pagadoCents > 0) {
    estado_pago = 'Pago Parcial';
    semaforo = 'parcial';
    por_vencer_pronto = dias_diferencia <= 3;
  } else {
    estado_pago = 'Pendiente';
    por_vencer_pronto = dias_diferencia <= 3;
    semaforo = por_vencer_pronto ? 'por_vencer' : 'pendiente';
  }

  return {
    ...compra,
    tipo_cambio: tc,
    total_pen: totalPen,
    igv_credito_fiscal_pen: igvPen,
    subtotal_pen: subtotalPen,
    monto_pagado,
    estado_pago,
    saldo_pendiente,
    saldo_pendiente_pen,
    dias_diferencia,
    dias_atraso,
    por_vencer_pronto,
    semaforo,
  };
}

export function enrichCompras(
  compras: readonly Compra[],
  todayISO: string = getTodayISO()
): CompraCalculada[] {
  return compras
    .map((c) => computeCompraCalculada(c, todayISO))
    .sort((a, b) => {
      const dateCmp = b.fecha_emision.localeCompare(a.fecha_emision);
      if (dateCmp !== 0) return dateCmp;
      return b.serie_numero.localeCompare(a.serie_numero);
    });
}

export function syncComprasEstados(
  compras: readonly Compra[],
  todayISO: string = getTodayISO()
): Compra[] {
  return compras.map((c) => {
    const calc = computeCompraCalculada(c, todayISO);
    if (
      calc.estado_pago === c.estado_pago &&
      calc.monto_pagado === c.monto_pagado &&
      calc.tipo_cambio === c.tipo_cambio &&
      calc.total_pen === c.total_pen &&
      calc.igv_credito_fiscal_pen === c.igv_credito_fiscal_pen
    ) {
      return c;
    }
    return {
      ...c,
      estado_pago: calc.estado_pago,
      monto_pagado: calc.monto_pagado,
      tipo_cambio: calc.tipo_cambio,
      total_pen: calc.total_pen,
      igv_credito_fiscal_pen: calc.igv_credito_fiscal_pen,
    };
  });
}

export function filterCompras(
  compras: readonly CompraCalculada[],
  filtros: FiltrosCompras
): CompraCalculada[] {
  const query = filtros.busqueda.trim().toLowerCase();

  return compras.filter((c) => {
    if (filtros.estado === 'vencidas' && c.estado_pago !== 'Vencido') return false;
    if (filtros.estado === 'pagadas' && c.estado_pago !== 'Pagado') return false;
    if (filtros.estado === 'parcial' && !(c.monto_pagado > 0 && c.saldo_pendiente > 0)) {
      return false;
    }
    if (filtros.estado === 'por_pagar' && c.saldo_pendiente <= 0) return false;

    if (filtros.proveedorRuc && c.ruc_proveedor !== filtros.proveedorRuc) return false;
    if (filtros.tipoGasto && c.tipo_gasto !== filtros.tipoGasto) return false;
    if (filtros.moneda !== 'TODAS' && c.moneda !== filtros.moneda) return false;

    if (filtros.fechaDesde && c.fecha_emision < filtros.fechaDesde) return false;
    if (filtros.fechaHasta && c.fecha_emision > filtros.fechaHasta) return false;

    if (query) {
      const haystack =
        `${c.serie_numero} ${c.ruc_proveedor} ${c.razon_social} ${c.tipo_gasto} ${c.observaciones}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });
}

/**
 * Computes Dashboard purchase & IGV Crédito Fiscal metrics consolidated in PEN (PEN + USD * TC)
 * or strictly filtered by currency.
 */
export function computeComprasDashboardMetrics(
  compras: readonly CompraCalculada[],
  view: DashboardCurrencyView,
  selectedMonth: string,
  todayISO: string = getTodayISO()
): ComprasDashboardMetrics {
  const isConsolidated = view === 'CONSOLIDADO_PEN';
  const displayMoneda: Moneda = view === 'USD' ? 'USD' : 'PEN';

  const comprasScope = isConsolidated
    ? compras
    : compras.filter((c) => c.moneda === displayMoneda);

  const comprasMes =
    selectedMonth === 'ALL'
      ? comprasScope
      : comprasScope.filter((c) => c.fecha_emision.startsWith(selectedMonth));

  // SUNAT IGV Crédito Fiscal always consolidates PEN + USD converted at TC for the selected period
  const allComprasMes =
    selectedMonth === 'ALL'
      ? compras
      : compras.filter((c) => c.fecha_emision.startsWith(selectedMonth));

  let totalComprasMesCents = 0;
  for (const c of comprasMes) {
    const val = isConsolidated ? c.total_pen : c.importe_total;
    totalComprasMesCents += Math.round(round2(val) * 100);
  }

  let subtotalComprasMesPENCents = 0;
  let igvCreditoFiscalMesPENCents = 0;
  for (const c of allComprasMes) {
    subtotalComprasMesPENCents += Math.round(round2(c.subtotal_pen) * 100);
    igvCreditoFiscalMesPENCents += Math.round(round2(c.igv_credito_fiscal_pen) * 100);
  }

  let totalPorPagarCents = 0;
  let cantidadPorPagar = 0;
  let totalPorPagarVencidoCents = 0;
  let cantidadPorPagarVencidas = 0;

  for (const c of comprasScope) {
    const saldoVal = isConsolidated ? c.saldo_pendiente_pen : c.saldo_pendiente;
    const saldoCents = Math.round(round2(saldoVal) * 100);
    if (saldoCents <= 0) continue;

    totalPorPagarCents += saldoCents;
    cantidadPorPagar++;
    if (diffDaysISO(todayISO, c.fecha_vencimiento) < 0) {
      totalPorPagarVencidoCents += saldoCents;
      cantidadPorPagarVencidas++;
    }
  }

  return {
    view,
    displayMoneda,
    totalComprasMes: totalComprasMesCents / 100,
    subtotalComprasMesPEN: subtotalComprasMesPENCents / 100,
    cantidadComprasMes: comprasMes.length,
    igvCreditoFiscalMesPEN: igvCreditoFiscalMesPENCents / 100,
    cantidadComprasMesTotal: allComprasMes.length,
    totalPorPagar: totalPorPagarCents / 100,
    cantidadPorPagar,
    totalPorPagarVencido: totalPorPagarVencidoCents / 100,
    cantidadPorPagarVencidas,
  };
}

/**
 * Computes monthly SUNAT Fiscal Credit comparison in PEN (consolidated PEN + USD * TC):
 * IGV Ventas - IGV Compras = IGV estimado a pagar (>0) o Saldo a favor (<=0).
 */
export function computeFiscalIgvComparison(
  facturas: readonly FacturaCalculada[],
  compras: readonly CompraCalculada[],
  selectedMonth: string // 'YYYY-MM' or 'ALL'
): FiscalIgvComparison {
  const ventasPeriodo =
    selectedMonth === 'ALL'
      ? facturas
      : facturas.filter((f) => f.fecha_emision.startsWith(selectedMonth));

  const comprasPeriodo =
    selectedMonth === 'ALL'
      ? compras
      : compras.filter((c) => c.fecha_emision.startsWith(selectedMonth));

  let subtotalComprasPENCents = 0;
  let igvComprasPENCents = 0;
  for (const c of comprasPeriodo) {
    subtotalComprasPENCents += Math.round(round2(c.subtotal_pen) * 100);
    igvComprasPENCents += Math.round(round2(c.igv_credito_fiscal_pen) * 100);
  }

  let igvVentasPENCents = 0;
  for (const f of ventasPeriodo) {
    igvVentasPENCents += Math.round(round2(f.igv_pen) * 100);
  }

  const igvVentasPEN = igvVentasPENCents / 100;
  const igvComprasPEN = igvComprasPENCents / 100;
  const igvNetoPEN = round2(igvVentasPEN - igvComprasPEN);

  return {
    period: selectedMonth,
    subtotalComprasPEN: subtotalComprasPENCents / 100,
    igvVentasPEN,
    igvComprasPEN,
    igvNetoPEN,
    cantidadVentas: ventasPeriodo.length,
    cantidadCompras: comprasPeriodo.length,
  };
}

/**
 * Builds chronological monthly or weekly buckets for the Collections Timeline chart
 * separating Cobrado (payments received), Por Cobrar (in-term balances by due date),
 * and Vencido (overdue balances by due date).
 */
export function buildCollectionsTimeline(
  facturas: readonly FacturaCalculada[],
  pagos: readonly Pago[],
  view: DashboardCurrencyView,
  granularity: TimelineGranularity,
  todayISO: string = getTodayISO()
): TimelinePoint[] {
  const isConsolidated = view === 'CONSOLIDADO_PEN';
  const displayMoneda: Moneda = view === 'USD' ? 'USD' : 'PEN';

  const facturasScope = isConsolidated
    ? facturas
    : facturas.filter((f) => f.moneda === displayMoneda);

  const tcByFacturaId = new Map<string, number>();
  for (const f of facturas) {
    tcByFacturaId.set(f.id, f.moneda === 'PEN' ? 1 : f.tipo_cambio > 0 ? f.tipo_cambio : 1);
  }

  const pagosScope = isConsolidated
    ? pagos
    : pagos.filter((p) => p.moneda === displayMoneda);

  const bucketMap = new Map<string, { cobrado: number; porCobrar: number; vencido: number }>();

  const toBucketKey = (isoDate: string): string => {
    if (!isoDate || isoDate.length < 10) return todayISO.slice(0, 7);
    return granularity === 'mensual' ? isoDate.slice(0, 7) : getWeekStartISO(isoDate);
  };

  const ensureBucket = (key: string) => {
    let entry = bucketMap.get(key);
    if (!entry) {
      entry = { cobrado: 0, porCobrar: 0, vencido: 0 };
      bucketMap.set(key, entry);
    }
    return entry;
  };

  // Seed a sensible baseline window so the chart always reads cleanly chronologically
  if (granularity === 'mensual') {
    const curYear = Number(todayISO.slice(0, 4));
    const curMonth = Number(todayISO.slice(5, 7));
    for (let offset = -2; offset <= 1; offset++) {
      const d = new Date(Date.UTC(curYear, curMonth - 1 + offset, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      ensureBucket(key);
    }
  } else {
    const thisWeekStart = getWeekStartISO(todayISO);
    for (let offset = -4; offset <= 3; offset++) {
      ensureBucket(addDaysISO(thisWeekStart, offset * 7));
    }
  }

  // 1. Cobrado: grouped by fecha_pago
  for (const p of pagosScope) {
    if (!p.fecha_pago) continue;
    const key = toBucketKey(p.fecha_pago);
    const tc = p.moneda === 'PEN' ? 1 : tcByFacturaId.get(p.id_factura) ?? 1;
    const amount = isConsolidated ? round2(p.monto * tc) : round2(p.monto);
    ensureBucket(key).cobrado += Math.round(amount * 100);
  }

  // 2. Por Cobrar & Vencido: grouped by fecha_vencimiento
  for (const f of facturasScope) {
    const saldoVal = isConsolidated ? f.saldo_pendiente_pen : f.saldo_pendiente;
    const saldoCents = Math.round(round2(saldoVal) * 100);
    if (saldoCents <= 0) continue;

    const key = toBucketKey(f.fecha_vencimiento || f.fecha_emision);
    const bucket = ensureBucket(key);
    if (f.estado === 'Vencido') {
      bucket.vencido += saldoCents;
    } else {
      bucket.porCobrar += saldoCents;
    }
  }

  const sortedKeys = Array.from(bucketMap.keys()).sort((a, b) => a.localeCompare(b));
  // Limit weekly view to 10 relevant buckets around activity so axis labels stay crisp
  const trimmedKeys =
    granularity === 'semanal' && sortedKeys.length > 10
      ? sortedKeys.slice(sortedKeys.length - 10)
      : sortedKeys;

  return trimmedKeys.map((bucketKey) => {
    const vals = bucketMap.get(bucketKey)!;
    const label =
      granularity === 'mensual'
        ? formatShortMonthLabel(bucketKey)
        : `Sem ${bucketKey.slice(8, 10)}/${bucketKey.slice(5, 7)}`;
    return {
      bucketKey,
      label,
      cobrado: vals.cobrado / 100,
      porCobrar: vals.porCobrar / 100,
      vencido: vals.vencido / 100,
    };
  });
}
