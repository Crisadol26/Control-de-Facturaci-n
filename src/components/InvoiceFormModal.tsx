import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  DIAS_CREDITO_PRESETS,
  UNIDADES_MEDIDA,
  type Cliente,
  type Factura,
  type FacturaItem,
  type Moneda,
  type Producto,
} from '../types/models';
import {
  addDaysISO,
  calculateTotalsFromItems,
  computePenConversion,
  formatCurrency,
  formatDatePE,
  generateId,
  getTodayISO,
  isValidRuc,
  round2,
  round3,
  round4,
} from '../utils/finance';

interface InvoiceFormModalProps {
  isOpen: boolean;
  editingFactura: Factura | null;
  editingItems: readonly FacturaItem[];
  clientes: readonly Cliente[];
  productos: readonly Producto[];
  existingSeries: readonly string[];
  defaultTipoCambio: number;
  onClose: () => void;
  onQuickCreateClient: (cliente: Cliente) => void;
  onSave: (
    factura: Factura,
    items: FacturaItem[],
    isEdit: boolean,
    exportPdfXml: boolean
  ) => void;
}

interface DraftLineItem {
  key: string;
  cantidad: string;
  unidad_medida: string;
  codigo_producto: string;
  descripcion: string;
  precio_unitario: string;
}

function createEmptyDraftItem(): DraftLineItem {
  return {
    key: generateId('line'),
    cantidad: '1',
    unidad_medida: 'NIU/UND',
    codigo_producto: '',
    descripcion: '',
    precio_unitario: '',
  };
}

export function InvoiceFormModal({
  isOpen,
  editingFactura,
  editingItems,
  clientes,
  productos,
  existingSeries,
  defaultTipoCambio,
  onClose,
  onQuickCreateClient,
  onSave,
}: InvoiceFormModalProps) {
  const todayISO = getTodayISO();

  const [serieNumero, setSerieNumero] = useState('');
  const [fechaEmision, setFechaEmision] = useState(todayISO);
  const [selectedClienteId, setSelectedClienteId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [rucCliente, setRucCliente] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [diasCredito, setDiasCredito] = useState<number>(0);
  const [moneda, setMoneda] = useState<Moneda>('PEN');
  const [tipoCambioInput, setTipoCambioInput] = useState(
    (defaultTipoCambio > 0 ? defaultTipoCambio : 3.75).toFixed(3)
  );
  const [observaciones, setObservaciones] = useState('');
  const [items, setItems] = useState<DraftLineItem[]>([createEmptyDraftItem()]);
  const [formError, setFormError] = useState<string | null>(null);

  // Quick inline client creation state
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [quickRuc, setQuickRuc] = useState('');
  const [quickRazon, setQuickRazon] = useState('');
  const [quickDias, setQuickDias] = useState<number>(30);
  const [quickError, setQuickError] = useState<string | null>(null);

  const clientesRef = useRef(clientes);
  clientesRef.current = clientes;
  const editingItemsRef = useRef(editingItems);
  editingItemsRef.current = editingItems;

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setClientSearch('');
    setQuickClientOpen(false);
    setQuickError(null);

    const safeDefaultTc = defaultTipoCambio > 0 ? defaultTipoCambio : 3.75;

    if (editingFactura) {
      setSerieNumero(editingFactura.serie_numero);
      setFechaEmision(editingFactura.fecha_emision);
      const matched = clientesRef.current.find((c) => c.ruc === editingFactura.ruc_cliente);
      setSelectedClienteId(matched?.id ?? '');
      setRucCliente(editingFactura.ruc_cliente);
      setRazonSocial(editingFactura.razon_social);
      setDiasCredito(editingFactura.dias_credito);
      setMoneda(editingFactura.moneda);
      setTipoCambioInput(
        editingFactura.moneda === 'USD'
          ? (editingFactura.tipo_cambio > 0 ? editingFactura.tipo_cambio : safeDefaultTc).toFixed(3)
          : safeDefaultTc.toFixed(3)
      );
      setObservaciones(editingFactura.observaciones);

      const initialItems = editingItemsRef.current;
      if (initialItems.length > 0) {
        setItems(
          initialItems.map((it) => ({
            key: it.id,
            cantidad: String(it.cantidad),
            unidad_medida: it.unidad_medida || 'NIU/UND',
            codigo_producto: it.codigo_producto || '',
            descripcion: it.descripcion,
            precio_unitario: String(it.precio_unitario),
          }))
        );
      } else {
        // Legacy invoice without saved line items -> pre-populate 1 row from subtotal
        setItems([
          {
            key: generateId('line'),
            cantidad: '1',
            unidad_medida: 'ZZ/SERV',
            codigo_producto: '',
            descripcion:
              editingFactura.observaciones.trim() ||
              `Servicio / venta ${editingFactura.serie_numero}`,
            precio_unitario: editingFactura.subtotal.toFixed(2),
          },
        ]);
      }
    } else {
      setSerieNumero('');
      setFechaEmision(todayISO);
      setSelectedClienteId('');
      setRucCliente('');
      setRazonSocial('');
      setDiasCredito(0);
      setMoneda('PEN');
      setTipoCambioInput(safeDefaultTc.toFixed(3));
      setObservaciones('');
      setItems([createEmptyDraftItem()]);
    }
  }, [isOpen, editingFactura, defaultTipoCambio, todayISO]);

  const filteredClientes = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) =>
        c.ruc.toLowerCase().includes(q) || c.razon_social.toLowerCase().includes(q)
    );
  }, [clientes, clientSearch]);

  const showQuickClientPrompt =
    clientSearch.trim().length > 0 && filteredClientes.length === 0;

  const handleOpenQuickClient = () => {
    const trimmed = clientSearch.trim();
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (digitsOnly.length >= 8 && /^\d+$/.test(trimmed)) {
      setQuickRuc(digitsOnly.slice(0, 11));
      setQuickRazon('');
    } else {
      setQuickRuc('');
      setQuickRazon(trimmed);
    }
    setQuickDias(30);
    setQuickError(null);
    setQuickClientOpen(true);
  };

  const handleConfirmQuickClient = () => {
    setQuickError(null);
    const cleanRuc = quickRuc.replace(/\D/g, '');
    if (!isValidRuc(cleanRuc)) {
      setQuickError('El RUC debe tener exactamente 11 dígitos numéricos.');
      return;
    }
    if (!quickRazon.trim()) {
      setQuickError('Ingresa la Razón Social del cliente.');
      return;
    }
    const existingByRuc = clientes.find((c) => c.ruc === cleanRuc);
    if (existingByRuc) {
      setSelectedClienteId(existingByRuc.id);
      setRucCliente(existingByRuc.ruc);
      setRazonSocial(existingByRuc.razon_social);
      setDiasCredito(existingByRuc.dias_credito_defecto);
      setQuickClientOpen(false);
      setClientSearch('');
      return;
    }

    const newClient: Cliente = {
      id: generateId('cli'),
      ruc: cleanRuc,
      razon_social: quickRazon.trim(),
      contacto: '',
      telefono: '',
      correo: '',
      dias_credito_defecto: Math.max(0, Math.trunc(quickDias)),
      notas: 'Registrado al vuelo desde emisión de factura',
    };
    onQuickCreateClient(newClient);
    setSelectedClienteId(newClient.id);
    setRucCliente(newClient.ruc);
    setRazonSocial(newClient.razon_social);
    setDiasCredito(newClient.dias_credito_defecto);
    setClientSearch('');
    setQuickClientOpen(false);
  };

  const handleSelectCliente = (clienteId: string) => {
    setSelectedClienteId(clienteId);
    const cli = clientes.find((c) => c.id === clienteId);
    if (cli) {
      setRucCliente(cli.ruc);
      setRazonSocial(cli.razon_social);
      setDiasCredito(cli.dias_credito_defecto);
    }
  };

  const fechaVencimiento = useMemo(
    () => addDaysISO(fechaEmision, diasCredito),
    [fechaEmision, diasCredito]
  );

  // Compute numeric line totals and SUNAT breakdown
  const parsedItems = useMemo(
    () =>
      items.map((it) => {
        const cantidad = Math.max(0, Number(it.cantidad) || 0);
        const precio_unitario = Math.max(0, Number(it.precio_unitario) || 0);
        const importe = round2(cantidad * precio_unitario);
        return { ...it, cantidadNum: cantidad, precioNum: precio_unitario, importe };
      }),
    [items]
  );

  const totals = useMemo(
    () =>
      calculateTotalsFromItems(
        parsedItems.map((it) => ({
          cantidad: it.cantidadNum,
          precio_unitario: it.precioNum,
        }))
      ),
    [parsedItems]
  );

  const parsedTc = Number(tipoCambioInput);
  const penConversion = useMemo(
    () =>
      computePenConversion(
        totals.subtotal,
        totals.igv,
        totals.importe_total,
        moneda,
        Number.isFinite(parsedTc) && parsedTc > 0 ? parsedTc : 1
      ),
    [totals, moneda, parsedTc]
  );

  const updateLineItem = (key: string, patch: Partial<DraftLineItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const handleApplyCatalogProduct = (key: string, value: string) => {
    // Match exact product by description or "CODIGO - Descripcion"
    const match = productos.find(
      (p) =>
        p.descripcion.toLowerCase() === value.trim().toLowerCase() ||
        `${p.codigo} - ${p.descripcion}`.toLowerCase() === value.trim().toLowerCase() ||
        p.id === value
    );
    if (match) {
      updateLineItem(key, {
        unidad_medida: match.unidad_medida,
        codigo_producto: match.codigo,
        descripcion: match.descripcion,
        precio_unitario: String(match.precio_unitario),
      });
    } else {
      updateLineItem(key, { descripcion: value });
    }
  };

  const addLineItem = () => {
    setItems((prev) => [...prev, createEmptyDraftItem()]);
  };

  const removeLineItem = (key: string) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.key !== key)));
  };

  if (!isOpen) return null;

  const handleSaveAction = (exportPdfXml: boolean) => {
    setFormError(null);

    const cleanSerie = serieNumero.trim().toUpperCase();
    if (!cleanSerie) {
      setFormError('Ingresa la Serie y Número de la factura (ej. F001-000125).');
      return;
    }

    const isDuplicateSerie = existingSeries.some(
      (s) =>
        s.toUpperCase() === cleanSerie &&
        (!editingFactura || editingFactura.serie_numero.toUpperCase() !== cleanSerie)
    );
    if (isDuplicateSerie) {
      setFormError(`Ya existe una factura registrada con la serie ${cleanSerie}.`);
      return;
    }

    if (!rucCliente.trim() || !razonSocial.trim()) {
      setFormError('Selecciona un cliente de la cartera o regístralo al vuelo con su RUC y Razón Social.');
      return;
    }

    if (!isValidRuc(rucCliente.trim())) {
      setFormError('El RUC del cliente debe contener exactamente 11 dígitos numéricos.');
      return;
    }

    if (!fechaEmision) {
      setFormError('Selecciona una fecha de emisión válida.');
      return;
    }

    if (moneda === 'USD' && (!Number.isFinite(parsedTc) || parsedTc <= 0)) {
      setFormError('Para facturas en Dólares (USD) debes ingresar un Tipo de Cambio (TC) mayor a 0.');
      return;
    }

    const validItems = parsedItems.filter(
      (it) => it.descripcion.trim().length > 0 && it.cantidadNum > 0 && it.precioNum > 0
    );
    if (validItems.length === 0 || totals.importe_total <= 0) {
      setFormError('Agrega al menos un ítem con descripción, cantidad y precio unitario mayores a 0.');
      return;
    }

    const facturaId = editingFactura?.id ?? generateId('fac');
    const tcFinal = moneda === 'PEN' ? 1 : round3(parsedTc);
    const pen = computePenConversion(
      totals.subtotal,
      totals.igv,
      totals.importe_total,
      moneda,
      tcFinal
    );

    const finalItems: FacturaItem[] = validItems.map((it, idx) => ({
      id: `${facturaId}_item_${idx + 1}`,
      id_factura: facturaId,
      serie_numero: cleanSerie,
      orden: idx + 1,
      cantidad: round2(it.cantidadNum),
      unidad_medida: it.unidad_medida || 'NIU/UND',
      codigo_producto: it.codigo_producto || `ITEM-${String(idx + 1).padStart(3, '0')}`,
      descripcion: it.descripcion.trim(),
      precio_unitario: round4(it.precioNum),
      importe: round2(it.importe),
    }));

    const factura: Factura = {
      id: facturaId,
      serie_numero: cleanSerie,
      fecha_emision: fechaEmision,
      ruc_cliente: rucCliente.trim(),
      razon_social: razonSocial.trim(),
      dias_credito: Math.max(0, Math.trunc(diasCredito)),
      fecha_vencimiento: fechaVencimiento,
      moneda,
      importe_total: totals.importe_total,
      subtotal: totals.subtotal,
      igv: totals.igv,
      tipo_cambio: pen.tipo_cambio,
      total_pen: pen.total_pen,
      igv_pen: pen.igv_pen,
      observaciones: observaciones.trim(),
      estado: editingFactura?.estado ?? 'Pendiente',
      estado_sunat: editingFactura?.estado_sunat ?? 'Borrador',
    };

    onSave(factura, finalItems, Boolean(editingFactura), exportPdfXml);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl shadow-xl my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="invoice-modal-title" className="text-base font-semibold text-slate-900">
              {editingFactura ? `Editar factura ${editingFactura.serie_numero}` : 'Registrar nueva factura'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Detalle por ítems conectado a productos.csv, alta rápida de clientes y soporte de Tipo de Cambio (USD).
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar formulario de factura"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
            >
              {formError}
            </div>
          )}

          {/* 1. Client Search + Inline Quick Client Registration */}
          <div className="space-y-2.5 bg-slate-50/70 border border-slate-200 rounded-xl p-4">
            <label htmlFor="invoice-client-search" className="block text-xs font-semibold text-slate-800">
              Cliente (vinculado a clientes.csv)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="invoice-client-search"
                  type="text"
                  value={clientSearch}
                  onChange={(e) => {
                    setClientSearch(e.target.value);
                    if (quickClientOpen) setQuickClientOpen(false);
                  }}
                  placeholder="Buscar cliente por RUC o Razón Social..."
                  aria-label="Buscar cliente por RUC o Razón Social"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                id="invoice-client-select"
                value={selectedClienteId}
                onChange={(e) => handleSelectCliente(e.target.value)}
                aria-label="Seleccionar cliente de la cartera"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">-- Seleccionar cliente de la cartera --</option>
                {filteredClientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.ruc} · {c.razon_social} (
                    {c.dias_credito_defecto === 0 ? 'Contado' : `${c.dias_credito_defecto}d`})
                  </option>
                ))}
              </select>
            </div>

            {/* Quick-Add Client Prompt when no match */}
            {showQuickClientPrompt && !quickClientOpen && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <span>
                  ¿Cliente no encontrado para <strong>"{clientSearch.trim()}"</strong>? Deseas
                  registrarlo ahora en <code className="font-mono">clientes.csv</code>?
                </span>
                <button
                  type="button"
                  onClick={handleOpenQuickClient}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>¿Cliente no encontrado. Deseas registrarlo ahora?</span>
                </button>
              </div>
            )}

            {/* Inline Quick-Add Client Form */}
            {quickClientOpen && (
              <div className="p-3.5 rounded-lg bg-white border border-blue-200 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-blue-900 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-blue-700" />
                    <span>Registro rápido de nuevo cliente (se guardará en clientes.csv)</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuickClientOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>

                {quickError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {quickError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-3">
                    <label htmlFor="quick-cli-ruc" className="block text-[11px] font-medium text-slate-700 mb-1">
                      RUC (11 dígitos) *
                    </label>
                    <input
                      id="quick-cli-ruc"
                      type="text"
                      inputMode="numeric"
                      maxLength={11}
                      value={quickRuc}
                      onChange={(e) => setQuickRuc(e.target.value.replace(/\D/g, '').slice(0, 11))}
                      placeholder="20601234567"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label htmlFor="quick-cli-razon" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Razón Social *
                    </label>
                    <input
                      id="quick-cli-razon"
                      type="text"
                      value={quickRazon}
                      onChange={(e) => setQuickRazon(e.target.value)}
                      placeholder="Ej. Los Olivos de Villacurí S.A.C."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="quick-cli-dias" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Crédito (días)
                    </label>
                    <input
                      id="quick-cli-dias"
                      type="number"
                      min={0}
                      max={365}
                      value={quickDias}
                      onChange={(e) => setQuickDias(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      onClick={handleConfirmQuickClient}
                      className="w-full px-2.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Guardar y usar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Selected RUC + Razón Social */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label htmlFor="invoice-ruc" className="block text-[11px] font-medium text-slate-600 mb-1">
                  RUC Cliente *
                </label>
                <input
                  id="invoice-ruc"
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  value={rucCliente}
                  onChange={(e) => setRucCliente(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  placeholder="20548796321"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="invoice-razon" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Razón Social *
                </label>
                <input
                  id="invoice-razon"
                  type="text"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  placeholder="Razón Social del cliente"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* 2. Serie, Emisión, Crédito, Moneda, Tipo de Cambio */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-3">
              <label htmlFor="invoice-serie" className="block text-xs font-medium text-slate-700 mb-1">
                Serie y Número *
              </label>
              <input
                id="invoice-serie"
                type="text"
                value={serieNumero}
                onChange={(e) => setSerieNumero(e.target.value.toUpperCase())}
                placeholder="F001-000125"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="invoice-emision" className="block text-xs font-medium text-slate-700 mb-1">
                Fecha Emisión *
              </label>
              <input
                id="invoice-emision"
                type="date"
                value={fechaEmision}
                onChange={(e) => setFechaEmision(e.target.value)}
                className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="invoice-dias" className="block text-xs font-medium text-slate-700 mb-1">
                Días Crédito
              </label>
              <input
                id="invoice-dias"
                type="number"
                min={0}
                max={365}
                value={diasCredito}
                onChange={(e) => setDiasCredito(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className={moneda === 'USD' ? 'sm:col-span-2' : 'sm:col-span-4'}>
              <label htmlFor="invoice-moneda" className="block text-xs font-medium text-slate-700 mb-1">
                Moneda *
              </label>
              <select
                id="invoice-moneda"
                value={moneda}
                onChange={(e) => setMoneda(e.target.value as Moneda)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="PEN">PEN (S/)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>

            {moneda === 'USD' && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="invoice-tc"
                  className="block text-xs font-semibold text-blue-800 mb-1"
                >
                  Tipo de Cambio (TC) *
                </label>
                <input
                  id="invoice-tc"
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={tipoCambioInput}
                  onChange={(e) => setTipoCambioInput(e.target.value)}
                  placeholder="3.755"
                  className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-blue-300 bg-blue-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>

          {/* Credit Presets + Due Date */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 mr-1">Plazo rápido:</span>
              {DIAS_CREDITO_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiasCredito(d)}
                  className={`px-2 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    diasCredito === d
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {d === 0 ? 'Contado' : `${d}d`}
                </button>
              ))}
            </div>
            <span className="text-slate-600">
              Vencimiento:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatDatePE(fechaVencimiento)}
              </strong>
            </span>
          </div>

          {/* 3. Dynamic Line Items Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Detalle de ítems (líneas de producto o servicio)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Escribe o selecciona un producto de <code className="font-mono">productos.csv</code>. Los precios unitarios son base sin IGV.
                </p>
              </div>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar ítem</span>
              </button>
            </div>

            <datalist id="invoice-products-catalog">
              {productos.map((p) => (
                <option key={p.id} value={`${p.codigo} - ${p.descripcion}`}>
                  {p.unidad_medida} · {formatCurrency(p.precio_unitario, p.moneda)}
                </option>
              ))}
            </datalist>

            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-2 w-20">Cantidad</th>
                    <th className="py-2 px-2 w-28">Unidad</th>
                    <th className="py-2 px-2">Descripción (catálogo o libre)</th>
                    <th className="py-2 px-2 w-32 text-right">P. Unitario</th>
                    <th className="py-2 px-2 w-28 text-right">Importe</th>
                    <th className="py-2 px-2 w-9" aria-label="Quitar" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {parsedItems.map((it, idx) => (
                    <tr key={it.key} className="bg-white">
                      <td className="py-1.5 px-2 align-top">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          aria-label={`Cantidad ítem ${idx + 1}`}
                          value={it.cantidad}
                          onChange={(e) => updateLineItem(it.key, { cantidad: e.target.value })}
                          className="w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
                        />
                      </td>
                      <td className="py-1.5 px-2 align-top">
                        <select
                          aria-label={`Unidad ítem ${idx + 1}`}
                          value={it.unidad_medida}
                          onChange={(e) =>
                            updateLineItem(it.key, { unidad_medida: e.target.value })
                          }
                          className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
                        >
                          {UNIDADES_MEDIDA.map((u) => (
                            <option key={u.code} value={u.code}>
                              {u.code}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-1.5 px-2 align-top space-y-1">
                        <input
                          type="text"
                          list="invoice-products-catalog"
                          aria-label={`Descripción ítem ${idx + 1}`}
                          value={it.descripcion}
                          onChange={(e) => handleApplyCatalogProduct(it.key, e.target.value)}
                          placeholder="Buscar en catálogo o escribir descripción..."
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
                        />
                        {productos.length > 0 && (
                          <select
                            aria-label={`Elegir producto de catálogo para ítem ${idx + 1}`}
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                handleApplyCatalogProduct(it.key, e.target.value);
                              }
                            }}
                            className="w-full px-2 py-1 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded focus:outline-none"
                          >
                            <option value="">↳ Cargar rápido desde productos.csv...</option>
                            {productos.map((p) => (
                              <option key={p.id} value={p.id}>
                                [{p.codigo}] {p.descripcion} ({p.unidad_medida} ·{' '}
                                {formatCurrency(p.precio_unitario, p.moneda)})
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="py-1.5 px-2 align-top">
                        <input
                          type="number"
                          step="0.0001"
                          min="0"
                          aria-label={`Precio unitario ítem ${idx + 1}`}
                          value={it.precio_unitario}
                          onChange={(e) =>
                            updateLineItem(it.key, { precio_unitario: e.target.value })
                          }
                          placeholder="0.0000"
                          className="w-full px-2 py-1.5 text-xs text-right font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right align-top font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(it.importe, moneda)}
                      </td>
                      <td className="py-1.5 px-2 text-right align-top">
                        <button
                          type="button"
                          disabled={items.length <= 1}
                          onClick={() => removeLineItem(it.key)}
                          aria-label={`Quitar ítem ${idx + 1}`}
                          className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. Totals Summary + Real-time USD -> PEN Conversion */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label htmlFor="invoice-obs" className="block text-xs font-medium text-slate-700 mb-1">
                Observaciones / Orden de Compra / Servicio
              </label>
              <textarea
                id="invoice-obs"
                rows={3}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej. Referencia O/S 0001-0084571, cuenta de detracción o condición especial..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Op. Gravada (Subtotal)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(totals.subtotal, moneda)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>IGV (18%)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatCurrency(totals.igv, moneda)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm">
                <span className="font-semibold text-slate-900">Total General</span>
                <span className="font-mono tabular-nums font-bold text-slate-900">
                  {formatCurrency(totals.importe_total, moneda)}
                </span>
              </div>

              {moneda === 'USD' && (
                <div className="pt-2.5 mt-2 border-t border-blue-200/80 bg-blue-50/60 -mx-4 -mb-4 px-4 py-3 rounded-b-xl space-y-1">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Conversión informativa a Soles (TC: {penConversion.tipo_cambio.toFixed(3)})
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-700">
                    <div>
                      <span className="block text-slate-500">Subtotal S/</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {formatCurrency(penConversion.subtotal_pen, 'PEN')}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-500">IGV S/</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {formatCurrency(penConversion.igv_pen, 'PEN')}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-500">Total S/</span>
                      <strong className="font-mono tabular-nums text-blue-800">
                        {formatCurrency(penConversion.total_pen, 'PEN')}
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer with Dual Save Options */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/70 rounded-b-xl flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancelar
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSaveAction(false)}
              className="px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Solo Registrar
            </button>
            <button
              type="button"
              onClick={() => handleSaveAction(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <FileDown className="w-4 h-4 shrink-0" />
              <span>Guardar y Generar PDF + XML</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
