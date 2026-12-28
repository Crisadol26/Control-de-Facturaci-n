import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CreditCard,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DIAS_CREDITO_PRESETS,
  TIPOS_GASTO,
  type CompraCalculada,
  type FacturaCalculada,
  type FiltroEstadoCompra,
  type FiltrosCompras,
  type Moneda,
  type Proveedor,
} from '../types/models';
import {
  computeFiscalIgvComparison,
  filterCompras,
  formatCurrency,
  formatDatePE,
  formatExchangeRate,
  formatMonthLabel,
  generateId,
  getAvailableMonths,
  getTodayISO,
  isValidRuc,
} from '../utils/finance';
import { parseProveedoresCsv, serializeProveedoresCsv } from '../utils/csv';
import { downloadTextFile } from '../services/fileSystemStorage';

interface PurchasesViewProps {
  compras: readonly CompraCalculada[];
  facturas: readonly FacturaCalculada[];
  proveedores: readonly Proveedor[];
  filtros: FiltrosCompras;
  onChangeFiltros: (next: FiltrosCompras) => void;
  onNewCompra: () => void;
  onEditCompra: (compra: CompraCalculada) => void;
  onDeleteCompra: (idCompra: string) => void;
  onOpenPayCompra: (compra: CompraCalculada) => void;
  onSaveProveedor: (proveedor: Proveedor, isEdit: boolean) => void;
  onDeleteProveedor: (idProveedor: string) => void;
  onBulkImportProveedores: (incoming: Proveedor[]) => { added: number; updated: number };
}

const STATUS_TABS: ReadonlyArray<{ id: FiltroEstadoCompra; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'vencidas', label: 'Solo Vencidas' },
  { id: 'por_pagar', label: 'Por Pagar' },
  { id: 'parcial', label: 'Pago Parcial' },
  { id: 'pagadas', label: 'Pagadas' },
];

export function PurchasesView({
  compras,
  facturas,
  proveedores,
  filtros,
  onChangeFiltros,
  onNewCompra,
  onEditCompra,
  onDeleteCompra,
  onOpenPayCompra,
  onSaveProveedor,
  onDeleteProveedor,
  onBulkImportProveedores,
}: PurchasesViewProps) {
  const todayISO = getTodayISO();
  const [subTab, setSubTab] = useState<'compras' | 'proveedores'>('compras');
  const [fiscalMonth, setFiscalMonth] = useState<string>(todayISO.slice(0, 7));
  const [confirmDeleteCompraId, setConfirmDeleteCompraId] = useState<string | null>(null);

  // Providers state
  const [provSearch, setProvSearch] = useState('');
  const [provModalOpen, setProvModalOpen] = useState(false);
  const [editingProv, setEditingProv] = useState<Proveedor | null>(null);
  const [confirmDeleteProvId, setConfirmDeleteProvId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const provFileInputRef = useRef<HTMLInputElement | null>(null);

  // Provider form fields
  const [ruc, setRuc] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [contacto, setContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [diasCredito, setDiasCredito] = useState<number>(30);
  const [notas, setNotas] = useState('');
  const [provFormError, setProvFormError] = useState<string | null>(null);

  const filteredCompras = useMemo(
    () => filterCompras(compras, filtros),
    [compras, filtros]
  );

  const compraCounts = useMemo(() => {
    let vencidas = 0;
    let porPagar = 0;
    let parcial = 0;
    let pagadas = 0;
    for (const c of compras) {
      if (c.estado_pago === 'Vencido') vencidas++;
      if (c.saldo_pendiente > 0) porPagar++;
      if (c.monto_pagado > 0 && c.saldo_pendiente > 0) parcial++;
      if (c.estado_pago === 'Pagado') pagadas++;
    }
    return { todas: compras.length, vencidas, porPagar, parcial, pagadas };
  }, [compras]);

  const proveedorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of proveedores) map.set(p.ruc, p.razon_social);
    for (const c of compras) {
      if (!map.has(c.ruc_proveedor)) map.set(c.ruc_proveedor, c.razon_social);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [proveedores, compras]);

  const availableFiscalMonths = useMemo(
    () => getAvailableMonths(facturas, [], todayISO, compras),
    [facturas, todayISO, compras]
  );

  const fiscalComparison = useMemo(
    () => computeFiscalIgvComparison(facturas, compras, fiscalMonth),
    [facturas, compras, fiscalMonth]
  );

  const totalsFiltered = useMemo(() => {
    const sum = (mon: Moneda) => {
      let total = 0;
      let igv = 0;
      let saldo = 0;
      let count = 0;
      for (const c of filteredCompras) {
        if (c.moneda !== mon) continue;
        total += Math.round(c.importe_total * 100);
        igv += Math.round(c.igv_credito_fiscal * 100);
        saldo += Math.round(c.saldo_pendiente * 100);
        count++;
      }
      return { count, total: total / 100, igv: igv / 100, saldo: saldo / 100 };
    };
    let igvPenConsolidatedCents = 0;
    let totalPenConsolidatedCents = 0;
    for (const c of filteredCompras) {
      igvPenConsolidatedCents += Math.round(c.igv_credito_fiscal_pen * 100);
      totalPenConsolidatedCents += Math.round(c.total_pen * 100);
    }
    return {
      PEN: sum('PEN'),
      USD: sum('USD'),
      consolidatedIgvPEN: igvPenConsolidatedCents / 100,
      consolidatedTotalPEN: totalPenConsolidatedCents / 100,
    };
  }, [filteredCompras]);

  const filteredProveedores = useMemo(() => {
    const q = provSearch.trim().toLowerCase();
    const list = q
      ? proveedores.filter(
          (p) =>
            p.ruc.toLowerCase().includes(q) ||
            p.razon_social.toLowerCase().includes(q) ||
            p.contacto.toLowerCase().includes(q)
        )
      : [...proveedores];
    return list.sort((a, b) => a.razon_social.localeCompare(b.razon_social));
  }, [proveedores, provSearch]);

  const hasSecondaryFilters =
    Boolean(filtros.proveedorRuc) ||
    Boolean(filtros.tipoGasto) ||
    filtros.moneda !== 'TODAS' ||
    Boolean(filtros.fechaDesde) ||
    Boolean(filtros.fechaHasta) ||
    Boolean(filtros.busqueda.trim());

  const resetFilters = () => {
    onChangeFiltros({
      estado: 'todas',
      proveedorRuc: '',
      tipoGasto: '',
      moneda: 'TODAS',
      fechaDesde: '',
      fechaHasta: '',
      busqueda: '',
    });
  };

  const openCreateProv = () => {
    setEditingProv(null);
    setRuc('');
    setRazonSocial('');
    setContacto('');
    setTelefono('');
    setCorreo('');
    setDiasCredito(30);
    setNotas('');
    setProvFormError(null);
    setProvModalOpen(true);
  };

  const openEditProv = (p: Proveedor) => {
    setEditingProv(p);
    setRuc(p.ruc);
    setRazonSocial(p.razon_social);
    setContacto(p.contacto);
    setTelefono(p.telefono);
    setCorreo(p.correo);
    setDiasCredito(p.dias_credito_defecto);
    setNotas(p.notas);
    setProvFormError(null);
    setProvModalOpen(true);
  };

  const handleSubmitProv = (e: FormEvent) => {
    e.preventDefault();
    setProvFormError(null);

    const cleanRuc = ruc.replace(/\D/g, '');
    if (!isValidRuc(cleanRuc)) {
      setProvFormError('El RUC debe tener exactamente 11 dígitos numéricos.');
      return;
    }
    if (!razonSocial.trim()) {
      setProvFormError('La Razón Social es obligatoria.');
      return;
    }
    const duplicate = proveedores.some(
      (p) => p.ruc === cleanRuc && (!editingProv || editingProv.id !== p.id)
    );
    if (duplicate) {
      setProvFormError(`Ya existe un proveedor con el RUC ${cleanRuc}.`);
      return;
    }

    onSaveProveedor(
      {
        id: editingProv?.id ?? generateId('prov'),
        ruc: cleanRuc,
        razon_social: razonSocial.trim(),
        contacto: contacto.trim(),
        telefono: telefono.trim(),
        correo: correo.trim(),
        dias_credito_defecto: Math.max(0, Math.trunc(diasCredito)),
        notas: notas.trim(),
      },
      Boolean(editingProv)
    );
    setProvModalOpen(false);
  };

  const handleProvCsvImport = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportFeedback(null);
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseProveedoresCsv(text).filter(
        (p) => isValidRuc(p.ruc) && p.razon_social.trim()
      );
      if (parsed.length === 0) {
        setImportError(
          'No se encontraron filas válidas en el CSV. Verifica las columnas: ruc (11 dígitos), razon_social, contacto, telefono, correo, dias_credito_defecto, notas.'
        );
      } else {
        const { added, updated } = onBulkImportProveedores(parsed);
        setImportFeedback(
          `Importación completada: ${added} proveedor(es) nuevo(s) y ${updated} actualizado(s) en proveedores.csv.`
        );
      }
    } catch {
      setImportError('Error al leer el archivo CSV seleccionado.');
    } finally {
      if (provFileInputRef.current) provFileInputRef.current.value = '';
    }
  };

  const handleDownloadProvTemplate = () => {
    const sample: Proveedor[] = [
      {
        id: 'prov_ejemplo_1',
        ruc: '20504789123',
        razon_social: 'Proveedor Ejemplo S.A.C.',
        contacto: 'Luis Vega',
        telefono: '+51 987 654 321',
        correo: 'ventas@proveedorejemplo.pe',
        dias_credito_defecto: 30,
        notas: 'Insumos y servicios',
      },
    ];
    downloadTextFile(
      'plantilla_proveedores.csv',
      serializeProveedoresCsv(sample),
      'text/csv;charset=utf-8;'
    );
  };

  const renderStatusCell = (c: CompraCalculada) => {
    switch (c.semaforo) {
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
              {c.dias_atraso} {c.dias_atraso === 1 ? 'día atraso' : 'días atraso'}
            </p>
          </div>
        );
      case 'parcial':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-amber-700">Pago Parcial</span>
            <p className="text-[11px] text-amber-700 tabular-nums">
              {c.dias_diferencia === 0 ? 'Vence hoy' : `Quedan ${c.dias_diferencia}d`}
            </p>
          </div>
        );
      case 'por_vencer':
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-amber-700">Por vencer</span>
            <p className="text-[11px] font-medium text-amber-700 tabular-nums">
              {c.dias_diferencia === 0 ? 'Vence hoy' : `En ${c.dias_diferencia}d`}
            </p>
          </div>
        );
      default:
        return (
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-blue-700">Pendiente</span>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Quedan {c.dias_diferencia}d
            </p>
          </div>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Module Switcher: Registro de Compras vs Proveedores */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div
          role="tablist"
          aria-label="Secciones de Compras y Proveedores"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
        >
          <button
            role="tab"
            type="button"
            aria-selected={subTab === 'compras'}
            onClick={() => setSubTab('compras')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'compras'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Registro de Compras ({compras.length})
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={subTab === 'proveedores'}
            onClick={() => setSubTab('proveedores')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'proveedores'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Maestro de Proveedores ({proveedores.length})
          </button>
        </div>

        {subTab === 'compras' ? (
          <button
            type="button"
            onClick={onNewCompra}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Compra</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={provFileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleProvCsvImport}
              className="hidden"
              aria-label="Seleccionar archivo CSV de proveedores"
            />
            <button
              type="button"
              onClick={handleDownloadProvTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Plantilla CSV</span>
            </button>
            <button
              type="button"
              onClick={() => provFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importar CSV</span>
            </button>
            <button
              type="button"
              onClick={openCreateProv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo Proveedor</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'compras' ? (
        <>
          {/* Control de Crédito Fiscal (IGV de Compras vs IGV de Ventas — Consolidado SUNAT S/) */}
          <section
            aria-label="Control de Crédito Fiscal e IGV"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Control de Crédito Fiscal (SUNAT — Consolidado en Soles)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Suma comprobantes en Soles y Dólares convertidos con su Tipo de Cambio (TC) para{' '}
                  <span className="font-medium text-slate-700">{formatMonthLabel(fiscalMonth)}</span>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="fiscal-month-select" className="text-xs font-medium text-slate-600">
                  Periodo tributario:
                </label>
                <select
                  id="fiscal-month-select"
                  value={fiscalMonth}
                  onChange={(e) => setFiscalMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="ALL">Todo el historial</option>
                  {availableFiscalMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabel(ym)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 1. Subtotal Compras del mes */}
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-4 flex flex-col justify-between gap-1.5">
                <span className="text-xs font-medium text-slate-600">
                  Subtotal de Compras ({fiscalMonth === 'ALL' ? 'Total' : 'Mes'})
                </span>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(fiscalComparison.subtotalComprasPEN, 'PEN')}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  Base imponible · {fiscalComparison.cantidadCompras}{' '}
                  {fiscalComparison.cantidadCompras === 1 ? 'comprobante' : 'comprobantes'}
                </p>
              </div>

              {/* 2. Total IGV Crédito Fiscal acumulado */}
              <div className="rounded-lg bg-blue-50/60 border border-blue-200/80 p-4 flex flex-col justify-between gap-1.5">
                <span className="text-xs font-medium text-blue-800">
                  Total IGV Crédito Fiscal acumulado
                </span>
                <p className="text-xl font-bold font-mono tabular-nums text-blue-800">
                  {formatCurrency(fiscalComparison.igvComprasPEN, 'PEN')}
                </p>
                <p className="text-[11px] text-blue-700/80">
                  IGV de compras deducible (PEN + USD al TC)
                </p>
              </div>

              {/* 3. Comparativo IGV Ventas - IGV Compras */}
              <div
                className={`rounded-lg border p-4 flex flex-col justify-between gap-1.5 ${
                  fiscalComparison.igvNetoPEN > 0
                    ? 'bg-amber-50/60 border-amber-200'
                    : 'bg-emerald-50/60 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      fiscalComparison.igvNetoPEN > 0 ? 'text-amber-900' : 'text-emerald-900'
                    }`}
                  >
                    {fiscalComparison.igvNetoPEN > 0
                      ? 'IGV estimado a pagar'
                      : 'Saldo a favor del periodo'}
                  </span>
                </div>
                <p
                  className={`text-xl font-bold font-mono tabular-nums ${
                    fiscalComparison.igvNetoPEN > 0 ? 'text-amber-900' : 'text-emerald-800'
                  }`}
                >
                  {formatCurrency(Math.abs(fiscalComparison.igvNetoPEN), 'PEN')}
                </p>
                <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                  IGV Ventas {formatCurrency(fiscalComparison.igvVentasPEN, 'PEN')} − IGV Compras{' '}
                  {formatCurrency(fiscalComparison.igvComprasPEN, 'PEN')}
                </p>
              </div>
            </div>
          </section>

          {/* Quick Status Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filtros rápidos de estado de compras"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
          >
            {STATUS_TABS.map((tab) => {
              const isActive = filtros.estado === tab.id;
              const count =
                tab.id === 'todas'
                  ? compraCounts.todas
                  : tab.id === 'vencidas'
                  ? compraCounts.vencidas
                  : tab.id === 'por_pagar'
                  ? compraCounts.porPagar
                  : tab.id === 'parcial'
                  ? compraCounts.parcial
                  : compraCounts.pagadas;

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
                      tab.id === 'vencidas' && count > 0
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

          {/* Advanced Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-3">
                <label
                  htmlFor="compra-filter-search"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Buscar serie, RUC o proveedor
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="compra-filter-search"
                    type="text"
                    value={filtros.busqueda}
                    onChange={(e) => onChangeFiltros({ ...filtros, busqueda: e.target.value })}
                    placeholder="Ej. F004-001905 o Insumos..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="compra-filter-prov"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Proveedor
                </label>
                <select
                  id="compra-filter-prov"
                  value={filtros.proveedorRuc}
                  onChange={(e) => onChangeFiltros({ ...filtros, proveedorRuc: e.target.value })}
                  className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Todos los proveedores</option>
                  {proveedorOptions.map(([pRuc, pRazon]) => (
                    <option key={pRuc} value={pRuc}>
                      {pRazon} ({pRuc})
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="compra-filter-tipo"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Tipo de gasto
                </label>
                <select
                  id="compra-filter-tipo"
                  value={filtros.tipoGasto}
                  onChange={(e) => onChangeFiltros({ ...filtros, tipoGasto: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">Todos</option>
                  {TIPOS_GASTO.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="compra-filter-desde"
                  className="block text-[11px] font-medium text-slate-500 mb-1"
                >
                  Emisión desde
                </label>
                <input
                  id="compra-filter-desde"
                  type="date"
                  value={filtros.fechaDesde}
                  onChange={(e) => onChangeFiltros({ ...filtros, fechaDesde: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="lg:col-span-2 flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="compra-filter-hasta"
                    className="block text-[11px] font-medium text-slate-500 mb-1"
                  >
                    Emisión hasta
                  </label>
                  <input
                    id="compra-filter-hasta"
                    type="date"
                    value={filtros.fechaHasta}
                    onChange={(e) => onChangeFiltros({ ...filtros, fechaHasta: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {(hasSecondaryFilters || filtros.estado !== 'todas') && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    aria-label="Limpiar filtros de compras"
                    title="Limpiar filtros"
                    className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Purchases Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredCompras.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  {compras.length === 0
                    ? 'Aún no hay facturas de compra registradas'
                    : 'No se encontraron compras con los filtros aplicados'}
                </p>
                <p className="text-xs text-slate-500">
                  {compras.length === 0
                    ? 'Registra tus comprobantes de proveedores para controlar el IGV Crédito Fiscal y cuentas por pagar.'
                    : 'Intenta limpiar los filtros para ver todos los registros.'}
                </p>
                <div className="pt-2">
                  {compras.length === 0 ? (
                    <button
                      type="button"
                      onClick={onNewCompra}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Registrar primera compra</span>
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
                      <th className="py-2.5 px-2.5 whitespace-nowrap">Serie / N°</th>
                      <th className="py-2.5 px-2">Proveedor</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Gasto</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Emisión / Créd.</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Vencimiento</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Estado / Plazo</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Total</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">IGV Créd.</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">Por Pagar</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredCompras.map((c) => {
                      const rowBg =
                        c.semaforo === 'vencido'
                          ? 'bg-red-50/30 hover:bg-red-50/60'
                          : 'hover:bg-slate-50/80';

                      return (
                        <tr key={c.id} className={`transition-colors ${rowBg}`}>
                          <td className="py-2.5 px-2.5 whitespace-nowrap align-top">
                            <span className="font-mono font-semibold text-slate-900">
                              {c.serie_numero}
                            </span>
                            <span className="block text-[11px] text-slate-400 font-mono">
                              {c.moneda}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 align-top max-w-[165px]">
                            <p className="font-medium text-slate-900 truncate" title={c.razon_social}>
                              {c.razon_social}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500">
                              RUC {c.ruc_proveedor}
                            </p>
                          </td>

                          <td className="py-2.5 px-2 whitespace-nowrap align-top text-slate-700 font-medium">
                            {c.tipo_gasto}
                          </td>

                          <td className="py-2.5 px-2 whitespace-nowrap align-top">
                            <span className="font-mono tabular-nums text-slate-800 block">
                              {formatDatePE(c.fecha_emision)}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              {c.dias_credito === 0 ? 'Contado' : `${c.dias_credito} días`}
                            </span>
                          </td>

                          <td className="py-2.5 px-2 whitespace-nowrap align-top font-mono tabular-nums text-slate-800">
                            {formatDatePE(c.fecha_vencimiento)}
                          </td>

                          <td className="py-2.5 px-2 whitespace-nowrap align-top">
                            {renderStatusCell(c)}
                          </td>

                          <td className="py-2.5 px-2 text-right whitespace-nowrap align-top">
                            <span className="font-mono tabular-nums font-medium text-slate-900 block">
                              {formatCurrency(c.importe_total, c.moneda)}
                            </span>
                            {c.moneda === 'USD' && (
                              <span className="block text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                                {formatCurrency(c.total_pen, 'PEN')} · TC: {formatExchangeRate(c.tipo_cambio)}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-2 text-right whitespace-nowrap align-top">
                            <span className="font-mono tabular-nums text-blue-700 font-medium block">
                              {formatCurrency(c.igv_credito_fiscal, c.moneda)}
                            </span>
                            {c.moneda === 'USD' && (
                              <span className="block text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                                {formatCurrency(c.igv_credito_fiscal_pen, 'PEN')}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-2 text-right whitespace-nowrap align-top">
                            <span
                              className={`font-mono tabular-nums font-bold block ${
                                c.saldo_pendiente === 0
                                  ? 'text-slate-400'
                                  : c.semaforo === 'vencido'
                                  ? 'text-red-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {formatCurrency(c.saldo_pendiente, c.moneda)}
                            </span>
                            {c.moneda === 'USD' && c.saldo_pendiente > 0 && (
                              <span className="block text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                                {formatCurrency(c.saldo_pendiente_pen, 'PEN')}
                              </span>
                            )}
                          </td>

                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap align-top">
                            {confirmDeleteCompraId === c.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteCompra(c.id);
                                    setConfirmDeleteCompraId(null);
                                  }}
                                  className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCompraId(null)}
                                  className="px-1.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-0.5">
                                {c.saldo_pendiente > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPayCompra(c)}
                                    aria-label={`Registrar pago para compra ${c.serie_numero}`}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-medium transition-colors cursor-pointer mr-1"
                                  >
                                    <CreditCard className="w-3 h-3" />
                                    <span>Pagar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onEditCompra(c)}
                                  aria-label={`Editar compra ${c.serie_numero}`}
                                  title="Editar compra"
                                  className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCompraId(c.id)}
                                  aria-label={`Eliminar compra ${c.serie_numero}`}
                                  title="Eliminar compra"
                                  className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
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

            {filteredCompras.length > 0 && (
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
                <span className="tabular-nums">
                  Mostrando <strong className="text-slate-900">{filteredCompras.length}</strong> de{' '}
                  <strong className="text-slate-900">{compras.length}</strong> compras
                </span>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                  {totalsFiltered.PEN.count > 0 && (
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-700">PEN:</span>
                      <span>
                        Total:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatCurrency(totalsFiltered.PEN.total, 'PEN')}
                        </strong>
                      </span>
                      <span>
                        Por Pagar:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatCurrency(totalsFiltered.PEN.saldo, 'PEN')}
                        </strong>
                      </span>
                    </div>
                  )}
                  {totalsFiltered.USD.count > 0 && (
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-700">USD:</span>
                      <span>
                        Total:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatCurrency(totalsFiltered.USD.total, 'USD')}
                        </strong>
                      </span>
                      <span>
                        Por Pagar:{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {formatCurrency(totalsFiltered.USD.saldo, 'USD')}
                        </strong>
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-3 border-l border-slate-300 pl-4">
                    <span className="font-semibold text-blue-800">Consolidado S/:</span>
                    <span>
                      IGV Créd.:{' '}
                      <strong className="font-mono tabular-nums text-blue-700">
                        {formatCurrency(totalsFiltered.consolidatedIgvPEN, 'PEN')}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* PROVEEDORES TAB */
        <div className="space-y-4">
          <div className="relative w-full md:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={provSearch}
              onChange={(e) => setProvSearch(e.target.value)}
              placeholder="Buscar proveedor por RUC, Razón Social o contacto..."
              aria-label="Buscar proveedor por RUC o Razón Social"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {importFeedback && (
            <div
              role="status"
              className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2"
            >
              <span>{importFeedback}</span>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => setImportFeedback(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {importError && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center justify-between gap-2"
            >
              <span>{importError}</span>
              <button
                type="button"
                aria-label="Cerrar error"
                onClick={() => setImportError(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredProveedores.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  {proveedores.length === 0
                    ? 'Aún no hay proveedores registrados'
                    : 'No hay proveedores que coincidan con tu búsqueda'}
                </p>
                {proveedores.length === 0 && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={openCreateProv}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar primer proveedor</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4 whitespace-nowrap">RUC</th>
                      <th className="py-3 px-4">Razón Social</th>
                      <th className="py-3 px-4">Contacto</th>
                      <th className="py-3 px-4 whitespace-nowrap">Teléfono / Correo</th>
                      <th className="py-3 px-4 whitespace-nowrap">Crédito defecto</th>
                      <th className="py-3 px-4">Notas</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredProveedores.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap align-top">
                          {p.ruc}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 text-xs sm:text-sm align-top">
                          {p.razon_social}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 align-top whitespace-nowrap">
                          {p.contacto || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 align-top">
                          <div className="font-mono tabular-nums">{p.telefono || '—'}</div>
                          <div className="text-[11px] text-slate-500">{p.correo || ''}</div>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap align-top tabular-nums">
                          {p.dias_credito_defecto === 0
                            ? 'Contado (0d)'
                            : `${p.dias_credito_defecto} días`}
                        </td>
                        <td
                          className="py-3 px-4 text-xs text-slate-500 max-w-[200px] truncate align-top"
                          title={p.notas}
                        >
                          {p.notas || '—'}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                          {confirmDeleteProvId === p.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProveedor(p.id);
                                  setConfirmDeleteProvId(null);
                                }}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                              >
                                Eliminar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProvId(null)}
                                className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditProv(p)}
                                aria-label={`Editar proveedor ${p.razon_social}`}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProvId(p.id)}
                                aria-label={`Eliminar proveedor ${p.razon_social}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Provider Modal */}
      {provModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prov-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2 id="prov-modal-title" className="text-base font-semibold text-slate-900">
                {editingProv ? 'Editar proveedor' : 'Registrar nuevo proveedor'}
              </h2>
              <button
                type="button"
                aria-label="Cerrar formulario de proveedor"
                onClick={() => setProvModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitProv} className="p-6 space-y-4">
              {provFormError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
                >
                  {provFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="prov-ruc" className="block text-xs font-medium text-slate-700 mb-1">
                    RUC (11 dígitos) *
                  </label>
                  <input
                    id="prov-ruc"
                    type="text"
                    inputMode="numeric"
                    maxLength={11}
                    required
                    value={ruc}
                    onChange={(e) => setRuc(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="20504789123"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prov-razon" className="block text-xs font-medium text-slate-700 mb-1">
                    Razón Social *
                  </label>
                  <input
                    id="prov-razon"
                    type="text"
                    required
                    value={razonSocial}
                    onChange={(e) => setRazonSocial(e.target.value)}
                    placeholder="Ej. Suministros Industriales S.A.C."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prov-contacto" className="block text-xs font-medium text-slate-700 mb-1">
                    Contacto
                  </label>
                  <input
                    id="prov-contacto"
                    type="text"
                    value={contacto}
                    onChange={(e) => setContacto(e.target.value)}
                    placeholder="Ej. Jorge Castro"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="prov-telefono" className="block text-xs font-medium text-slate-700 mb-1">
                    Teléfono
                  </label>
                  <input
                    id="prov-telefono"
                    type="text"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    placeholder="+51 982 114 300"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prov-correo" className="block text-xs font-medium text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    id="prov-correo"
                    type="email"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    placeholder="ventas@proveedor.pe"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="prov-dias" className="block text-xs font-medium text-slate-700 mb-1">
                    Días de crédito por defecto
                  </label>
                  <input
                    id="prov-dias"
                    type="number"
                    min={0}
                    max={365}
                    value={diasCredito}
                    onChange={(e) => setDiasCredito(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500 mr-1">Condición habitual:</span>
                {DIAS_CREDITO_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiasCredito(d)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      diasCredito === d
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {d === 0 ? 'Contado' : `${d} días`}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="prov-notas" className="block text-xs font-medium text-slate-700 mb-1">
                  Notas / Cuentas bancarias
                </label>
                <textarea
                  id="prov-notas"
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Cuenta CCI, cuenta de detracción BN, condiciones..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setProvModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  {editingProv ? 'Guardar cambios' : 'Guardar proveedor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
