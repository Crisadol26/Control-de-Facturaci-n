import {
  DEFAULT_EMPRESA_CONFIG,
  type AppDataSnapshot,
  type Cliente,
  type Compra,
  type EmpresaConfig,
  type Factura,
  type FacturaItem,
  type Pago,
  type Producto,
  type Proveedor,
} from '../types/models';
import {
  parseClientesCsv,
  parseComprasCsv,
  parseFacturaItemsCsv,
  parseFacturasCsv,
  parsePagosCsv,
  parseProductosCsv,
  parseProveedoresCsv,
  serializeClientesCsv,
  serializeComprasCsv,
  serializeFacturaItemsCsv,
  serializeFacturasCsv,
  serializePagosCsv,
  serializeProductosCsv,
  serializeProveedoresCsv,
} from '../utils/csv';

export const CSV_FILES = {
  clientes: 'clientes.csv',
  facturas: 'facturas.csv',
  facturaItems: 'factura_items.csv',
  pagos: 'pagos.csv',
  productos: 'productos.csv',
  proveedores: 'proveedores.csv',
  compras: 'compras.csv',
} as const;

export const CONFIG_FILE = 'config.json';

export type CsvFileKey = keyof typeof CSV_FILES;

export interface FSADirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface WindowWithFSA extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }) => Promise<FSADirectoryHandle>;
}

const IDB_NAME = 'kipucobro_workspace_db';
const IDB_VERSION = 1;
const IDB_STORE = 'handles';
const IDB_KEY = 'lastDirectoryHandle';
const IDB_SFS_KEY = 'sfsDataDirectoryHandle';

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithFSA).showDirectoryPicker === 'function';
}

export function isInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
  });
}

export async function saveDirectoryHandle(handle: FSADirectoryHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal in sandboxed contexts
  }
}

export async function getSavedDirectoryHandle(): Promise<FSADirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FSADirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FSADirectoryHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearSavedDirectoryHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function saveSfsDirectoryHandle(handle: FSADirectoryHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_SFS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal in sandboxed contexts
  }
}

export async function getSavedSfsDirectoryHandle(): Promise<FSADirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FSADirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_SFS_KEY);
      req.onsuccess = () => resolve((req.result as FSADirectoryHandle | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearSavedSfsDirectoryHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_SFS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function ensureReadWritePermission(
  handle: FSADirectoryHandle
): Promise<boolean> {
  try {
    if (handle.queryPermission) {
      const current = await handle.queryPermission({ mode: 'readwrite' });
      if (current === 'granted') return true;
    }
    if (handle.requestPermission) {
      const requested = await handle.requestPermission({ mode: 'readwrite' });
      return requested === 'granted';
    }
    return true;
  } catch {
    return false;
  }
}

export type PickDirectoryResult =
  | { status: 'ok'; handle: FSADirectoryHandle }
  | { status: 'cancelled' }
  | { status: 'unsupported' }
  | { status: 'blocked'; message: string }
  | { status: 'error'; message: string };

export async function pickWorkspaceDirectory(): Promise<PickDirectoryResult> {
  const win = window as WindowWithFSA;
  if (typeof win.showDirectoryPicker !== 'function') {
    return { status: 'unsupported' };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: 'kipucobro-csv-folder',
      mode: 'readwrite',
    });

    const granted = await ensureReadWritePermission(handle);
    if (!granted) {
      return {
        status: 'error',
        message: 'Se requieren permisos de lectura y escritura en la carpeta seleccionada.',
      };
    }

    await saveDirectoryHandle(handle);
    return { status: 'ok', handle };
  } catch (err: unknown) {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      if (err.name === 'SecurityError') {
        return {
          status: 'blocked',
          message:
            'El navegador bloqueó el selector de carpetas porque la aplicación está dentro de una vista previa embebida (iframe). Abre la app en una pestaña independiente o en localhost, o utiliza el Modo Demo.',
        };
      }
    }
    return {
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'No se pudo acceder a la carpeta seleccionada.',
    };
  }
}

export async function pickSfsDataDirectory(): Promise<PickDirectoryResult> {
  const win = window as WindowWithFSA;
  if (typeof win.showDirectoryPicker !== 'function') {
    return { status: 'unsupported' };
  }

  try {
    const handle = await win.showDirectoryPicker({
      id: 'factucontrol-sfs-data-folder',
      mode: 'readwrite',
    });

    const granted = await ensureReadWritePermission(handle);
    if (!granted) {
      return {
        status: 'error',
        message: 'Se requieren permisos de escritura en la carpeta DATA del SFS.',
      };
    }

    await saveSfsDirectoryHandle(handle);
    return { status: 'ok', handle };
  } catch (err: unknown) {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      if (err.name === 'SecurityError') {
        return {
          status: 'blocked',
          message:
            'El navegador bloqueó el selector de carpetas en vista previa embebida. Usa la app en una pestaña independiente o localhost, o deja el modo fallback (.ZIP).',
        };
      }
    }
    return {
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'No se pudo acceder a la carpeta DATA del SFS.',
    };
  }
}

// Serialized write chain prevents overlapping createWritable() operations on rapid edits.
let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {
    // Keep queue chain healthy after an error
  });
  return next;
}

async function writeTextToFile(
  dirHandle: FSADirectoryHandle,
  fileName: string,
  content: string
): Promise<void> {
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(content);
    await writable.close();
  } catch (err) {
    try {
      await writable.abort();
    } catch {
      // ignore abort failure
    }
    throw err;
  }
}

async function readOrCreateTextFile(
  dirHandle: FSADirectoryHandle,
  fileName: string,
  defaultContent: string
): Promise<{ content: string; created: boolean }> {
  try {
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: false });
    const file = await fileHandle.getFile();
    const content = await file.text();
    if (!content.trim()) {
      await writeTextToFile(dirHandle, fileName, defaultContent);
      return { content: defaultContent, created: true };
    }
    return { content, created: false };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      await writeTextToFile(dirHandle, fileName, defaultContent);
      return { content: defaultContent, created: true };
    }
    throw err;
  }
}

function parseEmpresaConfigJson(raw: string): EmpresaConfig {
  try {
    const parsed = JSON.parse(raw) as Partial<EmpresaConfig>;
    const tc =
      typeof parsed.tipo_cambio_defecto === 'number' &&
      Number.isFinite(parsed.tipo_cambio_defecto) &&
      parsed.tipo_cambio_defecto > 0
        ? Math.round(parsed.tipo_cambio_defecto * 1000) / 1000
        : DEFAULT_EMPRESA_CONFIG.tipo_cambio_defecto;
    return {
      razon_social: typeof parsed.razon_social === 'string' ? parsed.razon_social : '',
      ruc: typeof parsed.ruc === 'string' ? parsed.ruc : '',
      direccion: typeof parsed.direccion === 'string' ? parsed.direccion : '',
      telefono: typeof parsed.telefono === 'string' ? parsed.telefono : '',
      correo: typeof parsed.correo === 'string' ? parsed.correo : '',
      tipo_cambio_defecto: tc,
    };
  } catch {
    return { ...DEFAULT_EMPRESA_CONFIG };
  }
}

export async function loadWorkspaceFromDirectory(
  dirHandle: FSADirectoryHandle
): Promise<{ data: AppDataSnapshot; createdFiles: string[] }> {
  const granted = await ensureReadWritePermission(dirHandle);
  if (!granted) {
    throw new Error('Permiso denegado para leer o escribir en la carpeta vinculada.');
  }

  const createdFiles: string[] = [];
  const defaultConfigStr = JSON.stringify(DEFAULT_EMPRESA_CONFIG, null, 2);

  // Never overwrites existing files — only creates missing ones automatically.
  const [
    cliFile,
    facFile,
    facItemsFile,
    pagFile,
    prodFile,
    provFile,
    comFile,
    cfgFile,
  ] = await Promise.all([
    readOrCreateTextFile(dirHandle, CSV_FILES.clientes, serializeClientesCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.facturas, serializeFacturasCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.facturaItems, serializeFacturaItemsCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.pagos, serializePagosCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.productos, serializeProductosCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.proveedores, serializeProveedoresCsv([])),
    readOrCreateTextFile(dirHandle, CSV_FILES.compras, serializeComprasCsv([])),
    readOrCreateTextFile(dirHandle, CONFIG_FILE, defaultConfigStr),
  ]);

  if (cliFile.created) createdFiles.push(CSV_FILES.clientes);
  if (facFile.created) createdFiles.push(CSV_FILES.facturas);
  if (facItemsFile.created) createdFiles.push(CSV_FILES.facturaItems);
  if (pagFile.created) createdFiles.push(CSV_FILES.pagos);
  if (prodFile.created) createdFiles.push(CSV_FILES.productos);
  if (provFile.created) createdFiles.push(CSV_FILES.proveedores);
  if (comFile.created) createdFiles.push(CSV_FILES.compras);
  if (cfgFile.created) createdFiles.push(CONFIG_FILE);

  const empresaConfig = parseEmpresaConfigJson(cfgFile.content);
  const fallbackTc = empresaConfig.tipo_cambio_defecto;

  return {
    data: {
      clientes: parseClientesCsv(cliFile.content),
      facturas: parseFacturasCsv(facFile.content, fallbackTc),
      facturaItems: parseFacturaItemsCsv(facItemsFile.content),
      pagos: parsePagosCsv(pagFile.content),
      productos: parseProductosCsv(prodFile.content),
      proveedores: parseProveedoresCsv(provFile.content),
      compras: parseComprasCsv(comFile.content, fallbackTc),
      empresaConfig,
    },
    createdFiles,
  };
}

export function writeClientesToDirectory(
  dirHandle: FSADirectoryHandle,
  clientes: readonly Cliente[]
): Promise<void> {
  const csv = serializeClientesCsv(clientes);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.clientes, csv));
}

export function writeFacturasToDirectory(
  dirHandle: FSADirectoryHandle,
  facturas: readonly Factura[]
): Promise<void> {
  const csv = serializeFacturasCsv(facturas);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.facturas, csv));
}

export function writeFacturaItemsToDirectory(
  dirHandle: FSADirectoryHandle,
  items: readonly FacturaItem[]
): Promise<void> {
  const csv = serializeFacturaItemsCsv(items);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.facturaItems, csv));
}

export function writePagosToDirectory(
  dirHandle: FSADirectoryHandle,
  pagos: readonly Pago[]
): Promise<void> {
  const csv = serializePagosCsv(pagos);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.pagos, csv));
}

export function writeProductosToDirectory(
  dirHandle: FSADirectoryHandle,
  productos: readonly Producto[]
): Promise<void> {
  const csv = serializeProductosCsv(productos);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.productos, csv));
}

export function writeProveedoresToDirectory(
  dirHandle: FSADirectoryHandle,
  proveedores: readonly Proveedor[]
): Promise<void> {
  const csv = serializeProveedoresCsv(proveedores);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.proveedores, csv));
}

export function writeComprasToDirectory(
  dirHandle: FSADirectoryHandle,
  compras: readonly Compra[]
): Promise<void> {
  const csv = serializeComprasCsv(compras);
  return enqueueWrite(() => writeTextToFile(dirHandle, CSV_FILES.compras, csv));
}

export function writeEmpresaConfigToDirectory(
  dirHandle: FSADirectoryHandle,
  config: EmpresaConfig
): Promise<void> {
  const json = JSON.stringify(config, null, 2);
  return enqueueWrite(() => writeTextToFile(dirHandle, CONFIG_FILE, json));
}

export function writeAllToDirectory(
  dirHandle: FSADirectoryHandle,
  data: AppDataSnapshot
): Promise<void> {
  const cliCsv = serializeClientesCsv(data.clientes);
  const facCsv = serializeFacturasCsv(data.facturas);
  const facItemsCsv = serializeFacturaItemsCsv(data.facturaItems);
  const pagCsv = serializePagosCsv(data.pagos);
  const prodCsv = serializeProductosCsv(data.productos);
  const provCsv = serializeProveedoresCsv(data.proveedores);
  const comCsv = serializeComprasCsv(data.compras);
  const cfgJson = JSON.stringify(data.empresaConfig, null, 2);

  return enqueueWrite(async () => {
    await writeTextToFile(dirHandle, CSV_FILES.clientes, cliCsv);
    await writeTextToFile(dirHandle, CSV_FILES.facturas, facCsv);
    await writeTextToFile(dirHandle, CSV_FILES.facturaItems, facItemsCsv);
    await writeTextToFile(dirHandle, CSV_FILES.pagos, pagCsv);
    await writeTextToFile(dirHandle, CSV_FILES.productos, prodCsv);
    await writeTextToFile(dirHandle, CSV_FILES.proveedores, provCsv);
    await writeTextToFile(dirHandle, CSV_FILES.compras, comCsv);
    await writeTextToFile(dirHandle, CONFIG_FILE, cfgJson);
  });
}

export function writeSfsFilesToDirectory(
  sfsDirHandle: FSADirectoryHandle,
  files: ReadonlyArray<{ fileName: string; content: string }>
): Promise<void> {
  return enqueueWrite(async () => {
    const granted = await ensureReadWritePermission(sfsDirHandle);
    if (!granted) {
      throw new Error(
        'Permiso denegado para escribir en la carpeta DATA del SFS. Vuelve a vincularla en Configuración.'
      );
    }
    for (const file of files) {
      await writeTextToFile(sfsDirHandle, file.fileName, file.content);
    }
  });
}

export function downloadTextFile(
  fileName: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadBinaryFile(
  fileName: string,
  bytes: Uint8Array,
  mimeType: string
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
