import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  MEDIOS_PAGO,
  type FacturaCalculada,
  type MedioPago,
  type Pago,
} from '../types/models';
import {
  formatCurrency,
  generateId,
  getTodayISO,
  round2,
} from '../utils/finance';

interface PaymentModalProps {
  factura: FacturaCalculada | null;
  onClose: () => void;
  onSavePayment: (pago: Pago) => void;
}

export function PaymentModal({ factura, onClose, onSavePayment }: PaymentModalProps) {
  const todayISO = getTodayISO();

  const [fechaPago, setFechaPago] = useState(todayISO);
  const [montoInput, setMontoInput] = useState('');
  const [medioPago, setMedioPago] = useState<MedioPago>('Transferencia');
  const [nroOperacion, setNroOperacion] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!factura) return;
    setFechaPago(todayISO);
    setMontoInput(factura.saldo_pendiente.toFixed(2));
    setMedioPago('Transferencia');
    setNroOperacion('');
    setObservaciones('');
    setError(null);
  }, [factura, todayISO]);

  if (!factura) return null;

  const setPresetPercent = (percent: number, label?: string, method?: MedioPago) => {
    const base =
      label === 'Detracción'
        ? factura.importe_total * (percent / 100)
        : factura.saldo_pendiente * (percent / 100);
    const capped = Math.min(factura.saldo_pendiente, round2(base));
    setMontoInput(capped.toFixed(2));
    if (method) setMedioPago(method);
    if (label === 'Detracción') {
      setObservaciones(`Constancia de detracción SPOT ${percent}%`);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const monto = round2(Number(montoInput));
    if (!Number.isFinite(monto) || monto <= 0) {
      setError('Ingresa un monto de pago mayor a 0.');
      return;
    }

    if (monto > round2(factura.saldo_pendiente + 0.001)) {
      setError(
        `El monto supera el saldo pendiente (${formatCurrency(
          factura.saldo_pendiente,
          factura.moneda
        )}).`
      );
      return;
    }

    if (!fechaPago) {
      setError('Selecciona una fecha de pago válida.');
      return;
    }

    const nuevoPago: Pago = {
      id_pago: generateId('pag'),
      id_factura: factura.id,
      serie_numero: factura.serie_numero,
      fecha_pago: fechaPago,
      monto,
      moneda: factura.moneda,
      medio_pago: medioPago,
      nro_operacion: nroOperacion.trim(),
      observaciones: observaciones.trim(),
    };

    onSavePayment(nuevoPago);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 id="payment-modal-title" className="text-base font-semibold text-slate-900">
              Registrar pago · <span className="font-mono">{factura.serie_numero}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-sm">
              {factura.razon_social} ({factura.ruc_cliente})
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar modal de pago"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Balance summary */}
          <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
            <div>
              <span className="text-slate-500 block">Total Factura</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(factura.importe_total, factura.moneda)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Pagado</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {formatCurrency(factura.monto_pagado, factura.moneda)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Saldo Pendiente</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatCurrency(factura.saldo_pendiente, factura.moneda)}
              </span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          {/* Quick Amount Shortcuts */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1">Monto rápido:</span>
            <button
              type="button"
              onClick={() => setPresetPercent(100)}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              Saldo total (100%)
            </button>
            <button
              type="button"
              onClick={() => setPresetPercent(50)}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              50%
            </button>
            <button
              type="button"
              onClick={() => setPresetPercent(12, 'Detracción', 'Detracción')}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              Detracción 12%
            </button>
            <button
              type="button"
              onClick={() => setPresetPercent(10, 'Detracción', 'Detracción')}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              Detracción 10%
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pago-monto" className="block text-xs font-medium text-slate-700 mb-1">
                Monto a abonar ({factura.moneda}) *
              </label>
              <input
                id="pago-monto"
                type="number"
                step="0.01"
                min="0.01"
                max={factura.saldo_pendiente}
                required
                value={montoInput}
                onChange={(e) => setMontoInput(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="pago-fecha" className="block text-xs font-medium text-slate-700 mb-1">
                Fecha de Pago *
              </label>
              <input
                id="pago-fecha"
                type="date"
                required
                value={fechaPago}
                onChange={(e) => setFechaPago(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pago-medio" className="block text-xs font-medium text-slate-700 mb-1">
                Medio de Pago *
              </label>
              <select
                id="pago-medio"
                value={medioPago}
                onChange={(e) => setMedioPago(e.target.value as MedioPago)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {MEDIOS_PAGO.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="pago-operacion" className="block text-xs font-medium text-slate-700 mb-1">
                N° de Operación / Constancia
              </label>
              <input
                id="pago-operacion"
                type="text"
                value={nroOperacion}
                onChange={(e) => setNroOperacion(e.target.value)}
                placeholder="Ej. BCP-4920183"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pago-obs" className="block text-xs font-medium text-slate-700 mb-1">
              Observaciones
            </label>
            <input
              id="pago-obs"
              type="text"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Abono parcial, cancelación final, constancia SPOT..."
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
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
            >
              Confirmar abono
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
