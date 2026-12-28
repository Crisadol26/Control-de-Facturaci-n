import { useMemo, useState } from 'react';
import {
  CreditCard,
  FileCode2,
  FileDown,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  ESTADOS_SUNAT,
  type Cliente,
  type EstadoSunat,
  type FacturaCalculada,
  type FiltroEstadoFactura,
  type FiltrosFacturas,
  type Moneda,
} from '../types/models';
import {
  filterFacturas,
  formatCurrency,
  formatDatePE,
  formatExchangeRate,
} from '../utils/finance';

interface InvoicesViewProps {
  facturas: readonly FacturaCalculada[];
  clientes: readonly Cliente[];
  filtros: FiltrosFacturas;
  sfsFolderName: string | null;
  onChangeFiltros: (next: FiltrosFacturas) => void;
  onNewInvoice: () => void;
  onEditInvoice: (factura: FacturaCalculada) => void;
  onDeleteInvoice: (idFactura: string) => void;
  onOpenPaymentModal: (factura: FacturaCalculada) => void;
  onOpenHistoryModal: (factura: FacturaCalculada) => void;
  onDownloadPdf: (factura: FacturaCalculada) => void;
  onDownloadXml: (factura: FacturaCalculada) => void;
  onExportSfsRow: (factura: FacturaCalculada) => void;
  onExportSfsBatch: (facturas: readonly FacturaCalculada[], scopeLabel: string) => void;
  onChangeEstadoSunat: (idFactura: string, estadoSunat: EstadoSunat) => void;
}

const STATUS_TABS: ReadonlyArray<{ id: FiltroEstadoFactura; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'vencidas_por_vencer', label: 'Vencidas / Por vencer' },
  { id: 'vencidas', label: 'Solo Vencidas' },
  { id: 'por_cobrar', label: 'Por Cobrar' },
  { id: 'parcial', label: 'Pago Parcial' },
  { id: 'pagadas', label: 'Pagadas' },
];

export function InvoicesView({
  facturas,
  clientes,
  filtros,
  sfsFolderName,
  onChangeFiltros,
  onNewInvoice,
  onEditInvoice,
  onDeleteInvoice,
  onOpenPaymentModal,
  onOpenHistoryModal,
  onDownloadPdf,
  onDownloadXml,
  onExportSfsRow,
  onExportSfsBatch,
  onChangeEstadoSunat,
}: InvoicesViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const filteredFacturas = useMemo(
    () => filterFacturas(facturas, filtros),
    [facturas, filtros]
  );

  const selectedVisibleFacturas = useMemo(
    () => filteredFacturas.filter((f) => selectedIds.has(f.id)),
    [filteredFacturas, selectedIds]
  );

  const allVisibleSelected =
    filteredFacturas.length > 0 && selectedVisibleFacturas.length === filteredFacturas.length;

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredFacturas.map((f) => f.id)));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleTriggerBatchSfs = () => {
    if (selectedVisibleFacturas.length > 0) {
      onExportSfsBatch(
        selectedVisibleFacturas,
        `${selectedVisibleFacturas.length} facturas seleccionadas`
      );
    } else {
      onExportSfsBatch(
        filteredFacturas,
        `${filteredFacturas.length} facturas filtradas`
      );
    }
  };

  const counts = useMemo(() => {
    let vencidas = 0;
    let vencidasPorVencer = 0;
    let porCobrar = 0;
    let parcial = 0;
    let pagadas = 0;
    for (const f of facturas) {
      if (f.estado === 'Vencido') vencidas++;
      if (f.estado === 'Vencido' || (f.saldo_pendiente > 0 && f.por_vencer_pronto)) {
        vencidasPorVencer++;
      }
      if (f.saldo_pendiente > 0) porCobrar++;
      if (f.monto_pagado > 0 && f.saldo_pendiente > 0) parcial++;
      if (f.estado === 'Pagado') pagadas++;
    }
    return {
      todas: facturas.length,
      vencidas,
      vencidasPorVencer,
      porCobrar,
      parcial,
      pagadas,
    };
  }, [facturas]);

  const clientOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clientes) map.set(c.ruc, c.razon_social);
    for (const f of facturas) {
      if (!map.has(f.ruc_cliente)) map.set(f.ruc_cliente, f.razon_social);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [clientes, facturas]);

  const totalsFiltered = useMemo(() => {
    let consolTotalPenCents = 0;
    let consolSaldoPenCents = 0;
    const sum = (mon: Moneda) => {
      let total = 0;
      let pagado = 0;
      let saldo = 0;
      let count = 0;
      for (const f of filteredFacturas) {
        if (f.moneda !== mon) continue;
        total += Math.round(f.importe_total * 100);
        pagado += Math.round(f.monto_pagado * 100);
        saldo += Math.round(f.saldo_pendiente * 100);
        count++;
      }
      return { count, total: total / 100, pagado: pagado / 100, saldo: saldo / 100 };
    };
    for (const f of filteredFacturas) {
      consolTotalPenCents += Math.round(f.total_pen * 100);
      consolSaldoPenCents += Math.round(f.saldo_pendiente_pen * 100);
    }
    return {
      PEN: sum('PEN'),
      USD: sum('USD'),
      consolidadoTotalPEN: consolTotalPenCents / 100,
      consolidadoSaldoPEN: consolSaldoPenCents / 100,
    };
  }, [filteredFacturas]);

  const hasActiveSecondaryFilters =
    Boolean(filtros.clienteRuc) ||
    filtros.moneda !== 'TODAS' ||
    Boolean(filtros.fechaDesde) ||
    Boolean(filtros.fechaHasta) ||
    Boolean(filtros.busqueda.trim());

  const resetFilters = () => {
    onChangeFiltros({
      estado: 'todas',
      clienteRuc: '',
      moneda: 'TODAS',
      fechaDesde: '',
      fechaHasta: '',
      busqueda: '',
    });
  };

  const renderStatusCell = (f: FacturaCalculada) => {
    switch (f.semaforo) {
      case 'pagado':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-emerald-700">Pagado</span>
            <p className="text-[11px] text-slate-500">Cancelado</p>
          </div>
        );
      case 'vencido':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-red-700">Vencido</span>
            <p className="text-[11px] font-medium text-red-600 tabular-nums">
              {f.dias_atraso} {f.dias_atraso === 1 ? 'día atraso' : 'días atraso'}
              {f.monto_pagado > 0 ? ' · Parcial' : ''}
            </p>
          </div>
        );
      case 'parcial':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-amber-700">Pago Parcial</span>
            <p className="text-[11px] text-amber-700 tabular-nums">
              {f.dias_diferencia === 0 ? 'Vence hoy' : `Quedan ${f.dias_diferencia}d`}
            </p>
          </div>
        );
      case 'por_vencer':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-amber-700">Por vencer</span>
            <p className="text-[11px] font-medium text-amber-700 tabular-nums">
              {f.dias_diferencia === 0
                ? 'Vence hoy'
                : `En ${f.dias_diferencia} ${f.dias_diferencia === 1 ? 'día' : 'días'}`}
            </p>
          </div>
        );
      default:
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-blue-700">Pendiente</span>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Quedan {f.dias_diferencia}d
            </p>
          </div>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Status Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filtros rápidos de estado de facturas"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
        >
          {STATUS_TABS.map((tab) => {
            const isActive = filtros.estado === tab.id;
            const count =
              tab.id === 'todas'
                ? counts.todas
                : tab.id === 'vencidas_por_vencer'
                ? counts.vencidasPorVencer
                : tab.id === 'vencidas'
                ? counts.vencidas
                : tab.id === 'por_cobrar'
                ? counts.porCobrar
                : tab.id === 'parcial'
                ? counts.parcial
                : counts.pagadas;

            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onChangeFiltros({ ...filtros, estado: tab.id })}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    (tab.id === 'vencidas' || tab.id === 'vencidas_por_vencer') && count > 0
                      ? 'text-red-600'
                      : isActive
                      ? 'text-slate-500'
                      : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={filteredFacturas.length === 0}
          onClick={handleTriggerBatchSfs}
          title={
            sfsFolderName
              ? `Guardar lote directo en carpeta SFS: ${sfsFolderName}`
              : 'Descargar lote SFS en archivo .ZIP (carpeta DATA no vinculada)'
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          <span>
            {selectedVisibleFacturas.length > 0
              ? `Exportar lote del día para SFS (${selectedVisibleFacturas.length})`
              : 'Exportar lote del día para SFS'}
          </span>
        </button>
      </div>

      {/* Advanced Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label htmlFor="filter-search" className="block text-[11px] font-medium text-slate-500 mb-1">
              Buscar serie, RUC, cliente o ítem
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="filter-search"
                type="text"
                value={filtros.busqueda}
                onChange={(e) => onChangeFiltros({ ...filtros, busqueda: e.target.value })}
                placeholder="Ej. F001-000412 o 2054..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="filter-client" className="block text-[11px] font-medium text-slate-500 mb-1">
              Cliente
            </label>
            <select
              id="filter-client"
              value={filtros.clienteRuc}
              onChange={(e) => onChangeFiltros({ ...filtros, clienteRuc: e.target.value })}
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">Todos los clientes</option>
              {clientOptions.map(([ruc, razon]) => (
                <option key={ruc} value={ruc}>
                  {razon} ({ruc})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="filter-moneda" className="block text-[11px] font-medium text-slate-500 mb-1">
              Moneda
            </label>
            <select
              id="filter-moneda"
              value={filtros.moneda}
              onChange={(e) =>
                onChangeFiltros({
                  ...filtros,
                  moneda: e.target.value as 'TODAS' | Moneda,
                })
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="TODAS">PEN y USD</option>
              <option value="PEN">Solo Soles (S/)</option>
              <option value="USD">Solo Dólares (US$)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="filter-desde" className="block text-[11px] font-medium text-slate-500 mb-1">
              Emisión desde
            </label>
            <input
              id="filter-desde"
              type="date"
              value={filtros.fechaDesde}
              onChange={(e) => onChangeFiltros({ ...filtros, fechaDesde: e.target.value })}
              className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="lg:col-span-2 flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="filter-hasta" className="block text-[11px] font-medium text-slate-500 mb-1">
                Emisión hasta
              </label>
              <input
                id="filter-hasta"
                type="date"
                value={filtros.fechaHasta}
                onChange={(e) => onChangeFiltros({ ...filtros, fechaHasta: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            {(hasActiveSecondaryFilters || filtros.estado !== 'todas') && (
              <button
                type="button"
                onClick={resetFilters}
                aria-label="Limpiar filtros"
                title="Limpiar todos los filtros"
                className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Collections Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredFacturas.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              {facturas.length === 0
                ? 'No hay facturas registradas'
                : 'No se encontraron facturas con los filtros aplicados'}
            </p>
            <p className="text-xs text-slate-500">
              {facturas.length === 0
                ? 'Crea tu primera factura o carga los datos de prueba en Configuración.'
                : 'Prueba limpiando los filtros o ampliando el rango de fechas.'}
            </p>
            <div className="pt-2">
              {facturas.length === 0 ? (
                <button
                  type="button"
                  onClick={onNewInvoice}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva factura</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Limpiar filtros</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 pl-2.5 pr-1 w-7">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Seleccionar todas las facturas visibles para lote SFS"
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Serie / N°</th>
                  <th className="py-2.5 px-1.5">Cliente</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Emisión / Venc.</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Cobranza</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Estado SUNAT</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Total</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Pagado</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Saldo</th>
                  <th className="py-2.5 pl-1.5 pr-2.5 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredFacturas.map((f) => {
                  const isSelected = selectedIds.has(f.id);
                  const rowBg = isSelected
                    ? 'bg-indigo-50/40 hover:bg-indigo-50/70'
                    : f.semaforo === 'vencido'
                    ? 'bg-red-50/30 hover:bg-red-50/60'
                    : 'hover:bg-slate-50/80';

                  const sunatSelectClass =
                    f.estado_sunat === 'Aceptado SUNAT'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : f.estado_sunat === 'Exportado SFS'
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200';

                  return (
                    <tr key={f.id} className={`transition-colors ${rowBg}`}>
                      <td className="py-2.5 pl-2.5 pr-1 align-top">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectRow(f.id)}
                          aria-label={`Seleccionar factura ${f.serie_numero} para lote SFS`}
                          className="mt-0.5 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600 cursor-pointer"
                        />
                      </td>

                      <td className="py-2.5 px-1.5 whitespace-nowrap align-top">
                        <span className="font-mono font-semibold text-slate-900">
                          {f.serie_numero}
                        </span>
                        <span className="block text-[11px] text-slate-400 font-mono">
                          {f.moneda}
                          {f.items.length > 0 ? ` · ${f.items.length} ít.` : ''}
                        </span>
                      </td>

                      <td className="py-2.5 px-1.5 align-top max-w-[155px]">
                        <p className="font-medium text-slate-900 truncate" title={f.razon_social}>
                          {f.razon_social}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500">
                          RUC {f.ruc_cliente}
                        </p>
                      </td>

                      <td className="py-2.5 px-1.5 whitespace-nowrap align-top">
                        <span className="font-mono tabular-nums text-slate-800 block">
                          {formatDatePE(f.fecha_emision)}{' '}
                          <span className="text-[10.5px] font-sans text-slate-500">
                            ({f.dias_credito === 0 ? 'Cont.' : `${f.dias_credito}d`})
                          </span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 block">
                          Venc: {formatDatePE(f.fecha_vencimiento)}
                        </span>
                      </td>

                      <td className="py-2.5 px-1.5 whitespace-nowrap align-top">
                        {renderStatusCell(f)}
                      </td>

                      <td className="py-2.5 px-1.5 whitespace-nowrap align-top">
                        <select
                          value={f.estado_sunat}
                          aria-label={`Estado SUNAT de ${f.serie_numero}`}
                          onChange={(e) =>
                            onChangeEstadoSunat(f.id, e.target.value as EstadoSunat)
                          }
                          className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md border focus:outline-none focus:ring-1 focus:ring-indigo-600 cursor-pointer ${sunatSelectClass}`}
                        >
                          {ESTADOS_SUNAT.map((st) => (
                            <option key={st} value={st} className="bg-white text-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-2.5 px-1.5 text-right whitespace-nowrap align-top font-mono tabular-nums">
                        <span className="font-medium text-slate-900 block">
                          {formatCurrency(f.importe_total, f.moneda)}
                        </span>
                        {f.moneda === 'USD' && (
                          <span className="text-[10px] text-slate-500 block">
                            {formatCurrency(f.total_pen, 'PEN')} · TC {formatExchangeRate(f.tipo_cambio)}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-1.5 text-right whitespace-nowrap align-top font-mono tabular-nums">
                        <span className="text-emerald-700 block">
                          {formatCurrency(f.monto_pagado, f.moneda)}
                        </span>
                        {f.moneda === 'USD' && f.monto_pagado > 0 && (
                          <span className="text-[10px] text-slate-400 block">
                            {formatCurrency(f.monto_pagado_pen, 'PEN')}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-1.5 text-right whitespace-nowrap align-top font-mono tabular-nums">
                        <span
                          className={`font-bold block ${
                            f.saldo_pendiente === 0
                              ? 'text-slate-400'
                              : f.semaforo === 'vencido'
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatCurrency(f.saldo_pendiente, f.moneda)}
                        </span>
                        {f.moneda === 'USD' && f.saldo_pendiente > 0 && (
                          <span className="text-[10px] text-slate-500 block">
                            {formatCurrency(f.saldo_pendiente_pen, 'PEN')}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 pl-1.5 pr-2.5 text-right whitespace-nowrap align-top">
                        {confirmDeleteId === f.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteInvoice(f.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {f.saldo_pendiente > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenPaymentModal(f)}
                                aria-label={`Registrar pago para ${f.serie_numero}`}
                                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium transition-colors cursor-pointer mr-0.5"
                              >
                                <CreditCard className="w-3 h-3" />
                                <span>Pagar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onExportSfsRow(f)}
                              aria-label={`Exportar SFS de ${f.serie_numero}`}
                              title="Exportar SFS (.CAB, .DET, .TRI, .LEY)"
                              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer mr-0.5 ${
                                f.estado_sunat === 'Borrador'
                                  ? 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              <Send className="w-3 h-3" />
                              <span>SFS</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadPdf(f)}
                              aria-label={`Descargar PDF de ${f.serie_numero}`}
                              title="Descargar PDF"
                              className="p-1 rounded-md text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDownloadXml(f)}
                              aria-label={`Descargar XML UBL 2.1 de ${f.serie_numero}`}
                              title="Descargar XML UBL 2.1 (borrador)"
                              className="p-1 rounded-md text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                            >
                              <FileCode2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenHistoryModal(f)}
                              aria-label={`Ver historial de pagos de ${f.serie_numero}`}
                              title={`Ver pagos (${f.pagos.length})`}
                              className="inline-flex items-center gap-1 px-1 py-1 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-xs font-medium transition-colors cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span className="font-mono tabular-nums">{f.pagos.length}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditInvoice(f)}
                              aria-label={`Editar factura ${f.serie_numero}`}
                              title="Editar factura"
                              className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(f.id)}
                              aria-label={`Eliminar factura ${f.serie_numero}`}
                              title="Eliminar factura"
                              className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Filtered Totals Footer */}
        {filteredFacturas.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
            <span className="tabular-nums">
              Mostrando <strong className="text-slate-900">{filteredFacturas.length}</strong> de{' '}
              <strong className="text-slate-900">{facturas.length}</strong> facturas
            </span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {totalsFiltered.PEN.count > 0 && (
                <span>
                  PEN:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(totalsFiltered.PEN.total, 'PEN')}
                  </strong>
                </span>
              )}
              {totalsFiltered.USD.count > 0 && (
                <span>
                  USD:{' '}
                  <strong className="font-mono tabular-nums text-slate-900">
                    {formatCurrency(totalsFiltered.USD.total, 'USD')}
                  </strong>
                </span>
              )}
              <span className="border-l border-slate-300 pl-4">
                Consolidado S/:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(totalsFiltered.consolidadoTotalPEN, 'PEN')}
                </strong>
                {' · '}Saldo S/:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {formatCurrency(totalsFiltered.consolidadoSaldoPEN, 'PEN')}
                </strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
