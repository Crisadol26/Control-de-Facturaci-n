import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  FolderCheck,
  FolderOpen,
  Send,
  X,
} from 'lucide-react';
import type { EmpresaConfig, FacturaCalculada } from '../types/models';
import { formatCurrency, formatDatePE, getTodayISO, isValidRuc } from '../utils/finance';
import { buildSfsBaseFileName } from '../utils/sfsGenerator';

export type SfsExportModalMode =
  | { kind: 'single-confirm'; factura: FacturaCalculada }
  | {
      kind: 'batch';
      facturas: readonly FacturaCalculada[];
      scopeLabel: string;
    };

interface SfsExportModalProps {
  modalState: SfsExportModalMode | null;
  empresaConfig: EmpresaConfig;
  sfsFolderName: string | null;
  isExporting: boolean;
  onClose: () => void;
  onLinkSfsFolder: () => void;
  onConfirmExport: (facturasToExport: readonly FacturaCalculada[]) => void;
}

export function SfsExportModal({
  modalState,
  empresaConfig,
  sfsFolderName,
  isExporting,
  onClose,
  onLinkSfsFolder,
  onConfirmExport,
}: SfsExportModalProps) {
  const [onlyToday, setOnlyToday] = useState(false);
  const [includeAlreadyExported, setIncludeAlreadyExported] = useState(false);

  useEffect(() => {
    if (modalState) {
      setOnlyToday(false);
      setIncludeAlreadyExported(false);
    }
  }, [modalState]);

  const todayISO = getTodayISO();
  const hasValidEmisorRuc = isValidRuc((empresaConfig.ruc || '').replace(/\D/g, ''));

  const batchSummary = useMemo(() => {
    if (!modalState || modalState.kind !== 'batch') return null;
    const scoped = onlyToday
      ? modalState.facturas.filter((f) => f.fecha_emision === todayISO)
      : [...modalState.facturas];

    const borradores = scoped.filter((f) => f.estado_sunat === 'Borrador');
    const yaEnviadas = scoped.filter((f) => f.estado_sunat !== 'Borrador');
    const toExport = includeAlreadyExported ? scoped : borradores;

    return {
      scopedCount: scoped.length,
      borradores,
      yaEnviadas,
      toExport,
    };
  }, [modalState, onlyToday, includeAlreadyExported, todayISO]);

  if (!modalState) return null;

  const destinationBanner = sfsFolderName ? (
    <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
      <div className="flex items-center gap-2 min-w-0">
        <FolderCheck className="w-4 h-4 text-emerald-700 shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold truncate">
            Guardado directo en carpeta DATA del SFS: {sfsFolderName}
          </p>
          <p className="text-[11px] text-emerald-800">
            Se escribirán los archivos planos <code className="font-mono">.CAB .DET .TRI .LEY</code> (UTF-8) directamente en disco.
          </p>
        </div>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
      <div className="flex items-center gap-2 min-w-0">
        <Archive className="w-4 h-4 text-slate-600 shrink-0" />
        <div>
          <p className="font-semibold text-slate-900">
            Modo fallback: descarga automática en archivo .ZIP
          </p>
          <p className="text-[11px] text-slate-500">
            Carpeta <code className="font-mono">sunat_archivos\sfs\DATA\</code> no vinculada. Puedes descomprimir el .ZIP en DATA o vincularla ahora.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onLinkSfsFolder}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
      >
        <FolderOpen className="w-3.5 h-3.5" />
        <span>Vincular DATA SFS</span>
      </button>
    </div>
  );

  if (modalState.kind === 'single-confirm') {
    const { factura } = modalState;
    const baseName = buildSfsBaseFileName(empresaConfig.ruc, factura.serie_numero);

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sfs-single-modal-title"
      >
        <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <h2 id="sfs-single-modal-title" className="text-sm font-semibold text-slate-900">
                Factura ya procesada para SUNAT ({factura.estado_sunat})
              </h2>
            </div>
            <button
              type="button"
              aria-label="Cerrar aviso SFS"
              onClick={onClose}
              className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs text-slate-700">
            <p>
              La factura <strong className="font-mono text-slate-900">{factura.serie_numero}</strong>{' '}
              ({factura.razon_social} ·{' '}
              <span className="font-mono">{formatCurrency(factura.importe_total, factura.moneda)}</span>)
              ya tiene estado SUNAT{' '}
              <strong className="text-slate-900">{factura.estado_sunat}</strong>. Para evitar enviar
              dos veces el mismo comprobante al Facturador SUNAT (SFS), confirma si deseas volver a
              generar sus 4 archivos planos.
            </p>

            {!hasValidEmisorRuc && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 font-medium"
              >
                Configura el RUC de tu empresa (11 dígitos) en Configuración antes de exportar archivos SFS.
              </div>
            )}

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-700 space-y-1">
              <p className="font-sans text-[11px] font-semibold text-slate-600">
                Archivos a generar:
              </p>
              <p>{baseName}.CAB</p>
              <p>{baseName}.DET</p>
              <p>{baseName}.TRI</p>
              <p>{baseName}.LEY</p>
            </div>

            {destinationBanner}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!hasValidEmisorRuc || isExporting}
              onClick={() => onConfirmExport([factura])}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Exportando...' : 'Re-exportar al SFS'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Batch modal
  const summary = batchSummary!;
  const totalFiles = summary.toExport.length * 4;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sfs-batch-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-auto max-h-[90vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="sfs-batch-modal-title" className="text-sm font-semibold text-slate-900">
              Exportar lote para Facturador SUNAT (SFS — Facturas Tipo 01)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Alcance actual: <strong className="text-slate-700">{modalState.scopeLabel}</strong> ·
              Genera 4 archivos planos (<code className="font-mono">.CAB .DET .TRI .LEY</code>) por factura.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar exportación de lote SFS"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {!hasValidEmisorRuc && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 font-medium"
            >
              Configura el RUC de tu empresa (11 dígitos) en Configuración antes de exportar archivos SFS.
            </div>
          )}

          {destinationBanner}

          {/* Controls: today filter + duplicate protection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={onlyToday}
                onChange={(e) => setOnlyToday(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
              />
              <span>
                <strong className="block text-slate-900">Solo emitidas hoy ({formatDatePE(todayISO)})</strong>
                <span className="text-[11px] text-slate-500">
                  Limita el lote únicamente a las facturas con fecha de emisión de hoy.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={includeAlreadyExported}
                onChange={(e) => setIncludeAlreadyExported(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
              />
              <span>
                <strong className="block text-slate-900">Incluir ya exportadas / aceptadas</strong>
                <span className="text-[11px] text-slate-500">
                  Desactivado por defecto para evitar enviar dos veces la misma factura.
                </span>
              </span>
            </label>
          </div>

          {/* Summary counts */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Pendientes (Borrador)</span>
              <strong className="text-base font-mono tabular-nums text-slate-900">
                {summary.borradores.length}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-[11px] text-slate-500 block">Ya enviadas / aceptadas</span>
              <strong className="text-base font-mono tabular-nums text-slate-700">
                {summary.yaEnviadas.length}
              </strong>
            </div>
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
              <span className="text-[11px] text-blue-700 block">A exportar ahora</span>
              <strong className="text-base font-mono tabular-nums text-blue-900">
                {summary.toExport.length} ({totalFiles} arch.)
              </strong>
            </div>
          </div>

          {/* Preview list */}
          {summary.toExport.length === 0 ? (
            <div className="p-5 rounded-lg border border-dashed border-slate-300 text-center space-y-1">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
              <p className="font-semibold text-slate-900">
                No hay facturas en estado Borrador dentro de este alcance
              </p>
              <p className="text-[11px] text-slate-500">
                {summary.yaEnviadas.length > 0
                  ? 'Todas las facturas del alcance ya figuran como Exportado SFS o Aceptado SUNAT. Activa "Incluir ya exportadas / aceptadas" si deseas volver a generarlas.'
                  : 'Ajusta los filtros o desactiva "Solo emitidas hoy" para incluir más comprobantes.'}
              </p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 flex items-center justify-between">
                <span>Comprobantes y nomenclatura SFS a generar</span>
                <span className="font-mono">{totalFiles} archivos planos</span>
              </div>
              <ul className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                {summary.toExport.map((f) => {
                  const baseName = buildSfsBaseFileName(empresaConfig.ruc, f.serie_numero);
                  return (
                    <li
                      key={f.id}
                      className="px-3 py-2 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-slate-900 truncate">
                          {baseName}.{'{CAB,DET,TRI,LEY}'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {f.razon_social} · {formatDatePE(f.fecha_emision)} ·{' '}
                          <span className="font-mono">{f.estado_sunat}</span>
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                        {formatCurrency(f.importe_total, f.moneda)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Al exportar, las facturas en Borrador pasarán automáticamente a{' '}
            <strong className="text-slate-700">Exportado SFS</strong>.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!hasValidEmisorRuc || summary.toExport.length === 0 || isExporting}
              onClick={() => onConfirmExport(summary.toExport)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isExporting
                  ? 'Exportando...'
                  : sfsFolderName
                  ? `Guardar ${summary.toExport.length} en DATA SFS`
                  : `Descargar ZIP (${summary.toExport.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
