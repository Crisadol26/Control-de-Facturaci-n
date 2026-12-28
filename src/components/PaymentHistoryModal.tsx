import { useState } from 'react';
import { CreditCard, Trash2, X } from 'lucide-react';
import type { FacturaCalculada } from '../types/models';
import { formatCurrency, formatDatePE } from '../utils/finance';

interface PaymentHistoryModalProps {
  factura: FacturaCalculada | null;
  onClose: () => void;
  onDeletePayment: (idPago: string) => void;
  onOpenNewPayment: (factura: FacturaCalculada) => void;
}

export function PaymentHistoryModal({
  factura,
  onClose,
  onDeletePayment,
  onOpenNewPayment,
}: PaymentHistoryModalProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!factura) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="history-modal-title" className="text-base font-semibold text-slate-900">
              Historial de pagos · <span className="font-mono">{factura.serie_numero}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {factura.razon_social} · RUC {factura.ruc_cliente}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar historial de pagos"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
            <div>
              <span className="text-slate-500 block">Importe Total</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(factura.importe_total, factura.moneda)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Total Pagado</span>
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
            <div>
              <span className="text-slate-500 block">Estado actual</span>
              <span className="font-semibold text-slate-900">{factura.estado}</span>
            </div>
          </div>

          {factura.pagos.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Esta factura todavía no registra ningún pago o abono.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">Medio de Pago</th>
                    <th className="py-2.5 px-3">N° Operación</th>
                    <th className="py-2.5 px-3">Observaciones</th>
                    <th className="py-2.5 px-3 text-right">Monto</th>
                    <th className="py-2.5 px-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {factura.pagos.map((p) => (
                    <tr key={p.id_pago} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                        {formatDatePE(p.fecha_pago)}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-900 whitespace-nowrap">
                        {p.medio_pago}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {p.nro_operacion || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 max-w-[180px] truncate" title={p.observaciones}>
                        {p.observaciones || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatCurrency(p.monto, p.moneda)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {confirmDeleteId === p.id_pago ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePayment(p.id_pago);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                            >
                              Eliminar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Eliminar pago ${p.nro_operacion || p.id_pago} de ${formatCurrency(p.monto, p.moneda)}`}
                            onClick={() => setConfirmDeleteId(p.id_pago)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div>
              {factura.saldo_pendiente > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenNewPayment(factura);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Registrar nuevo pago</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
