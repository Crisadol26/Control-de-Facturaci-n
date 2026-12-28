import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';
import {
  DEFAULT_EMPRESA_CONFIG,
  type AppDataSnapshot,
  type Cliente,
  type Compra,
  type EmpresaConfig,
  type EstadoSunat,
  type Factura,
  type FacturaCalculada,
  type FacturaItem,
  type FiltroEstadoFactura,
  type FiltrosCompras,
  type FiltrosFacturas,
  type NavSection,
  type Pago,
  type Producto,
  type Proveedor,
  type StorageMode,
} from './types/models';
import {
  clearSavedSfsDirectoryHandle,
  downloadBinaryFile,
  downloadTextFile,
  ensureReadWritePermission,
  getSavedDirectoryHandle,
  getSavedSfsDirectoryHandle,
  loadWorkspaceFromDirectory,
  pickSfsDataDirectory,
  pickWorkspaceDirectory,
  writeAllToDirectory,
  writeClientesToDirectory,
  writeComprasToDirectory,
  writeEmpresaConfigToDirectory,
  writeFacturaItemsToDirectory,
  writeFacturasToDirectory,
  writePagosToDirectory,
  writeProductosToDirectory,
  writeProveedoresToDirectory,
  writeSfsFilesToDirectory,
  type FSADirectoryHandle,
} from './services/fileSystemStorage';
import {
  computeFacturaCalculada,
  enrichCompras,
  enrichFacturas,
  getTodayISO,
  syncComprasEstados,
  syncFacturasEstados,
} from './utils/finance';
import {
  downloadClientStatementPdf,
  downloadInvoicePdf,
} from './utils/pdfGenerator';
import { buildUbl21InvoiceXml } from './utils/ublXmlGenerator';
import { buildSfsZipBytes, generateSfsBatch } from './utils/sfsGenerator';
import { buildSeedData } from './data/seedData';
import { FolderConnectScreen } from './components/FolderConnectScreen';
import { Layout } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { InvoicesView } from './components/InvoicesView';
import { PurchasesView } from './components/PurchasesView';
import { ProductsView } from './components/ProductsView';
import { ClientsView } from './components/ClientsView';
import { SettingsView } from './components/SettingsView';
import { InvoiceFormModal } from './components/InvoiceFormModal';
import { PaymentModal } from './components/PaymentModal';
import { PaymentHistoryModal } from './components/PaymentHistoryModal';
import { PurchaseFormModal } from './components/PurchaseFormModal';
import { PurchasePaymentModal } from './components/PurchasePaymentModal';
import { SfsExportModal, type SfsExportModalMode } from './components/SfsExportModal';

const DEFAULT_FILTROS: FiltrosFacturas = {
  estado: 'todas',
  clienteRuc: '',
  moneda: 'TODAS',
  fechaDesde: '',
  fechaHasta: '',
  busqueda: '',
};

const DEFAULT_FILTROS_COMPRAS: FiltrosCompras = {
  estado: 'todas',
  proveedorRuc: '',
  tipoGasto: '',
  moneda: 'TODAS',
  fechaDesde: '',
  fechaHasta: '',
  busqueda: '',
};

interface ToastNotice {
  id: number;
  type: 'success' | 'error';
  message: string;
}

function formatCurrentTime(): string {
  const now = new Date();
  return now.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function sanitizeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'documento';
}

export default function App() {
  const [storageMode, setStorageMode] = useState<StorageMode>('unconnected');
  const [dirHandle, setDirHandle] = useState<FSADirectoryHandle | null>(null);
  const [savedHandle, setSavedHandle] = useState<FSADirectoryHandle | null>(null);
  const [sfsDirHandle, setSfsDirHandle] = useState<FSADirectoryHandle | null>(null);
  const [savedSfsHandle, setSavedSfsHandle] = useState<FSADirectoryHandle | null>(null);
  const [sfsModalState, setSfsModalState] = useState<SfsExportModalMode | null>(null);
  const [isSfsExporting, setIsSfsExporting] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('resumen');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [facturas, setFacturas] = useState<Factura[]>([]);
  const [facturaItems, setFacturaItems] = useState<FacturaItem[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [compras, setCompras] = useState<Compra[]>([]);
  const [empresaConfig, setEmpresaConfig] = useState<EmpresaConfig>(DEFAULT_EMPRESA_CONFIG);

  const [filtros, setFiltros] = useState<FiltrosFacturas>(DEFAULT_FILTROS);
  const [filtrosCompras, setFiltrosCompras] = useState<FiltrosCompras>(DEFAULT_FILTROS_COMPRAS);

  // Sales Modals
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [editingFactura, setEditingFactura] = useState<Factura | null>(null);
  const [payingFacturaId, setPayingFacturaId] = useState<string | null>(null);
  const [historyFacturaId, setHistoryFacturaId] = useState<string | null>(null);

  // Purchases Modals
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [editingCompra, setEditingCompra] = useState<Compra | null>(null);
  const [payingCompraId, setPayingCompraId] = useState<string | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  // Load previously remembered DirectoryHandles from IndexedDB & handle ?autostart=1
  useEffect(() => {
    let active = true;

    getSavedSfsDirectoryHandle().then((handle) => {
      if (active && handle) {
        setSavedSfsHandle(handle);
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const seed = buildSeedData(getTodayISO());
      setClientes(seed.clientes);
      setFacturas(seed.facturas);
      setFacturaItems(seed.facturaItems);
      setPagos(seed.pagos);
      setProductos(seed.productos);
      setProveedores(seed.proveedores);
      setCompras(seed.compras);
      setEmpresaConfig(seed.empresaConfig);
      setStorageMode('demo-memory');
      return () => {
        active = false;
      };
    }

    getSavedDirectoryHandle().then((handle) => {
      if (active && handle) {
        setSavedHandle(handle);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const todayISO = getTodayISO();

  const facturasCalculadas = useMemo(
    () => enrichFacturas(facturas, pagos, todayISO, facturaItems),
    [facturas, pagos, todayISO, facturaItems]
  );

  const comprasCalculadas = useMemo(
    () => enrichCompras(compras, todayISO),
    [compras, todayISO]
  );

  const overdueCount = useMemo(
    () => facturasCalculadas.filter((f) => f.estado === 'Vencido').length,
    [facturasCalculadas]
  );

  const overduePurchasesCount = useMemo(
    () => comprasCalculadas.filter((c) => c.estado_pago === 'Vencido').length,
    [comprasCalculadas]
  );

  const editingFacturaItems = useMemo(
    () =>
      editingFactura
        ? facturaItems.filter((it) => it.id_factura === editingFactura.id)
        : [],
    [editingFactura, facturaItems]
  );

  const payingFactura = useMemo(
    () => facturasCalculadas.find((f) => f.id === payingFacturaId) ?? null,
    [facturasCalculadas, payingFacturaId]
  );

  const historyFactura = useMemo(
    () => facturasCalculadas.find((f) => f.id === historyFacturaId) ?? null,
    [facturasCalculadas, historyFacturaId]
  );

  const payingCompra = useMemo(
    () => comprasCalculadas.find((c) => c.id === payingCompraId) ?? null,
    [comprasCalculadas, payingCompraId]
  );

  const loadFromHandle = useCallback(
    async (handle: FSADirectoryHandle) => {
      setConnectBusy(true);
      setConnectError(null);
      try {
        const { data, createdFiles } = await loadWorkspaceFromDirectory(handle);
        const nowISO = getTodayISO();
        const syncedFacturas = syncFacturasEstados(data.facturas, data.pagos, nowISO);
        const syncedCompras = syncComprasEstados(data.compras, nowISO);

        setDirHandle(handle);
        setSavedHandle(handle);
        setClientes(data.clientes);
        setFacturas(syncedFacturas);
        setFacturaItems(data.facturaItems);
        setPagos(data.pagos);
        setProductos(data.productos);
        setProveedores(data.proveedores);
        setCompras(syncedCompras);
        setEmpresaConfig(data.empresaConfig);
        setStorageMode('local-folder');
        setLastSavedAt(formatCurrentTime());

        if (createdFiles.length > 0) {
          showToast(`Carpeta vinculada. Archivos creados: ${createdFiles.join(', ')}`);
        } else {
          showToast(`Carpeta "${handle.name}" cargada correctamente.`);
        }
      } catch (err: unknown) {
        setConnectError(
          err instanceof Error
            ? err.message
            : 'No se pudo leer la carpeta seleccionada.'
        );
      } finally {
        setConnectBusy(false);
      }
    },
    [showToast]
  );

  const handleSelectFolder = useCallback(async () => {
    setConnectBusy(true);
    setConnectError(null);
    const result = await pickWorkspaceDirectory();
    if (result.status === 'ok') {
      await loadFromHandle(result.handle);
      return;
    }
    setConnectBusy(false);
    if (result.status === 'cancelled') return;
    if (result.status === 'unsupported') {
      setConnectError(
        'Tu navegador no soporta la File System Access API. Usa Chrome o Edge en escritorio, o entra al Modo Demo.'
      );
      return;
    }
    setConnectError(result.message);
  }, [loadFromHandle]);

  const handleReconnectSaved = useCallback(async () => {
    if (!savedHandle) return;
    await loadFromHandle(savedHandle);
  }, [savedHandle, loadFromHandle]);

  const handleEnterDemoMode = useCallback(
    (withSeedData: boolean) => {
      setConnectError(null);
      if (withSeedData) {
        const seed = buildSeedData(getTodayISO());
        setClientes(seed.clientes);
        setFacturas(seed.facturas);
        setFacturaItems(seed.facturaItems);
        setPagos(seed.pagos);
        setProductos(seed.productos);
        setProveedores(seed.proveedores);
        setCompras(seed.compras);
        setEmpresaConfig(seed.empresaConfig);
        showToast('Modo Demo iniciado con catálogo, ventas, compras y TC de ejemplo.');
      } else {
        setClientes([]);
        setFacturas([]);
        setFacturaItems([]);
        setPagos([]);
        setProductos([]);
        setProveedores([]);
        setCompras([]);
        setEmpresaConfig(DEFAULT_EMPRESA_CONFIG);
        showToast('Modo Demo vacío iniciado (solo en memoria).');
      }
      setDirHandle(null);
      setStorageMode('demo-memory');
      setActiveSection('resumen');
    },
    [showToast]
  );

  const handleRefreshFromFolder = useCallback(async () => {
    if (!dirHandle || storageMode !== 'local-folder') return;
    setIsSyncing(true);
    try {
      const { data } = await loadWorkspaceFromDirectory(dirHandle);
      const nowISO = getTodayISO();
      setClientes(data.clientes);
      setFacturas(syncFacturasEstados(data.facturas, data.pagos, nowISO));
      setFacturaItems(data.facturaItems);
      setPagos(data.pagos);
      setProductos(data.productos);
      setProveedores(data.proveedores);
      setCompras(syncComprasEstados(data.compras, nowISO));
      setEmpresaConfig(data.empresaConfig);
      setLastSavedAt(formatCurrentTime());
      showToast('Datos actualizados desde la carpeta local.');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Error al recargar archivos locales.',
        'error'
      );
    } finally {
      setIsSyncing(false);
    }
  }, [dirHandle, storageMode, showToast]);

  const handleChangeFolder = useCallback(async () => {
    const result = await pickWorkspaceDirectory();
    if (result.status === 'ok') {
      await loadFromHandle(result.handle);
      return;
    }
    if (result.status === 'cancelled') return;
    if (result.status === 'blocked' || result.status === 'unsupported') {
      setConnectError(
        result.status === 'blocked'
          ? result.message
          : 'Tu navegador no soporta la File System Access API. Usa Chrome o Edge en escritorio.'
      );
      setStorageMode('unconnected');
      return;
    }
    showToast(result.message, 'error');
  }, [loadFromHandle, showToast]);

  // Persistence helpers
  const runDiskWrite = useCallback(
    async (label: string, fn: (handle: FSADirectoryHandle) => Promise<void>) => {
      if (storageMode !== 'local-folder' || !dirHandle) return;
      setIsSyncing(true);
      try {
        await fn(dirHandle);
        setLastSavedAt(formatCurrentTime());
      } catch (err: unknown) {
        showToast(
          err instanceof Error
            ? `Error guardando ${label}: ${err.message}`
            : `Error guardando ${label}`,
          'error'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [storageMode, dirHandle, showToast]
  );

  // Clients CRUD
  const handleSaveClient = (cliente: Cliente, isEdit: boolean) => {
    const nextClientes = isEdit
      ? clientes.map((c) => (c.id === cliente.id ? cliente : c))
      : [cliente, ...clientes];
    setClientes(nextClientes);
    void runDiskWrite('clientes.csv', (h) => writeClientesToDirectory(h, nextClientes));
    showToast(isEdit ? 'Cliente actualizado en clientes.csv.' : 'Cliente registrado en clientes.csv.');
  };

  const handleQuickCreateClient = (cliente: Cliente) => {
    const nextClientes = [cliente, ...clientes];
    setClientes(nextClientes);
    void runDiskWrite('clientes.csv', (h) => writeClientesToDirectory(h, nextClientes));
    showToast(`Cliente ${cliente.razon_social} guardado en clientes.csv y seleccionado.`);
  };

  const handleDeleteClient = (idCliente: string) => {
    const nextClientes = clientes.filter((c) => c.id !== idCliente);
    setClientes(nextClientes);
    void runDiskWrite('clientes.csv', (h) => writeClientesToDirectory(h, nextClientes));
    showToast('Cliente eliminado.');
  };

  const handleBulkImportClients = (incoming: Cliente[]) => {
    const byRuc = new Map<string, Cliente>();
    for (const existing of clientes) byRuc.set(existing.ruc, existing);

    let added = 0;
    let updated = 0;
    for (const item of incoming) {
      const existing = byRuc.get(item.ruc);
      if (existing) {
        byRuc.set(item.ruc, { ...item, id: existing.id });
        updated++;
      } else {
        byRuc.set(item.ruc, item);
        added++;
      }
    }

    const nextClientes = Array.from(byRuc.values());
    setClientes(nextClientes);
    void runDiskWrite('clientes.csv', (h) => writeClientesToDirectory(h, nextClientes));
    showToast(`Importación guardada (${added} nuevos, ${updated} actualizados).`);
    return { added, updated };
  };

  // Products CRUD
  const handleSaveProduct = (producto: Producto, isEdit: boolean) => {
    const nextProductos = isEdit
      ? productos.map((p) => (p.id === producto.id ? producto : p))
      : [producto, ...productos];
    setProductos(nextProductos);
    void runDiskWrite('productos.csv', (h) => writeProductosToDirectory(h, nextProductos));
    showToast(
      isEdit
        ? `Producto ${producto.codigo} actualizado en productos.csv.`
        : `Producto ${producto.codigo} agregado a productos.csv.`
    );
  };

  const handleDeleteProduct = (idProducto: string) => {
    const nextProductos = productos.filter((p) => p.id !== idProducto);
    setProductos(nextProductos);
    void runDiskWrite('productos.csv', (h) => writeProductosToDirectory(h, nextProductos));
    showToast('Producto eliminado del catálogo.');
  };

  const handleBulkImportProducts = (incoming: Producto[]) => {
    const byCode = new Map<string, Producto>();
    for (const existing of productos) byCode.set(existing.codigo.toUpperCase(), existing);

    let added = 0;
    let updated = 0;
    for (const item of incoming) {
      const key = item.codigo.toUpperCase();
      const existing = byCode.get(key);
      if (existing) {
        byCode.set(key, { ...item, id: existing.id });
        updated++;
      } else {
        byCode.set(key, item);
        added++;
      }
    }

    const nextProductos = Array.from(byCode.values());
    setProductos(nextProductos);
    void runDiskWrite('productos.csv', (h) => writeProductosToDirectory(h, nextProductos));
    showToast(`Catálogo importado (${added} nuevos, ${updated} actualizados).`);
    return { added, updated };
  };

  // Invoices, Line Items & Payments CRUD
  const handleSaveFactura = (
    factura: Factura,
    items: FacturaItem[],
    isEdit: boolean,
    exportPdfXml: boolean
  ) => {
    const rawNext = isEdit
      ? facturas.map((f) => (f.id === factura.id ? factura : f))
      : [factura, ...facturas];

    const nextItems = [
      ...facturaItems.filter((it) => it.id_factura !== factura.id),
      ...items,
    ];

    let nextPagos = pagos;
    let pagosTouched = false;
    if (isEdit) {
      nextPagos = pagos.map((p) => {
        if (
          p.id_factura === factura.id &&
          (p.serie_numero !== factura.serie_numero || p.moneda !== factura.moneda)
        ) {
          pagosTouched = true;
          return { ...p, serie_numero: factura.serie_numero, moneda: factura.moneda };
        }
        return p;
      });
    }

    const nowISO = getTodayISO();
    const syncedFacturas = syncFacturasEstados(rawNext, nextPagos, nowISO);
    setFacturas(syncedFacturas);
    setFacturaItems(nextItems);
    if (pagosTouched) setPagos(nextPagos);
    setInvoiceModalOpen(false);
    setEditingFactura(null);

    void runDiskWrite('facturas.csv y factura_items.csv', async (h) => {
      await writeFacturasToDirectory(h, syncedFacturas);
      await writeFacturaItemsToDirectory(h, nextItems);
      if (pagosTouched) await writePagosToDirectory(h, nextPagos);
    });

    if (exportPdfXml) {
      try {
        const savedRecord = syncedFacturas.find((f) => f.id === factura.id) ?? factura;
        const facturaPagos = nextPagos.filter((p) => p.id_factura === savedRecord.id);
        const calcFactura = computeFacturaCalculada(savedRecord, facturaPagos, nowISO, items);

        const pdfFileName = downloadInvoicePdf(calcFactura, empresaConfig);
        const xmlContent = buildUbl21InvoiceXml(calcFactura, empresaConfig, items);
        const xmlFileName = `Factura_${sanitizeFileSegment(savedRecord.serie_numero)}.xml`;

        window.setTimeout(() => {
          downloadTextFile(xmlFileName, xmlContent, 'application/xml;charset=utf-8;');
        }, 160);

        showToast(
          `Factura ${factura.serie_numero} guardada. Descargando ${pdfFileName} y ${xmlFileName}.`
        );
      } catch (err: unknown) {
        showToast(
          err instanceof Error
            ? `Factura guardada, pero hubo un error al exportar PDF/XML: ${err.message}`
            : 'Factura guardada, pero hubo un error al exportar PDF/XML.',
          'error'
        );
      }
    } else {
      showToast(
        isEdit
          ? `Factura ${factura.serie_numero} actualizada.`
          : `Factura ${factura.serie_numero} registrada.`
      );
    }
  };

  const handleDeleteFactura = (idFactura: string) => {
    const nextFacturas = facturas.filter((f) => f.id !== idFactura);
    const nextItems = facturaItems.filter((it) => it.id_factura !== idFactura);
    const nextPagos = pagos.filter((p) => p.id_factura !== idFactura);
    setFacturas(nextFacturas);
    setFacturaItems(nextItems);
    setPagos(nextPagos);
    void runDiskWrite('facturas.csv, factura_items.csv y pagos.csv', async (h) => {
      await writeFacturasToDirectory(h, nextFacturas);
      await writeFacturaItemsToDirectory(h, nextItems);
      await writePagosToDirectory(h, nextPagos);
    });
    showToast('Factura, ítems y pagos asociados eliminados.');
  };

  const handleSavePayment = (nuevoPago: Pago) => {
    const nextPagos = [nuevoPago, ...pagos];
    const nextFacturas = syncFacturasEstados(facturas, nextPagos, getTodayISO());
    setPagos(nextPagos);
    setFacturas(nextFacturas);
    setPayingFacturaId(null);
    void runDiskWrite('pagos.csv', async (h) => {
      await writeFacturasToDirectory(h, nextFacturas);
      await writePagosToDirectory(h, nextPagos);
    });
    showToast(`Pago registrado para ${nuevoPago.serie_numero}.`);
  };

  const handleDeletePayment = (idPago: string) => {
    const nextPagos = pagos.filter((p) => p.id_pago !== idPago);
    const nextFacturas = syncFacturasEstados(facturas, nextPagos, getTodayISO());
    setPagos(nextPagos);
    setFacturas(nextFacturas);
    void runDiskWrite('pagos.csv', async (h) => {
      await writeFacturasToDirectory(h, nextFacturas);
      await writePagosToDirectory(h, nextPagos);
    });
    showToast('Pago eliminado y saldo recalculado.');
  };

  // Purchases & Providers CRUD
  const handleSaveProveedor = (proveedor: Proveedor, isEdit: boolean) => {
    const nextProveedores = isEdit
      ? proveedores.map((p) => (p.id === proveedor.id ? proveedor : p))
      : [proveedor, ...proveedores];
    setProveedores(nextProveedores);
    void runDiskWrite('proveedores.csv', (h) => writeProveedoresToDirectory(h, nextProveedores));
    showToast(
      isEdit
        ? 'Proveedor actualizado en proveedores.csv.'
        : 'Proveedor registrado en proveedores.csv.'
    );
  };

  const handleDeleteProveedor = (idProveedor: string) => {
    const nextProveedores = proveedores.filter((p) => p.id !== idProveedor);
    setProveedores(nextProveedores);
    void runDiskWrite('proveedores.csv', (h) => writeProveedoresToDirectory(h, nextProveedores));
    showToast('Proveedor eliminado.');
  };

  const handleBulkImportProveedores = (incoming: Proveedor[]) => {
    const byRuc = new Map<string, Proveedor>();
    for (const existing of proveedores) byRuc.set(existing.ruc, existing);

    let added = 0;
    let updated = 0;
    for (const item of incoming) {
      const existing = byRuc.get(item.ruc);
      if (existing) {
        byRuc.set(item.ruc, { ...item, id: existing.id });
        updated++;
      } else {
        byRuc.set(item.ruc, item);
        added++;
      }
    }

    const nextProveedores = Array.from(byRuc.values());
    setProveedores(nextProveedores);
    void runDiskWrite('proveedores.csv', (h) => writeProveedoresToDirectory(h, nextProveedores));
    showToast(`Proveedores importados (${added} nuevos, ${updated} actualizados).`);
    return { added, updated };
  };

  const handleSaveCompra = (compra: Compra, isEdit: boolean) => {
    const rawNext = isEdit
      ? compras.map((c) => (c.id === compra.id ? compra : c))
      : [compra, ...compras];
    const syncedCompras = syncComprasEstados(rawNext, getTodayISO());
    setCompras(syncedCompras);
    setPurchaseModalOpen(false);
    setEditingCompra(null);
    void runDiskWrite('compras.csv', (h) => writeComprasToDirectory(h, syncedCompras));
    showToast(
      isEdit
        ? `Compra ${compra.serie_numero} actualizada.`
        : `Compra ${compra.serie_numero} registrada en compras.csv.`
    );
  };

  const handleDeleteCompra = (idCompra: string) => {
    const nextCompras = compras.filter((c) => c.id !== idCompra);
    setCompras(nextCompras);
    void runDiskWrite('compras.csv', (h) => writeComprasToDirectory(h, nextCompras));
    showToast('Factura de compra eliminada.');
  };

  const handleConfirmCompraPayment = (
    idCompra: string,
    nuevoMontoPagado: number,
    notaPago?: string
  ) => {
    const rawNext = compras.map((c) => {
      if (c.id !== idCompra) return c;
      const obs = notaPago
        ? c.observaciones
          ? `${c.observaciones} | Pago: ${notaPago}`
          : `Pago: ${notaPago}`
        : c.observaciones;
      return {
        ...c,
        monto_pagado: nuevoMontoPagado,
        observaciones: obs,
      };
    });
    const syncedCompras = syncComprasEstados(rawNext, getTodayISO());
    setCompras(syncedCompras);
    setPayingCompraId(null);
    void runDiskWrite('compras.csv', (h) => writeComprasToDirectory(h, syncedCompras));
    showToast('Pago a proveedor registrado en compras.csv.');
  };

  // Company Config & Backups
  const handleSaveEmpresaConfig = (config: EmpresaConfig) => {
    setEmpresaConfig(config);
    void runDiskWrite('config.json', (h) => writeEmpresaConfigToDirectory(h, config));
    showToast('Configuración de empresa y Tipo de Cambio guardados.');
  };

  const handleLoadSeedData = () => {
    const seed = buildSeedData(getTodayISO());
    setClientes(seed.clientes);
    setFacturas(seed.facturas);
    setFacturaItems(seed.facturaItems);
    setPagos(seed.pagos);
    setProductos(seed.productos);
    setProveedores(seed.proveedores);
    setCompras(seed.compras);
    setEmpresaConfig(seed.empresaConfig);
    void runDiskWrite('archivos de trabajo', (h) => writeAllToDirectory(h, seed));
    showToast('Datos de prueba cargados (productos, ventas, compras y TC).');
  };

  const handleImportJsonBackup = (snapshot: AppDataSnapshot) => {
    const nowISO = getTodayISO();
    const cleanSnapshot: AppDataSnapshot = {
      clientes: snapshot.clientes,
      facturas: syncFacturasEstados(snapshot.facturas, snapshot.pagos, nowISO),
      facturaItems: snapshot.facturaItems ?? [],
      pagos: snapshot.pagos,
      productos: snapshot.productos ?? [],
      proveedores: snapshot.proveedores,
      compras: syncComprasEstados(snapshot.compras, nowISO),
      empresaConfig: { ...DEFAULT_EMPRESA_CONFIG, ...snapshot.empresaConfig },
    };
    setClientes(cleanSnapshot.clientes);
    setFacturas(cleanSnapshot.facturas);
    setFacturaItems(cleanSnapshot.facturaItems);
    setPagos(cleanSnapshot.pagos);
    setProductos(cleanSnapshot.productos);
    setProveedores(cleanSnapshot.proveedores);
    setCompras(cleanSnapshot.compras);
    setEmpresaConfig(cleanSnapshot.empresaConfig);
    void runDiskWrite('respaldo JSON', (h) => writeAllToDirectory(h, cleanSnapshot));
    showToast('Respaldo JSON restaurado y sincronizado.');
  };

  // PDF & XML Exports
  const handleDownloadInvoicePdf = (factura: FacturaCalculada) => {
    try {
      const fileName = downloadInvoicePdf(factura, empresaConfig);
      showToast(`PDF descargado: ${fileName}`);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? `Error generando PDF: ${err.message}` : 'Error generando PDF',
        'error'
      );
    }
  };

  const handleDownloadInvoiceXml = (factura: FacturaCalculada) => {
    try {
      const xml = buildUbl21InvoiceXml(factura, empresaConfig);
      const fileName = `Factura_${sanitizeFileSegment(factura.serie_numero)}.xml`;
      downloadTextFile(fileName, xml, 'application/xml;charset=utf-8;');
      showToast(`Borrador XML UBL 2.1 descargado: ${fileName}`);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? `Error generando XML: ${err.message}` : 'Error generando XML',
        'error'
      );
    }
  };

  const handleExportClientStatementPdf = (cliente: Cliente) => {
    try {
      const facturasCliente = facturasCalculadas.filter((f) => f.ruc_cliente === cliente.ruc);
      const fileName = downloadClientStatementPdf(
        cliente,
        facturasCliente,
        empresaConfig,
        getTodayISO()
      );
      showToast(`Estado de cuenta descargado: ${fileName}`);
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? `Error generando estado de cuenta: ${err.message}`
          : 'Error generando estado de cuenta PDF',
        'error'
      );
    }
  };

  // SUNAT SFS DATA Folder & Export Handlers
  const handleLinkSfsFolder = useCallback(async () => {
    const result = await pickSfsDataDirectory();
    if (result.status === 'ok') {
      setSfsDirHandle(result.handle);
      setSavedSfsHandle(result.handle);
      showToast(`Carpeta DATA del SFS vinculada: "${result.handle.name}".`);
      return;
    }
    if (result.status === 'cancelled') return;
    if (result.status === 'unsupported') {
      showToast(
        'Tu navegador no soporta la File System Access API. Se usará el modo fallback (.ZIP).',
        'error'
      );
      return;
    }
    showToast(result.message, 'error');
  }, [showToast]);

  const handleReconnectSfsFolder = useCallback(async () => {
    if (!savedSfsHandle) return;
    const granted = await ensureReadWritePermission(savedSfsHandle);
    if (granted) {
      setSfsDirHandle(savedSfsHandle);
      showToast(`Carpeta DATA del SFS reconectada: "${savedSfsHandle.name}".`);
    } else {
      showToast('Permiso denegado para acceder a la carpeta DATA del SFS.', 'error');
    }
  }, [savedSfsHandle, showToast]);

  const handleUnlinkSfsFolder = useCallback(async () => {
    setSfsDirHandle(null);
    setSavedSfsHandle(null);
    await clearSavedSfsDirectoryHandle();
    showToast('Carpeta DATA del SFS desvinculada. Se usará descarga .ZIP.');
  }, [showToast]);

  const handleChangeEstadoSunat = (idFactura: string, estadoSunat: EstadoSunat) => {
    const nextFacturas = facturas.map((f) =>
      f.id === idFactura ? { ...f, estado_sunat: estadoSunat } : f
    );
    setFacturas(nextFacturas);
    void runDiskWrite('facturas.csv', (h) => writeFacturasToDirectory(h, nextFacturas));
    const target = facturas.find((f) => f.id === idFactura);
    showToast(`Estado SUNAT de ${target?.serie_numero ?? 'factura'} actualizado a "${estadoSunat}".`);
  };

  const handleExecuteSfsExport = useCallback(
    async (targetFacturas: readonly FacturaCalculada[]) => {
      if (targetFacturas.length === 0) return;
      setIsSfsExporting(true);
      try {
        const { bundles, allFiles } = generateSfsBatch(targetFacturas, empresaConfig);

        if (sfsDirHandle) {
          await writeSfsFilesToDirectory(sfsDirHandle, allFiles);
        } else {
          const zipBytes = buildSfsZipBytes(allFiles);
          const zipName =
            bundles.length === 1
              ? `${bundles[0].baseName}_SFS.zip`
              : `Lote_SFS_${getTodayISO()}.zip`;
          downloadBinaryFile(zipName, zipBytes, 'application/zip');
        }

        // Transition exported Borrador invoices to 'Exportado SFS' (preserve 'Aceptado SUNAT')
        const exportedIds = new Set(targetFacturas.map((f) => f.id));
        const nextFacturas = facturas.map((f) => {
          if (!exportedIds.has(f.id)) return f;
          if (f.estado_sunat === 'Aceptado SUNAT') return f;
          return { ...f, estado_sunat: 'Exportado SFS' as EstadoSunat };
        });

        setFacturas(nextFacturas);
        setSfsModalState(null);
        void runDiskWrite('facturas.csv', (h) => writeFacturasToDirectory(h, nextFacturas));

        if (sfsDirHandle) {
          showToast(
            `${bundles.length} factura(s) (${allFiles.length} archivos .CAB/.DET/.TRI/.LEY) guardadas en carpeta SFS "${sfsDirHandle.name}".`
          );
        } else {
          const zipLabel =
            bundles.length === 1
              ? `${bundles[0].baseName}_SFS.zip`
              : `Lote_SFS_${getTodayISO()}.zip`;
          showToast(
            `${bundles.length} factura(s) (${allFiles.length} archivos SFS) descargadas en ${zipLabel}.`
          );
        }
      } catch (err: unknown) {
        showToast(
          err instanceof Error
            ? `Error al exportar al SFS: ${err.message}`
            : 'No se pudieron generar los archivos SFS.',
          'error'
        );
      } finally {
        setIsSfsExporting(false);
      }
    },
    [empresaConfig, sfsDirHandle, facturas, runDiskWrite, showToast]
  );

  const handleRequestRowSfsExport = (factura: FacturaCalculada) => {
    if (factura.estado_sunat !== 'Borrador') {
      setSfsModalState({ kind: 'single-confirm', factura });
      return;
    }
    void handleExecuteSfsExport([factura]);
  };

  const handleOpenBatchSfsExport = (
    targetFacturas: readonly FacturaCalculada[],
    scopeLabel: string
  ) => {
    setSfsModalState({
      kind: 'batch',
      facturas: targetFacturas,
      scopeLabel,
    });
  };

  const handleGoToInvoicesWithFilter = (
    estado: Extract<
      FiltroEstadoFactura,
      'vencidas' | 'vencidas_por_vencer' | 'por_cobrar' | 'todas'
    >
  ) => {
    setFiltros({ ...DEFAULT_FILTROS, estado });
    setActiveSection('facturas');
  };

  const openNewInvoiceModal = () => {
    setEditingFactura(null);
    setInvoiceModalOpen(true);
  };

  const openNewCompraModal = () => {
    setEditingCompra(null);
    setPurchaseModalOpen(true);
  };

  if (storageMode === 'unconnected') {
    return (
      <FolderConnectScreen
        savedHandle={savedHandle}
        isBusy={connectBusy}
        errorMessage={connectError}
        onSelectFolder={handleSelectFolder}
        onReconnectSaved={handleReconnectSaved}
        onEnterDemoMode={handleEnterDemoMode}
      />
    );
  }

  return (
    <>
      <Layout
        activeSection={activeSection}
        onNavigate={setActiveSection}
        storageMode={storageMode}
        folderName={dirHandle?.name ?? null}
        isSyncing={isSyncing}
        lastSavedAt={lastSavedAt}
        overdueCount={overdueCount}
        overduePurchasesCount={overduePurchasesCount}
        onRefreshFromFolder={handleRefreshFromFolder}
        onChangeFolder={handleChangeFolder}
        onQuickNewInvoice={openNewInvoiceModal}
      >
        {activeSection === 'resumen' && (
          <DashboardView
            facturas={facturasCalculadas}
            pagos={pagos}
            compras={comprasCalculadas}
            onOpenPaymentModal={(f: FacturaCalculada) => setPayingFacturaId(f.id)}
            onGoToInvoicesWithFilter={handleGoToInvoicesWithFilter}
            onGoToCompras={() => setActiveSection('compras')}
            onCreateInvoice={openNewInvoiceModal}
          />
        )}

        {activeSection === 'facturas' && (
          <InvoicesView
            facturas={facturasCalculadas}
            clientes={clientes}
            filtros={filtros}
            sfsFolderName={sfsDirHandle?.name ?? null}
            onChangeFiltros={setFiltros}
            onNewInvoice={openNewInvoiceModal}
            onEditInvoice={(f) => {
              setEditingFactura(f);
              setInvoiceModalOpen(true);
            }}
            onDeleteInvoice={handleDeleteFactura}
            onOpenPaymentModal={(f) => setPayingFacturaId(f.id)}
            onOpenHistoryModal={(f) => setHistoryFacturaId(f.id)}
            onDownloadPdf={handleDownloadInvoicePdf}
            onDownloadXml={handleDownloadInvoiceXml}
            onExportSfsRow={handleRequestRowSfsExport}
            onExportSfsBatch={handleOpenBatchSfsExport}
            onChangeEstadoSunat={handleChangeEstadoSunat}
          />
        )}

        {activeSection === 'compras' && (
          <PurchasesView
            compras={comprasCalculadas}
            facturas={facturasCalculadas}
            proveedores={proveedores}
            filtros={filtrosCompras}
            onChangeFiltros={setFiltrosCompras}
            onNewCompra={openNewCompraModal}
            onEditCompra={(c) => {
              setEditingCompra(c);
              setPurchaseModalOpen(true);
            }}
            onDeleteCompra={handleDeleteCompra}
            onOpenPayCompra={(c) => setPayingCompraId(c.id)}
            onSaveProveedor={handleSaveProveedor}
            onDeleteProveedor={handleDeleteProveedor}
            onBulkImportProveedores={handleBulkImportProveedores}
          />
        )}

        {activeSection === 'productos' && (
          <ProductsView
            productos={productos}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onBulkImportProducts={handleBulkImportProducts}
          />
        )}

        {activeSection === 'clientes' && (
          <ClientsView
            clientes={clientes}
            facturas={facturasCalculadas}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            onBulkImportClients={handleBulkImportClients}
            onExportClientStatementPdf={handleExportClientStatementPdf}
          />
        )}

        {activeSection === 'configuracion' && (
          <SettingsView
            storageMode={storageMode}
            folderName={dirHandle?.name ?? null}
            sfsFolderName={sfsDirHandle?.name ?? null}
            savedSfsFolderName={savedSfsHandle?.name ?? null}
            data={{
              clientes,
              facturas,
              facturaItems,
              pagos,
              productos,
              proveedores,
              compras,
              empresaConfig,
            }}
            isSyncing={isSyncing}
            onChangeFolder={handleChangeFolder}
            onRefreshFromFolder={handleRefreshFromFolder}
            onLinkSfsFolder={handleLinkSfsFolder}
            onReconnectSfsFolder={handleReconnectSfsFolder}
            onUnlinkSfsFolder={handleUnlinkSfsFolder}
            onLoadSeedData={handleLoadSeedData}
            onImportJsonBackup={handleImportJsonBackup}
            onSaveEmpresaConfig={handleSaveEmpresaConfig}
          />
        )}
      </Layout>

      {/* Sales Modals */}
      <InvoiceFormModal
        isOpen={invoiceModalOpen}
        editingFactura={editingFactura}
        editingItems={editingFacturaItems}
        clientes={clientes}
        productos={productos}
        existingSeries={facturas.map((f) => f.serie_numero)}
        defaultTipoCambio={empresaConfig.tipo_cambio_defecto}
        onClose={() => {
          setInvoiceModalOpen(false);
          setEditingFactura(null);
        }}
        onQuickCreateClient={handleQuickCreateClient}
        onSave={handleSaveFactura}
      />

      <PaymentModal
        factura={payingFactura}
        onClose={() => setPayingFacturaId(null)}
        onSavePayment={handleSavePayment}
      />

      <PaymentHistoryModal
        factura={historyFactura}
        onClose={() => setHistoryFacturaId(null)}
        onDeletePayment={handleDeletePayment}
        onOpenNewPayment={(f) => setPayingFacturaId(f.id)}
      />

      {/* Purchases Modals */}
      <PurchaseFormModal
        isOpen={purchaseModalOpen}
        editingCompra={editingCompra}
        proveedores={proveedores}
        defaultTipoCambio={empresaConfig.tipo_cambio_defecto}
        onClose={() => {
          setPurchaseModalOpen(false);
          setEditingCompra(null);
        }}
        onSave={handleSaveCompra}
      />

      <PurchasePaymentModal
        compra={payingCompra}
        onClose={() => setPayingCompraId(null)}
        onConfirmPayment={handleConfirmCompraPayment}
      />

      {/* SFS SUNAT Export Modal */}
      <SfsExportModal
        modalState={sfsModalState}
        empresaConfig={empresaConfig}
        sfsFolderName={sfsDirHandle?.name ?? null}
        isExporting={isSfsExporting}
        onClose={() => setSfsModalState(null)}
        onLinkSfsFolder={handleLinkSfsFolder}
        onConfirmExport={(list) => void handleExecuteSfsExport(list)}
      />

      {/* Non-intrusive Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-lg shadow-lg border flex items-center gap-2.5 text-xs font-medium ${
            toast.type === 'error'
              ? 'bg-red-950 text-red-50 border-red-800'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
