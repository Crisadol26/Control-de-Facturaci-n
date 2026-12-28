import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CompraCalculada } from '../types/models';
import { formatCurrency, round2 } from '../utils/finance';

interface PurchasePaymentModalProps {
  compra: CompraCalculada | null;
  onClose: () => void;
  onConfirmPayment: (idCompra: string, nuevoMontoPagado: number, notaPago?: string) => void;
}

export function PurchasePaymentModal({
  compra,
  onClose,
  onConfirmPayment,
}: PurchasePaymentModalProps) {
  const [abonoInput, setAbonoInput] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!compra) return;
    setAbonoInput(compra.saldo_pendiente.toFixed(2));
    setNota('');
    setError(null);
  }, [compra]);

  if (!compra) return null;

  const setPreset = (percent: number) => {
    const val = round2(compra.saldo_pendiente * (percent / 100));
    setAbonoInput(val.toFixed(2));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const abono = round2(Number(abonoInput));
    if (!Number.isFinite(abono) || abono <= 0) {
      setError('Ingresa un monto pagado mayor a 0.');
      return;
    }

    if (abono > round2(compra.saldo_pendiente + 0.001)) {
      setError(
        `El monto supera el saldo por pagar (${formatCurrency(
          compra.saldo_pendiente,
          compra.moneda
        )}).`
      );
      return;
    }

    const totalPagado = Math.min(
      compra.importe_total,
      round2(compra.monto_pagado + abono)
    );
    onConfirmPayment(compra.id, totalPagado, nota.trim() || undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-pay-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="purchase-pay-modal-title" className="text-base font-semibold text-slate-900">
              Registrar pago a proveedor ·{' '}
              <span className="font-mono">{compra.serie_numero}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {compra.razon_social} ({compra.ruc_proveedor})
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar modal de pago de compra"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
            <div>
              <span className="text-slate-500 block">Total Compra</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(compra.importe_total, compra.moneda)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Ya Pagado</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {formatCurrency(compra.monto_pagado, compra.moneda)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Saldo Por Pagar</span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {formatCurrency(compra.saldo_pendiente, compra.moneda)}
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

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1">Monto rápido:</span>
            <button
              type="button"
              onClick={() => setPreset(100)}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              Pagar total (100%)
            </button>
            <button
              type="button"
              onClick={() => setPreset(50)}
              className="px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              50%
            </button>
          </div>

          <div>
            <label
              htmlFor="compra-pago-monto"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Monto pagado ({compra.moneda}) *
            </label>
            <input
              id="compra-pago-monto"
              type="number"
              step="0.01"
              min="0.01"
              max={compra.saldo_pendiente}
              required
              value={abonoInput}
              onChange={(e) => setAbonoInput(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="compra-pago-nota"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Referencia / N° Operación (se añade a observaciones)
            </label>
            <input
              id="compra-pago-nota"
              type="text"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Ej. Transf. BCP #88412"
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
              Confirmar pago
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
