import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CreditCard,
  Plus,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  CompraCalculada,
  DashboardCurrencyView,
  FacturaCalculada,
  FiltroEstadoFactura,
  Pago,
  TimelineGranularity,
} from '../types/models';
import {
  buildCollectionsTimeline,
  computeComprasDashboardMetrics,
  computeDashboardMetrics,
  computeFiscalIgvComparison,
  formatCurrency,
  formatDatePE,
  formatExchangeRate,
  formatMonthLabel,
  getAvailableMonths,
  getTodayISO,
} from '../utils/finance';

interface DashboardViewProps {
  facturas: readonly FacturaCalculada[];
  pagos: readonly Pago[];
  compras: readonly CompraCalculada[];
  onOpenPaymentModal: (factura: FacturaCalculada) => void;
  onGoToInvoicesWithFilter: (
    estado: Extract<
      FiltroEstadoFactura,
      'vencidas' | 'vencidas_por_vencer' | 'por_cobrar' | 'todas'
    >
  ) => void;
  onGoToCompras: () => void;
  onCreateInvoice: () => void;
}

const CURRENCY_VIEWS: ReadonlyArray<{ id: DashboardCurrencyView; label: string }> = [
  { id: 'CONSOLIDADO_PEN', label: 'Consolidado S/' },
  { id: 'PEN', label: 'Solo Soles (S/)' },
  { id: 'USD', label: 'Solo Dólares (US$)' },
];

export function DashboardView({
  facturas,
  pagos,
  compras,
  onOpenPaymentModal,
  onGoToInvoicesWithFilter,
  onGoToCompras,
  onCreateInvoice,
}: DashboardViewProps) {
  const todayISO = getTodayISO();
  const [currencyView, setCurrencyView] = useState<DashboardCurrencyView>('CONSOLIDADO_PEN');
  const [selectedMonth, setSelectedMonth] = useState<string>(todayISO.slice(0, 7));
  const [granularity, setGranularity] = useState<TimelineGranularity>('mensual');

  const availableMonths = useMemo(
    () => getAvailableMonths(facturas, pagos, todayISO, compras),
    [facturas, pagos, todayISO, compras]
  );

  const metrics = useMemo(
    () => computeDashboardMetrics(facturas, pagos, currencyView, selectedMonth, todayISO),
    [facturas, pagos, currencyView, selectedMonth, todayISO]
  );

  const comprasMetrics = useMemo(
    () => computeComprasDashboardMetrics(compras, currencyView, selectedMonth, todayISO),
    [compras, currencyView, selectedMonth, todayISO]
  );

  const fiscalComparison = useMemo(
    () => computeFiscalIgvComparison(facturas, compras, selectedMonth),
    [facturas, compras, selectedMonth]
  );

  const timelineData = useMemo(
    () => buildCollectionsTimeline(facturas, pagos, currencyView, granularity, todayISO),
    [facturas, pagos, currencyView, granularity, todayISO]
  );

  const displayMoneda = metrics.displayMoneda;

  const overdueList = useMemo(
    () =>
      facturas
        .filter(
          (f) =>
            (currencyView === 'CONSOLIDADO_PEN' || f.moneda === displayMoneda) &&
            f.estado === 'Vencido'
        )
        .sort((a, b) => b.dias_atraso - a.dias_atraso),
    [facturas, currencyView, displayMoneda]
  );

  const upcomingList = useMemo(
    () =>
      facturas
        .filter(
          (f) =>
            (currencyView === 'CONSOLIDADO_PEN' || f.moneda === displayMoneda) &&
            f.saldo_pendiente > 0 &&
            f.dias_diferencia >= 0 &&
            f.dias_diferencia <= 15
        )
        .sort((a, b) => a.dias_diferencia - b.dias_diferencia),
    [facturas, currencyView, displayMoneda]
  );

  const viewLabelShort =
    currencyView === 'CONSOLIDADO_PEN'
      ? 'Consolidado S/'
      : currencyView === 'PEN'
      ? 'PEN'
      : 'USD';

  return (
    <div className="space-y-6">
      {/* Toolbar: Currency Switch + Period Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-sm text-slate-600">
            Corte al{' '}
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {formatDatePE(todayISO)}
            </span>
            {' · '}
            Periodo:{' '}
            <span className="font-medium text-slate-900">
              {formatMonthLabel(selectedMonth)}
            </span>
            {currencyView === 'CONSOLIDADO_PEN' && (
              <span className="text-xs text-slate-500">
                {' '}
                (PEN + USD convertido según TC de cada factura)
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Currency View Segmented Control */}
          <div
            role="group"
            aria-label="Filtrar resumen por moneda"
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg"
          >
            {CURRENCY_VIEWS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={currencyView === opt.id}
                onClick={() => setCurrencyView(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  currencyView === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="sr-only" htmlFor="dashboard-month-select">
            Seleccionar periodo mensual
          </label>
          <select
            id="dashboard-month-select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-2 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="ALL">Todo el historial</option>
            {availableMonths.map((ym) => (
              <option key={ym} value={ym}>
                {formatMonthLabel(ym)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Primary KPI Grid (5 cards — Total Vencido is interactive button!) */}
      <section
        aria-label="Indicadores principales"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4"
      >
        {/* 1. Total Facturado en el mes */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">
            {selectedMonth === 'ALL' ? 'Total Facturado' : 'Facturado en el mes'}
          </span>
          <div>
            <p className="text-xl xl:text-[22px] font-bold text-slate-900 font-mono tabular-nums tracking-tight">
              {formatCurrency(metrics.totalFacturadoMes, displayMoneda)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {metrics.cantidadFacturasMes}{' '}
              {metrics.cantidadFacturasMes === 1 ? 'factura emitida' : 'facturas emitidas'}
            </p>
          </div>
        </div>

        {/* 2. Total Cobrado */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">
            {selectedMonth === 'ALL' ? 'Total Cobrado' : 'Cobrado en el mes'}
          </span>
          <div>
            <p className="text-xl xl:text-[22px] font-bold text-emerald-700 font-mono tabular-nums tracking-tight">
              {formatCurrency(metrics.totalCobrado, displayMoneda)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {metrics.cantidadPagosPeriodo}{' '}
              {metrics.cantidadPagosPeriodo === 1 ? 'abono registrado' : 'abonos registrados'}
            </p>
          </div>
        </div>

        {/* 3. Total Por Cobrar (Pendiente dentro de plazo) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500">Por Cobrar (En plazo)</span>
          <div>
            <p className="text-xl xl:text-[22px] font-bold text-blue-700 font-mono tabular-nums tracking-tight">
              {formatCurrency(metrics.totalPorCobrarEnPlazo, displayMoneda)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {metrics.cantidadPorCobrarEnPlazo}{' '}
              {metrics.cantidadPorCobrarEnPlazo === 1
                ? 'documento vigente'
                : 'documentos vigentes'}
              {metrics.facturasPorVencerPronto > 0 && (
                <span className="text-amber-700 font-medium">
                  {' · '}
                  {metrics.facturasPorVencerPronto} por vencer
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 4. Total Vencido — Interactive Clickable Card */}
        <button
          type="button"
          data-testid="kpi-total-vencido"
          onClick={() => onGoToInvoicesWithFilter('vencidas_por_vencer')}
          className={`text-left rounded-xl p-5 border flex flex-col justify-between gap-3 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-red-500 ${
            metrics.totalVencido > 0
              ? 'bg-red-50/80 border-red-200 hover:bg-red-50 hover:border-red-300 hover:shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span
              className={`text-xs font-semibold ${
                metrics.totalVencido > 0 ? 'text-red-700' : 'text-slate-600'
              }`}
            >
              Total Vencido
            </span>
            {metrics.totalVencido > 0 ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            )}
          </div>
          <div>
            <p
              className={`text-xl xl:text-[22px] font-bold font-mono tabular-nums tracking-tight ${
                metrics.totalVencido > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatCurrency(metrics.totalVencido, displayMoneda)}
            </p>
            <p
              className={`text-xs mt-1 tabular-nums flex items-center justify-between gap-1 ${
                metrics.totalVencido > 0 ? 'text-red-700 font-medium' : 'text-slate-500'
              }`}
            >
              <span>
                {metrics.cantidadVencidas === 0
                  ? 'Sin vencidas'
                  : `${metrics.cantidadVencidas} ${
                      metrics.cantidadVencidas === 1 ? 'vencida' : 'vencidas'
                    }`}
              </span>
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold underline decoration-red-300 underline-offset-2">
                Revisar
                <ArrowRight className="w-3 h-3" />
              </span>
            </p>
          </div>
        </button>

        {/* 5. Clientes con deuda vencida */}
        <div
          className={`rounded-xl p-5 border flex flex-col justify-between gap-3 ${
            metrics.clientesConDeudaVencida > 0
              ? 'bg-red-50/40 border-red-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <span
            className={`text-xs font-medium ${
              metrics.clientesConDeudaVencida > 0 ? 'text-red-700' : 'text-slate-500'
            }`}
          >
            Clientes con deuda vencida
          </span>
          <div>
            <p
              className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                metrics.clientesConDeudaVencida > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {metrics.clientesConDeudaVencida}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {metrics.clientesConDeudaVencida > 0
                ? 'Requieren gestión de cobranza'
                : `Cartera al día (${viewLabelShort})`}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Collections Timeline Chart (Mensual / Semanal) */}
      <section
        aria-label="Evolución de cobranzas en el tiempo"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-slate-600" />
              <span>Línea de tiempo de cobranzas ({viewLabelShort})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cobrado según fecha de abono; Por Cobrar y Vencido distribuidos por fecha de vencimiento.
            </p>
          </div>

          <div
            role="group"
            aria-label="Granularidad del gráfico de cobranzas"
            className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto"
          >
            <button
              type="button"
              aria-pressed={granularity === 'mensual'}
              onClick={() => setGranularity('mensual')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                granularity === 'mensual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              aria-pressed={granularity === 'semanal'}
              onClick={() => setGranularity('semanal')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                granularity === 'semanal'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semanal
            </button>
          </div>
        </div>

        <div className="w-full h-64" data-testid="collections-timeline-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={timelineData}
              margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
              barGap={4}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={false}
                tickLine={false}
                width={76}
                tickFormatter={(val: number) => {
                  const prefix = displayMoneda === 'PEN' ? 'S/' : 'US$';
                  if (val >= 1000) return `${prefix} ${(val / 1000).toFixed(1)}k`;
                  return `${prefix} ${val}`;
                }}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#cbd5e1',
                  borderRadius: '8px',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                }}
                formatter={(value: unknown, name: unknown) => [
                  formatCurrency(typeof value === 'number' ? value : Number(value) || 0, displayMoneda),
                  String(name),
                ]}
              />
              <Legend
                iconType="square"
                wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
              />
              <Bar
                dataKey="cobrado"
                name="Cobrado"
                fill="#059669"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                isAnimationActive={false}
              />
              <Bar
                dataKey="porCobrar"
                name="Por Cobrar"
                fill="#2563eb"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                isAnimationActive={false}
              />
              <Bar
                dataKey="vencido"
                name="Vencido"
                fill="#dc2626"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Purchases, IGV Crédito Fiscal & SUNAT IGV Comparison Card */}
      <section
        aria-label="Resumen de compras, IGV crédito fiscal y comparativo IGV"
        className="bg-white border border-slate-200 rounded-xl p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Compras, IGV Crédito Fiscal y Balance Tributario (SUNAT)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Crédito fiscal consolidado en Soles (PEN + USD al TC) · {formatMonthLabel(selectedMonth)}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToCompras}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            <span>Ir a Compras / Crédito Fiscal</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4">
          <div>
            <span className="text-xs font-medium text-slate-500 block">
              {selectedMonth === 'ALL'
                ? `Total Compras (${viewLabelShort})`
                : `Compras del mes (${viewLabelShort})`}
            </span>
            <p className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatCurrency(comprasMetrics.totalComprasMes, displayMoneda)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {comprasMetrics.cantidadComprasMes}{' '}
              {comprasMetrics.cantidadComprasMes === 1 ? 'comprobante' : 'comprobantes'}
            </p>
          </div>

          <div className="sm:border-l sm:border-slate-100 sm:pl-5">
            <span className="text-xs font-medium text-slate-500 block">
              IGV Crédito Fiscal (Consolidado S/)
            </span>
            <p className="text-lg font-bold text-blue-700 font-mono tabular-nums mt-1">
              {formatCurrency(comprasMetrics.igvCreditoFiscalMesPEN, 'PEN')}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Base: {formatCurrency(comprasMetrics.subtotalComprasMesPEN, 'PEN')}
            </p>
          </div>

          <div className="lg:border-l lg:border-slate-100 lg:pl-5">
            <span className="text-xs font-medium text-slate-500 block">
              {fiscalComparison.igvNetoPEN > 0
                ? 'IGV estimado a pagar (S/)'
                : 'Saldo a favor IGV (S/)'}
            </span>
            <p
              className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                fiscalComparison.igvNetoPEN > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {formatCurrency(Math.abs(fiscalComparison.igvNetoPEN), 'PEN')}
            </p>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
              Ventas {formatCurrency(fiscalComparison.igvVentasPEN, 'PEN')} − Compras{' '}
              {formatCurrency(fiscalComparison.igvComprasPEN, 'PEN')}
            </p>
          </div>

          <div className="sm:border-l sm:border-slate-100 sm:pl-5">
            <span className="text-xs font-medium text-slate-500 block">
              Por Pagar a proveedores ({viewLabelShort})
            </span>
            <p
              className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                comprasMetrics.totalPorPagarVencido > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {formatCurrency(comprasMetrics.totalPorPagar, displayMoneda)}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {comprasMetrics.cantidadPorPagar === 0
                ? 'Sin pendientes'
                : `${comprasMetrics.cantidadPorPagar} pendiente(s)`}
              {comprasMetrics.cantidadPorPagarVencidas > 0 && (
                <span className="text-red-700 font-medium">
                  {' · '}
                  {comprasMetrics.cantidadPorPagarVencidas} vencida(s)
                </span>
              )}
            </p>
          </div>
        </div>
      </section>

      {/* Empty State when no invoices at all */}
      {facturas.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Aún no hay facturas registradas
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Registra tu primera factura o carga los datos de prueba desde la pestaña de Configuración para explorar el tablero de cobranzas.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onCreateInvoice}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar primera factura</span>
            </button>
          </div>
        </div>
      ) : (
        /* Actionable Priority Tables: Overdue & Upcoming Due */
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Overdue Priority Panel */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Cobranzas vencidas ({viewLabelShort})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ordenadas por mayor antigüedad de atraso
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoToInvoicesWithFilter('vencidas')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap cursor-pointer"
              >
                <span>Ver todas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {overdueList.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No tienes facturas vencidas en esta vista.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {overdueList.slice(0, 6).map((f) => (
                  <div
                    key={f.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {f.serie_numero}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-medium text-slate-800 truncate">
                          {f.razon_social}
                        </span>
                      </div>
                      <p className="text-xs text-red-700 font-medium mt-0.5 tabular-nums">
                        Vencida hace {f.dias_atraso}{' '}
                        {f.dias_atraso === 1 ? 'día' : 'días'} · Venció el{' '}
                        {formatDatePE(f.fecha_vencimiento)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-red-700">
                          {formatCurrency(f.saldo_pendiente, f.moneda)}
                        </p>
                        {f.moneda === 'USD' && (
                          <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                            {formatCurrency(f.saldo_pendiente_pen, 'PEN')} · TC:{' '}
                            {formatExchangeRate(f.tipo_cambio)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPaymentModal(f)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>Cobrar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Upcoming Due Panel */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Próximos vencimientos — 15 días ({viewLabelShort})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Documentos en plazo con saldo pendiente
                </p>
              </div>
              <button
                type="button"
                onClick={() => onGoToInvoicesWithFilter('por_cobrar')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap cursor-pointer"
              >
                <span>Ver cartera</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {upcomingList.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <CalendarClock className="w-5 h-5 text-slate-400" />
                <span>Sin vencimientos programados en los próximos 15 días.</span>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {upcomingList.slice(0, 6).map((f) => (
                  <div
                    key={f.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {f.serie_numero}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-medium text-slate-800 truncate">
                          {f.razon_social}
                        </span>
                      </div>
                      <p
                        className={`text-xs mt-0.5 tabular-nums ${
                          f.por_vencer_pronto
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                        }`}
                      >
                        {f.dias_diferencia === 0
                          ? 'Vence hoy'
                          : `Vence en ${f.dias_diferencia} ${
                              f.dias_diferencia === 1 ? 'día' : 'días'
                            }`}{' '}
                        · {formatDatePE(f.fecha_vencimiento)}
                        {f.monto_pagado > 0 ? ' · Pago Parcial' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                          {formatCurrency(f.saldo_pendiente, f.moneda)}
                        </p>
                        {f.moneda === 'USD' && (
                          <p className="text-[10px] text-slate-500 font-mono tabular-nums">
                            {formatCurrency(f.saldo_pendiente_pen, 'PEN')} · TC:{' '}
                            {formatExchangeRate(f.tipo_cambio)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPaymentModal(f)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        <span>Registrar pago</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
