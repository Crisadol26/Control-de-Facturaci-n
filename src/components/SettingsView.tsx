import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Archive,
  Building2,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderCheck,
  FolderOpen,
  FolderSync,
  RefreshCw,
  Save,
  Unlink,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_EMPRESA_CONFIG,
  type AppBackupPayload,
  type AppDataSnapshot,
  type EmpresaConfig,
  type StorageMode,
} from '../types/models';
import {
  serializeClientesCsv,
  serializeComprasCsv,
  serializeFacturaItemsCsv,
  serializeFacturasCsv,
  serializePagosCsv,
  serializeProductosCsv,
  serializeProveedoresCsv,
} from '../utils/csv';
import { downloadTextFile } from '../services/fileSystemStorage';
import { getTodayISO, isValidRuc, round3 } from '../utils/finance';

interface SettingsViewProps {
  storageMode: StorageMode;
  folderName: string | null;
  sfsFolderName: string | null;
  savedSfsFolderName: string | null;
  data: AppDataSnapshot;
  isSyncing: boolean;
  onChangeFolder: () => void;
  onRefreshFromFolder: () => void;
  onLinkSfsFolder: () => void;
  onReconnectSfsFolder: () => void;
  onUnlinkSfsFolder: () => void;
  onLoadSeedData: () => void;
  onImportJsonBackup: (snapshot: AppDataSnapshot) => void;
  onSaveEmpresaConfig: (config: EmpresaConfig) => void;
}

export function SettingsView({
  storageMode,
  folderName,
  sfsFolderName,
  savedSfsFolderName,
  data,
  isSyncing,
  onChangeFolder,
  onRefreshFromFolder,
  onLinkSfsFolder,
  onReconnectSfsFolder,
  onUnlinkSfsFolder,
  onLoadSeedData,
  onImportJsonBackup,
  onSaveEmpresaConfig,
}: SettingsViewProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Company config form state
  const [empresaForm, setEmpresaForm] = useState<EmpresaConfig>(data.empresaConfig);
  const [tcInput, setTcInput] = useState<string>(
    round3(data.empresaConfig.tipo_cambio_defecto || 3.75).toFixed(3)
  );

  useEffect(() => {
    setEmpresaForm(data.empresaConfig);
    setTcInput(round3(data.empresaConfig.tipo_cambio_defecto || 3.75).toFixed(3));
  }, [data.empresaConfig]);

  const handleSubmitEmpresa = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);

    const cleanRuc = empresaForm.ruc.replace(/\D/g, '');
    if (cleanRuc && !isValidRuc(cleanRuc)) {
      setErrorMsg('El RUC de tu empresa debe tener exactamente 11 dígitos numéricos.');
      return;
    }

    const parsedTc = Number(tcInput);
    if (!Number.isFinite(parsedTc) || parsedTc <= 0) {
      setErrorMsg('El Tipo de Cambio por defecto debe ser un número mayor a 0 (ej. 3.755).');
      return;
    }

    onSaveEmpresaConfig({
      razon_social: empresaForm.razon_social.trim(),
      ruc: cleanRuc,
      direccion: empresaForm.direccion.trim(),
      telefono: empresaForm.telefono.trim(),
      correo: empresaForm.correo.trim(),
      tipo_cambio_defecto: round3(parsedTc),
    });
    setFeedback(
      storageMode === 'local-folder'
        ? 'Datos de tu empresa y Tipo de Cambio por defecto guardados en config.json.'
        : 'Datos de tu empresa y Tipo de Cambio actualizados en memoria.'
    );
  };

  const handleExportJson = () => {
    const payload: AppBackupPayload = {
      version: '3.0',
      exportedAt: new Date().toISOString(),
      app: 'FactuControl',
      data,
    };
    const fileName = `respaldo_factucontrol_${getTodayISO()}.json`;
    downloadTextFile(
      fileName,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8;'
    );
    setFeedback(`Respaldo completo exportado como ${fileName}.`);
    setErrorMsg(null);
  };

  const handleImportJsonChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<AppBackupPayload> & Partial<AppDataSnapshot>;
      const snapshot = parsed.data ?? parsed;

      if (
        !snapshot ||
        !Array.isArray(snapshot.clientes) ||
        !Array.isArray(snapshot.facturas) ||
        !Array.isArray(snapshot.pagos)
      ) {
        setErrorMsg('El archivo JSON no tiene una estructura válida de respaldo FactuControl.');
        return;
      }

      const facturaItems = Array.isArray(snapshot.facturaItems)
        ? snapshot.facturaItems
        : data.facturaItems;
      const productos = Array.isArray(snapshot.productos)
        ? snapshot.productos
        : data.productos;
      const proveedores = Array.isArray(snapshot.proveedores)
        ? snapshot.proveedores
        : data.proveedores;
      const compras = Array.isArray(snapshot.compras) ? snapshot.compras : data.compras;
      const empresaConfig = snapshot.empresaConfig
        ? { ...DEFAULT_EMPRESA_CONFIG, ...snapshot.empresaConfig }
        : data.empresaConfig;

      onImportJsonBackup({
        clientes: snapshot.clientes,
        facturas: snapshot.facturas,
        facturaItems,
        pagos: snapshot.pagos,
        productos,
        proveedores,
        compras,
        empresaConfig,
      });
      setFeedback(
        `Respaldo importado: ${snapshot.clientes.length} clientes, ${snapshot.facturas.length} facturas, ${productos.length} productos, ${snapshot.pagos.length} pagos y ${compras.length} compras.`
      );
    } catch {
      setErrorMsg('No se pudo leer el archivo JSON. Verifica que sea un JSON válido.');
    } finally {
      if (jsonInputRef.current) {
        jsonInputRef.current.value = '';
      }
    }
  };

  const handleDownloadFile = (
    type:
      | 'clientes'
      | 'facturas'
      | 'factura_items'
      | 'pagos'
      | 'productos'
      | 'proveedores'
      | 'compras'
      | 'config'
  ) => {
    if (type === 'clientes') {
      downloadTextFile('clientes.csv', serializeClientesCsv(data.clientes), 'text/csv;charset=utf-8;');
    } else if (type === 'facturas') {
      downloadTextFile('facturas.csv', serializeFacturasCsv(data.facturas), 'text/csv;charset=utf-8;');
    } else if (type === 'factura_items') {
      downloadTextFile(
        'factura_items.csv',
        serializeFacturaItemsCsv(data.facturaItems),
        'text/csv;charset=utf-8;'
      );
    } else if (type === 'pagos') {
      downloadTextFile('pagos.csv', serializePagosCsv(data.pagos), 'text/csv;charset=utf-8;');
    } else if (type === 'productos') {
      downloadTextFile(
        'productos.csv',
        serializeProductosCsv(data.productos),
        'text/csv;charset=utf-8;'
      );
    } else if (type === 'proveedores') {
      downloadTextFile(
        'proveedores.csv',
        serializeProveedoresCsv(data.proveedores),
        'text/csv;charset=utf-8;'
      );
    } else if (type === 'compras') {
      downloadTextFile('compras.csv', serializeComprasCsv(data.compras), 'text/csv;charset=utf-8;');
    } else {
      downloadTextFile(
        'config.json',
        JSON.stringify(data.empresaConfig, null, 2),
        'application/json;charset=utf-8;'
      );
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {feedback && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-800"
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {/* 1. Datos de mi Empresa (para encabezados PDF -> config.json) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-600" />
            <span>Datos de mi Empresa (para comprobantes PDF)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Esta información se guarda en <code className="font-mono">config.json</code> dentro de tu carpeta local y aparece automáticamente en el encabezado de cada factura PDF y estado de cuenta generado.
          </p>
        </div>

        <form onSubmit={handleSubmitEmpresa} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="emp-razon" className="block text-xs font-medium text-slate-700 mb-1">
                Razón Social de mi Empresa
              </label>
              <input
                id="emp-razon"
                type="text"
                value={empresaForm.razon_social}
                onChange={(e) =>
                  setEmpresaForm((prev) => ({ ...prev, razon_social: e.target.value }))
                }
                placeholder="Ej. Soluciones Industriales del Pacífico S.A.C."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="emp-ruc" className="block text-xs font-medium text-slate-700 mb-1">
                RUC (11 dígitos)
              </label>
              <input
                id="emp-ruc"
                type="text"
                inputMode="numeric"
                maxLength={11}
                value={empresaForm.ruc}
                onChange={(e) =>
                  setEmpresaForm((prev) => ({
                    ...prev,
                    ruc: e.target.value.replace(/\D/g, '').slice(0, 11),
                  }))
                }
                placeholder="20609451280"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="emp-direccion" className="block text-xs font-medium text-slate-700 mb-1">
              Dirección fiscal
            </label>
            <input
              id="emp-direccion"
              type="text"
              value={empresaForm.direccion}
              onChange={(e) =>
                setEmpresaForm((prev) => ({ ...prev, direccion: e.target.value }))
              }
              placeholder="Av. Javier Prado Este 4200, Surco - Lima"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="emp-telefono" className="block text-xs font-medium text-slate-700 mb-1">
                Teléfono
              </label>
              <input
                id="emp-telefono"
                type="text"
                value={empresaForm.telefono}
                onChange={(e) =>
                  setEmpresaForm((prev) => ({ ...prev, telefono: e.target.value }))
                }
                placeholder="+51 987 654 321"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="emp-correo" className="block text-xs font-medium text-slate-700 mb-1">
                Correo de facturación / contacto
              </label>
              <input
                id="emp-correo"
                type="email"
                value={empresaForm.correo}
                onChange={(e) =>
                  setEmpresaForm((prev) => ({ ...prev, correo: e.target.value }))
                }
                placeholder="facturacion@miempresa.pe"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="emp-tc" className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de Cambio defecto (USD → S/)
              </label>
              <input
                id="emp-tc"
                type="number"
                step="0.001"
                min="0.001"
                required
                value={tcInput}
                onChange={(e) => setTcInput(e.target.value)}
                placeholder="3.750"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Guardar configuración</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. Carpeta de trabajo local */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Carpeta de trabajo local (File System Access API)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Los cambios se sincronizan automáticamente en CSV (UTF-8 BOM, separador punto y coma) y <code className="font-mono">config.json</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {storageMode === 'local-folder' && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={onRefreshFromFolder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Recargar desde carpeta</span>
              </button>
            )}
            <button
              type="button"
              onClick={onChangeFolder}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <FolderSync className="w-3.5 h-3.5" />
              <span>
                {storageMode === 'local-folder' ? 'Cambiar carpeta' : 'Vincular carpeta local'}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-slate-500 block">Estado de almacenamiento</span>
            <strong className="text-slate-900 text-sm mt-0.5 block">
              {storageMode === 'local-folder'
                ? `Carpeta: ${folderName}`
                : 'Modo Demo (En Memoria)'}
            </strong>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-slate-500 block">Ventas, ítems y catálogo</span>
            <strong className="text-slate-900 text-sm mt-0.5 block font-mono tabular-nums">
              {data.clientes.length} clientes · {data.facturas.length} facturas · {data.productos.length} productos
            </strong>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-slate-500 block">Pagos y crédito fiscal</span>
            <strong className="text-slate-900 text-sm mt-0.5 block font-mono tabular-nums">
              {data.pagos.length} pagos · {data.compras.length} compras · {data.proveedores.length} prov.
            </strong>
          </div>
        </div>
      </section>

      {/* 2B. Carpeta DATA del Facturador SUNAT (SFS) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              {sfsFolderName ? (
                <FolderCheck className="w-4 h-4 text-emerald-700" />
              ) : (
                <FolderOpen className="w-4 h-4 text-slate-600" />
              )}
              <span>Facturador SUNAT (SFS) — Carpeta DATA</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Opcional: vincula la carpeta <code className="font-mono">sunat_archivos\sfs\DATA\</code> de tu PC para escribir directamente los archivos planos{' '}
              <code className="font-mono">.CAB</code>, <code className="font-mono">.DET</code>,{' '}
              <code className="font-mono">.TRI</code> y <code className="font-mono">.LEY</code> (UTF-8 separados por <code className="font-mono">|</code>). Si no la vinculas, se descargará un archivo <code className="font-mono">.ZIP</code> automáticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!sfsFolderName && savedSfsFolderName && (
              <button
                type="button"
                onClick={onReconnectSfsFolder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-900 whitespace-nowrap cursor-pointer"
              >
                <FolderCheck className="w-3.5 h-3.5" />
                <span>Reconectar: {savedSfsFolderName}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLinkSfsFolder}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>
                {sfsFolderName ? 'Cambiar carpeta DATA del SFS' : 'Vincular carpeta DATA del SFS'}
              </span>
            </button>
            {sfsFolderName && (
              <button
                type="button"
                onClick={onUnlinkSfsFolder}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Desvincular</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div
            className={`p-3.5 rounded-lg border ${
              sfsFolderName
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <span className="text-slate-500 block">Estado de destino SFS</span>
            <strong className="text-slate-900 text-sm mt-0.5 flex items-center gap-1.5">
              {sfsFolderName ? (
                <>
                  <FolderCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Vinculada: {sfsFolderName}</span>
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4 text-slate-600 shrink-0" />
                  <span>No vinculada (modo fallback .ZIP)</span>
                </>
              )}
            </strong>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
            <span className="text-slate-500 block">Nomenclatura generada (Facturas Tipo 01)</span>
            <strong className="text-slate-900 text-xs mt-1 block font-mono">
              {data.empresaConfig.ruc || '{RUC_EMISOR}'}-01-F001-00000001.{'{CAB,DET,TRI,LEY}'}
            </strong>
          </div>
        </div>
      </section>

      {/* 3. Datos de prueba */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-600" />
              <span>Cargar datos de prueba</span>
            </h2>
            <p className="text-xs text-slate-600 max-w-xl">
              Genera 5 clientes, 8 facturas de venta, 5 pagos, 4 proveedores, 6 facturas de compra y datos de empresa de ejemplo en todos los archivos CSV/JSON.
            </p>
          </div>
          <div className="shrink-0">
            {confirmSeed ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onLoadSeedData();
                    setConfirmSeed(false);
                    setFeedback('Datos de prueba completos cargados y sincronizados.');
                    setErrorMsg(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Confirmar y reemplazar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSeed(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (
                    data.clientes.length === 0 &&
                    data.facturas.length === 0 &&
                    data.compras.length === 0
                  ) {
                    onLoadSeedData();
                    setFeedback('Datos de prueba completos cargados y sincronizados.');
                    setErrorMsg(null);
                  } else {
                    setConfirmSeed(true);
                  }
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Cargar datos de prueba
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4. Respaldo JSON opcional & Descarga individual CSV */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <FileJson className="w-4 h-4 text-slate-600" />
            <span>Respaldo manual (JSON) y descarga individual</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Herramienta secundaria opcional para migrar entre equipos o guardar copias de seguridad completas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonChange}
            className="hidden"
            aria-label="Seleccionar archivo JSON de respaldo"
          />
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar respaldo completo (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Importar JSON</span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2.5">
          <p className="text-xs font-medium text-slate-700">
            Descargar archivos individuales (compatibles con Excel en español):
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['clientes', 'clientes.csv'],
                ['facturas', 'facturas.csv'],
                ['factura_items', 'factura_items.csv'],
                ['pagos', 'pagos.csv'],
                ['productos', 'productos.csv'],
                ['proveedores', 'proveedores.csv'],
                ['compras', 'compras.csv'],
                ['config', 'config.json'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleDownloadFile(key)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-mono text-slate-800 cursor-pointer"
              >
                {key === 'config' ? (
                  <FileJson className="w-3.5 h-3.5 text-blue-700" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                )}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
