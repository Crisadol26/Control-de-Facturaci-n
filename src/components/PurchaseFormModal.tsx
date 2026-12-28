import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import {
  DIAS_CREDITO_PRESETS,
  TIPOS_GASTO,
  type Compra,
  type Moneda,
  type Proveedor,
} from '../types/models';
import {
  addDaysISO,
  calculateIGVBreakdown,
  computePenConversion,
  formatCurrency,
  formatDatePE,
  generateId,
  getTodayISO,
  round3,
} from '../utils/finance';

interface PurchaseFormModalProps {
  isOpen: boolean;
  editingCompra: Compra | null;
  proveedores: readonly Proveedor[];
  defaultTipoCambio: number;
  onClose: () => void;
  onSave: (compra: Compra, isEdit: boolean) => void;
}

export function PurchaseFormModal({
  isOpen,
  editingCompra,
  proveedores,
  defaultTipoCambio,
  onClose,
  onSave,
}: PurchaseFormModalProps) {
  const todayISO = getTodayISO();

  const [serieNumero, setSerieNumero] = useState('');
  const [fechaEmision, setFechaEmision] = useState(todayISO);
  const [selectedProvId, setSelectedProvId] = useState('');
  const [provSearch, setProvSearch] = useState('');
  const [rucProveedor, setRucProveedor] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [tipoGasto, setTipoGasto] = useState<string>('Insumos');
  const [diasCredito, setDiasCredito] = useState<number>(30);
  const [moneda, setMoneda] = useState<Moneda>('PEN');
  const [tipoCambioInput, setTipoCambioInput] = useState<string>(
    round3(defaultTipoCambio > 0 ? defaultTipoCambio : 3.75).toFixed(3)
  );
  const [importeTotalInput, setImporteTotalInput] = useState('');
  const [marcarPagada, setMarcarPagada] = useState(false);
  const [observaciones, setObservaciones] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setProvSearch('');
    const safeDefaultTc = round3(defaultTipoCambio > 0 ? defaultTipoCambio : 3.75).toFixed(3);

    if (editingCompra) {
      setSerieNumero(editingCompra.serie_numero);
      setFechaEmision(editingCompra.fecha_emision);
      const matched = proveedores.find((p) => p.ruc === editingCompra.ruc_proveedor);
      setSelectedProvId(matched?.id ?? '');
      setRucProveedor(editingCompra.ruc_proveedor);
      setRazonSocial(editingCompra.razon_social);
      setTipoGasto(editingCompra.tipo_gasto || 'Varios');
      setDiasCredito(editingCompra.dias_credito);
      setMoneda(editingCompra.moneda);
      setTipoCambioInput(
        editingCompra.moneda === 'USD'
          ? round3(editingCompra.tipo_cambio > 0 ? editingCompra.tipo_cambio : defaultTipoCambio).toFixed(3)
          : safeDefaultTc
      );
      setImporteTotalInput(String(editingCompra.importe_total));
      setMarcarPagada(editingCompra.monto_pagado >= editingCompra.importe_total);
      setObservaciones(editingCompra.observaciones);
    } else {
      setSerieNumero('');
      setFechaEmision(todayISO);
      setSelectedProvId('');
      setRucProveedor('');
      setRazonSocial('');
      setTipoGasto('Insumos');
      setDiasCredito(30);
      setMoneda('PEN');
      setTipoCambioInput(safeDefaultTc);
      setImporteTotalInput('');
      setMarcarPagada(false);
      setObservaciones('');
    }
  }, [isOpen, editingCompra, proveedores, todayISO, defaultTipoCambio]);

  const filteredProveedores = useMemo(() => {
    const q = provSearch.trim().toLowerCase();
    if (!q) return proveedores;
    return proveedores.filter(
      (p) =>
        p.ruc.toLowerCase().includes(q) || p.razon_social.toLowerCase().includes(q)
    );
  }, [proveedores, provSearch]);

  const handleSelectProveedor = (provId: string) => {
    setSelectedProvId(provId);
    const prov = proveedores.find((p) => p.id === provId);
    if (prov) {
      setRucProveedor(prov.ruc);
      setRazonSocial(prov.razon_social);
      setDiasCredito(prov.dias_credito_defecto);
    }
  };

  const fechaVencimiento = useMemo(
    () => addDaysISO(fechaEmision, diasCredito),
    [fechaEmision, diasCredito]
  );

  const parsedTotal = Number(importeTotalInput);
  const parsedTc = Number(tipoCambioInput);
  const igvBreakdown = useMemo(
    () =>
      calculateIGVBreakdown(
        Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : 0
      ),
    [parsedTotal]
  );

  const penConversion = useMemo(
    () =>
      computePenConversion(
        igvBreakdown.subtotal,
        igvBreakdown.igv,
        igvBreakdown.importe_total,
        moneda,
        Number.isFinite(parsedTc) && parsedTc > 0 ? parsedTc : 1
      ),
    [igvBreakdown, moneda, parsedTc]
  );

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanSerie = serieNumero.trim().toUpperCase();
    if (!cleanSerie) {
      setFormError('Ingresa la Serie y Número del comprobante de compra (ej. F004-001905).');
      return;
    }

    if (!rucProveedor.trim() || !razonSocial.trim()) {
      setFormError('Selecciona un proveedor o ingresa su RUC y Razón Social.');
      return;
    }

    if (!/^\d{11}$/.test(rucProveedor.trim())) {
      setFormError('El RUC del proveedor debe tener exactamente 11 dígitos.');
      return;
    }

    if (!fechaEmision) {
      setFormError('Selecciona una fecha de emisión válida.');
      return;
    }

    if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
      setFormError('El importe total debe ser mayor a 0.');
      return;
    }

    if (moneda === 'USD' && (!Number.isFinite(parsedTc) || parsedTc <= 0)) {
      setFormError('Ingresa un Tipo de Cambio (TC) válido mayor a 0 para compras en dólares (ej. 3.755).');
      return;
    }

    const finalPen = computePenConversion(
      igvBreakdown.subtotal,
      igvBreakdown.igv,
      igvBreakdown.importe_total,
      moneda,
      moneda === 'PEN' ? 1 : parsedTc
    );

    const montoPagado = editingCompra
      ? Math.min(igvBreakdown.importe_total, editingCompra.monto_pagado)
      : marcarPagada
      ? igvBreakdown.importe_total
      : 0;

    const compra: Compra = {
      id: editingCompra?.id ?? generateId('com'),
      serie_numero: cleanSerie,
      fecha_emision: fechaEmision,
      ruc_proveedor: rucProveedor.trim(),
      razon_social: razonSocial.trim(),
      tipo_gasto: tipoGasto || 'Varios',
      dias_credito: Math.max(0, Math.trunc(diasCredito)),
      fecha_vencimiento: fechaVencimiento,
      moneda,
      importe_total: igvBreakdown.importe_total,
      subtotal: igvBreakdown.subtotal,
      igv_credito_fiscal: igvBreakdown.igv,
      tipo_cambio: finalPen.tipo_cambio,
      total_pen: finalPen.total_pen,
      igv_credito_fiscal_pen: finalPen.igv_pen,
      estado_pago: montoPagado >= igvBreakdown.importe_total ? 'Pagado' : 'Pendiente',
      monto_pagado: montoPagado,
      observaciones: observaciones.trim(),
    };

    onSave(compra, Boolean(editingCompra));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="purchase-modal-title" className="text-base font-semibold text-slate-900">
              {editingCompra
                ? `Editar compra ${editingCompra.serie_numero}`
                : 'Registrar factura de compra / gasto'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Calcula automáticamente el IGV Crédito Fiscal (18%) y fecha de vencimiento.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar formulario de compra"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
            >
              {formError}
            </div>
          )}

          {/* Provider Picker */}
          <div className="space-y-2">
            <label
              htmlFor="purchase-provider-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Proveedor (vinculado a proveedores.csv)
            </label>
            {proveedores.length > 0 ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={provSearch}
                    onChange={(e) => setProvSearch(e.target.value)}
                    placeholder="Buscar proveedor por RUC o Razón Social..."
                    aria-label="Filtrar lista de proveedores"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <select
                  id="purchase-provider-select"
                  value={selectedProvId}
                  onChange={(e) => handleSelectProveedor(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="">-- Seleccionar proveedor --</option>
                  {filteredProveedores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.ruc} · {p.razon_social} (
                      {p.dias_credito_defecto === 0
                        ? 'Contado'
                        : `${p.dias_credito_defecto} días`}
                      )
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                Aún no hay proveedores en proveedores.csv. Ingresa los datos manualmente abajo o crea proveedores en la pestaña Proveedores.
              </p>
            )}
          </div>

          {/* RUC + Razón Social */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="compra-ruc" className="block text-xs font-medium text-slate-700 mb-1">
                RUC Proveedor (11 dígitos) *
              </label>
              <input
                id="compra-ruc"
                type="text"
                inputMode="numeric"
                maxLength={11}
                required
                value={rucProveedor}
                onChange={(e) => setRucProveedor(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="20504789123"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="compra-razon" className="block text-xs font-medium text-slate-700 mb-1">
                Razón Social del Proveedor *
              </label>
              <input
                id="compra-razon"
                type="text"
                required
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                placeholder="Ej. Suministros Eléctricos Lima S.A.C."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Serie + Tipo Gasto + Fecha Emisión + Días Crédito */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="compra-serie" className="block text-xs font-medium text-slate-700 mb-1">
                Serie y Número *
              </label>
              <input
                id="compra-serie"
                type="text"
                required
                value={serieNumero}
                onChange={(e) => setSerieNumero(e.target.value.toUpperCase())}
                placeholder="F004-001905"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="compra-tipo" className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de Gasto *
              </label>
              <select
                id="compra-tipo"
                value={tipoGasto}
                onChange={(e) => setTipoGasto(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {TIPOS_GASTO.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="compra-emision" className="block text-xs font-medium text-slate-700 mb-1">
                Fecha Emisión *
              </label>
              <input
                id="compra-emision"
                type="date"
                required
                value={fechaEmision}
                onChange={(e) => setFechaEmision(e.target.value)}
                className="w-full px-2.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="compra-dias" className="block text-xs font-medium text-slate-700 mb-1">
                Días Crédito
              </label>
              <input
                id="compra-dias"
                type="number"
                min={0}
                max={365}
                value={diasCredito}
                onChange={(e) => setDiasCredito(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Credit Presets + Calculated Due Date */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">Plazo rápido:</span>
              {DIAS_CREDITO_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiasCredito(d)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    diasCredito === d
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {d === 0 ? 'Contado' : `${d}d`}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-700">
              Vencimiento:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatDatePE(fechaVencimiento)}
              </strong>
            </div>
          </div>

          {/* Moneda + Tipo de Cambio (USD) + Importe Total */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className={moneda === 'USD' ? 'sm:col-span-4' : 'sm:col-span-4'}>
              <label htmlFor="compra-moneda" className="block text-xs font-medium text-slate-700 mb-1">
                Moneda *
              </label>
              <select
                id="compra-moneda"
                value={moneda}
                onChange={(e) => setMoneda(e.target.value as Moneda)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="PEN">Soles (PEN - S/)</option>
                <option value="USD">Dólares (USD - US$)</option>
              </select>
            </div>

            {moneda === 'USD' && (
              <div className="sm:col-span-3">
                <label htmlFor="compra-tc" className="block text-xs font-medium text-slate-700 mb-1">
                  Tipo de Cambio (TC) *
                </label>
                <input
                  id="compra-tc"
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={tipoCambioInput}
                  onChange={(e) => setTipoCambioInput(e.target.value)}
                  placeholder="3.755"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            <div className={moneda === 'USD' ? 'sm:col-span-5' : 'sm:col-span-8'}>
              <label htmlFor="compra-total" className="block text-xs font-medium text-slate-700 mb-1">
                Importe Total (Inc. IGV 18%) *
              </label>
              <input
                id="compra-total"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={importeTotalInput}
                onChange={(e) => setImporteTotalInput(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* IGV Crédito Fiscal Breakdown + Live PEN Conversion for USD */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <span className="text-slate-500 block">Subtotal (Base)</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 text-sm">
                  {formatCurrency(igvBreakdown.subtotal, moneda)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">IGV Crédito Fiscal (18%)</span>
                <span className="font-mono tabular-nums font-semibold text-blue-700 text-sm">
                  {formatCurrency(igvBreakdown.igv, moneda)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Total Compra</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                  {formatCurrency(igvBreakdown.importe_total, moneda)}
                </span>
              </div>
            </div>

            {moneda === 'USD' && (
              <div className="pt-2 border-t border-slate-200/80 grid grid-cols-3 gap-3 text-[11px] text-slate-600">
                <div>
                  <span className="text-slate-500 block">Equiv. Base (S/)</span>
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {formatCurrency(penConversion.subtotal_pen, 'PEN')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">IGV Créd. SUNAT (S/)</span>
                  <span className="font-mono tabular-nums font-semibold text-blue-700">
                    {formatCurrency(penConversion.igv_pen, 'PEN')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">
                    Equiv. Total (TC {penConversion.tipo_cambio.toFixed(3)})
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {formatCurrency(penConversion.total_pen, 'PEN')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {!editingCompra && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={marcarPagada}
                onChange={(e) => setMarcarPagada(e.target.checked)}
                className="rounded border-slate-300 text-slate-900 focus:ring-blue-600"
              />
              <span>Marcar esta factura como pagada al contado (saldo S/ 0.00)</span>
            </label>
          )}

          <div>
            <label htmlFor="compra-obs" className="block text-xs font-medium text-slate-700 mb-1">
              Observaciones / Detalle del gasto
            </label>
            <textarea
              id="compra-obs"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Compra de insumos para proyecto, guía de remisión, detracción..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              {editingCompra ? 'Guardar cambios' : 'Guardar compra'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
