import {
  AlertTriangle,
  ArrowRight,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  History,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  isFileSystemAccessSupported,
  isInsideIframe,
  type FSADirectoryHandle,
} from '../services/fileSystemStorage';

interface FolderConnectScreenProps {
  savedHandle: FSADirectoryHandle | null;
  isBusy: boolean;
  errorMessage: string | null;
  onSelectFolder: () => void;
  onReconnectSaved: () => void;
  onEnterDemoMode: (withSeedData: boolean) => void;
}

export function FolderConnectScreen({
  savedHandle,
  isBusy,
  errorMessage,
  onSelectFolder,
  onReconnectSaved,
  onEnterDemoMode,
}: FolderConnectScreenProps) {
  const fsaSupported = isFileSystemAccessSupported();
  const inIframe = isInsideIframe();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8 sm:px-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm tracking-tight">
            FC
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FactuControl
          </span>
        </div>
        <span className="text-xs text-slate-500">
          Facturación y Cobranzas · Perú (PEN / USD)
        </span>
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left column: Value proposition & primary folder action */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-blue-700 tracking-wide">
                Almacenamiento local directo · Sin servidores externos
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Vincula tu carpeta de trabajo para empezar
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                FactuControl lee y guarda automáticamente tus registros en archivos CSV compatibles con Excel en español (<code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">clientes.csv</code>, <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">facturas.csv</code> y <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">pagos.csv</code>) directamente en tu disco duro.
              </p>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
              >
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-red-900">No se pudo vincular la carpeta</p>
                  <p className="text-red-800 leading-relaxed">{errorMessage}</p>
                </div>
              </div>
            )}

            {(inIframe || !fsaSupported) && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {!fsaSupported
                      ? 'Navegador sin File System Access API'
                      : 'Vista previa embebida detectada'}
                  </p>
                  <p className="text-amber-800 leading-relaxed">
                    {!fsaSupported
                      ? 'Para guardar directamente en carpetas del disco duro utiliza Google Chrome o Microsoft Edge en escritorio. Puedes probar la interfaz ahora en Modo Demo.'
                      : 'Los navegadores restringen el selector de carpetas locales dentro de vistas previas embebidas (iframe). Abre la aplicación en localhost o en una pestaña directa para vincular tu carpeta, o usa el Modo Demo para probar todas las funciones.'}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3 pt-1">
              {savedHandle && fsaSupported && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onReconnectSaved}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <History className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">
                    Reconectar carpeta: {savedHandle.name}
                  </span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isBusy || !fsaSupported}
                  onClick={onSelectFolder}
                  className={`inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    savedHandle && fsaSupported
                      ? 'bg-white border border-slate-300 text-slate-900 hover:bg-slate-100'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">
                    {isBusy ? 'Conectando carpeta...' : 'Seleccionar carpeta de guardado'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onEnterDemoMode(true)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold text-sm transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 shrink-0 text-blue-700" />
                  <span className="whitespace-nowrap">Modo Demo (con datos de prueba)</span>
                </button>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onEnterDemoMode(false)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 underline underline-offset-4 transition-colors cursor-pointer"
                >
                  Abrir Modo Demo vacío (solo en memoria)
                </button>
              </div>
            </div>
          </div>

          {/* Right column: Structured specification card */}
          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="pb-4 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">
                  Estructura de archivos generada
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Si los archivos no existen en la carpeta elegida, se crearán automáticamente.
                </p>
              </div>

              <ul className="space-y-4 text-sm">
                <li className="flex items-start gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      clientes.csv
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Maestro de clientes con RUC de 11 dígitos, contacto y días de crédito por defecto.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      facturas.csv
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Registro de comprobantes PEN y USD, desglose IGV 18%, vencimientos y estado.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      pagos.csv
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Historial de abonos totales, parciales y detracciones con N° de operación.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-mono text-xs font-semibold text-slate-900">
                      productos.csv · factura_items.csv · compras.csv · proveedores.csv · config.json
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Catálogo de productos, detalle por ítems de factura, crédito fiscal de compras, tipo de cambio y datos de tu empresa para PDF/XML.
                    </p>
                  </div>
                </li>
              </ul>

              <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Separador punto y coma (;) con UTF-8 BOM listo para Excel</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>100% offline-first: tus datos nunca salen de tu computadora</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-6 border-t border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
        <span>Compatible con Google Chrome y Microsoft Edge (File System Access API)</span>
        <span>Monedas soportadas: Soles (S/) y Dólares (US$)</span>
      </footer>
    </div>
  );
}
