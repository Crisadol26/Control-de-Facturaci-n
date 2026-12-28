import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  UNIDADES_MEDIDA,
  type Moneda,
  type Producto,
} from '../types/models';
import { formatCurrency, generateId, round4 } from '../utils/finance';
import { parseProductosCsv, serializeProductosCsv } from '../utils/csv';
import { downloadTextFile } from '../services/fileSystemStorage';

interface ProductsViewProps {
  productos: readonly Producto[];
  onSaveProduct: (producto: Producto, isEdit: boolean) => void;
  onDeleteProduct: (idProducto: string) => void;
  onBulkImportProducts: (incoming: Producto[]) => { added: number; updated: number };
}

export function ProductsView({
  productos,
  onSaveProduct,
  onDeleteProduct,
  onBulkImportProducts,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [monedaFilter, setMonedaFilter] = useState<'TODAS' | Moneda>('TODAS');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Producto | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Form fields
  const [codigo, setCodigo] = useState('');
  const [unidadMedida, setUnidadMedida] = useState<string>('NIU/UND');
  const [descripcion, setDescripcion] = useState('');
  const [precioInput, setPrecioInput] = useState('');
  const [moneda, setMoneda] = useState<Moneda>('PEN');
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productos
      .filter((p) => {
        if (monedaFilter !== 'TODAS' && p.moneda !== monedaFilter) return false;
        if (!q) return true;
        return (
          p.codigo.toLowerCase().includes(q) ||
          p.descripcion.toLowerCase().includes(q) ||
          p.unidad_medida.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [productos, search, monedaFilter]);

  const openCreate = () => {
    setEditing(null);
    setCodigo('');
    setUnidadMedida('NIU/UND');
    setDescripcion('');
    setPrecioInput('');
    setMoneda('PEN');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Producto) => {
    setEditing(p);
    setCodigo(p.codigo);
    setUnidadMedida(p.unidad_medida || 'NIU/UND');
    setDescripcion(p.descripcion);
    setPrecioInput(String(p.precio_unitario));
    setMoneda(p.moneda);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanCode = codigo.trim().toUpperCase();
    if (!cleanCode) {
      setFormError('El código del producto o servicio es obligatorio.');
      return;
    }
    if (!descripcion.trim()) {
      setFormError('La descripción es obligatoria.');
      return;
    }

    const parsedPrice = Number(precioInput);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError('Ingresa un precio unitario válido (0 o mayor).');
      return;
    }

    const duplicate = productos.some(
      (p) =>
        p.codigo.toUpperCase() === cleanCode && (!editing || editing.id !== p.id)
    );
    if (duplicate) {
      setFormError(`Ya existe un producto registrado con el código ${cleanCode}.`);
      return;
    }

    onSaveProduct(
      {
        id: editing?.id ?? generateId('prod'),
        codigo: cleanCode,
        unidad_medida: unidadMedida.trim() || 'NIU/UND',
        descripcion: descripcion.trim(),
        precio_unitario: round4(parsedPrice),
        moneda,
      },
      Boolean(editing)
    );
    setModalOpen(false);
  };

  const handleCsvImport = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportFeedback(null);
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseProductosCsv(text).filter((p) => p.codigo && p.descripcion);
      if (parsed.length === 0) {
        setImportError(
          'No se encontraron productos válidos. Verifica columnas: codigo, unidad_medida, descripcion, precio_unitario, moneda.'
        );
      } else {
        const { added, updated } = onBulkImportProducts(parsed);
        setImportFeedback(
          `Catálogo actualizado: ${added} producto(s) nuevo(s) y ${updated} actualizado(s) en productos.csv.`
        );
      }
    } catch {
      setImportError('No se pudo leer el archivo CSV seleccionado.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    const sample: Producto[] = [
      {
        id: 'prod_ejemplo_1',
        codigo: 'SERV-001',
        unidad_medida: 'ZZ/SERV',
        descripcion: 'Servicio técnico especializado',
        precio_unitario: 450.0,
        moneda: 'PEN',
      },
    ];
    downloadTextFile(
      'plantilla_productos.csv',
      serializeProductosCsv(sample),
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-5">
      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, descripción o unidad..."
              aria-label="Buscar en catálogo de productos"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={monedaFilter}
            onChange={(e) => setMonedaFilter(e.target.value as 'TODAS' | Moneda)}
            aria-label="Filtrar productos por moneda"
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="TODAS">PEN y USD</option>
            <option value="PEN">Solo Soles (PEN)</option>
            <option value="USD">Solo Dólares (USD)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plantilla CSV</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar CSV</span>
          </button>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Producto</span>
          </button>
        </div>
      </div>

      {importFeedback && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-medium text-emerald-800"
        >
          {importFeedback}
        </div>
      )}
      {importError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-red-800"
        >
          {importError}
        </div>
      )}

      {/* Catalog Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Package className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">
              {productos.length === 0
                ? 'Aún no hay productos o servicios en el catálogo'
                : 'No se encontraron productos con ese criterio'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Registra tus productos o servicios habituales en{' '}
              <code className="font-mono text-slate-700">productos.csv</code> para seleccionarlos
              rápidamente al emitir facturas.
            </p>
            {productos.length === 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Registrar primer producto</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Código</th>
                  <th className="py-3 px-4 whitespace-nowrap">Unidad (SUNAT)</th>
                  <th className="py-3 px-4">Descripción</th>
                  <th className="py-3 px-4 whitespace-nowrap">Moneda</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Precio Unitario (sin IGV)
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap font-mono font-semibold text-slate-900">
                      {p.codigo}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600">
                      {p.unidad_medida}
                    </td>
                    <td className="py-3 px-4 text-slate-800">{p.descripcion}</td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600">
                      {p.moneda}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums font-semibold text-slate-900">
                      {formatCurrency(p.precio_unitario, p.moneda)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === p.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProduct(p.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Editar producto ${p.codigo}`}
                            title="Editar producto"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label={`Eliminar producto ${p.codigo}`}
                            title="Eliminar producto"
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Mostrando <strong className="text-slate-900">{filtered.length}</strong> de{' '}
              <strong className="text-slate-900">{productos.length}</strong> productos en{' '}
              <code className="font-mono text-slate-700">productos.csv</code>
            </span>
            <span className="text-slate-500">
              Los precios unitarios corresponden a Valor Venta (sin IGV 18%)
            </span>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 id="product-modal-title" className="text-base font-semibold text-slate-900">
                  {editing ? `Editar producto ${editing.codigo}` : 'Nuevo producto o servicio'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Se guarda automáticamente en productos.csv para usar en facturas.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar formulario de producto"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prod-codigo" className="block text-xs font-medium text-slate-700 mb-1">
                    Código *
                  </label>
                  <input
                    id="prod-codigo"
                    type="text"
                    required
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                    placeholder="Ej. SERV-001"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label htmlFor="prod-unidad" className="block text-xs font-medium text-slate-700 mb-1">
                    Unidad de Medida *
                  </label>
                  <select
                    id="prod-unidad"
                    value={unidadMedida}
                    onChange={(e) => setUnidadMedida(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {UNIDADES_MEDIDA.map((u) => (
                      <option key={u.code} value={u.code}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="prod-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción del bien o servicio *
                </label>
                <input
                  id="prod-desc"
                  type="text"
                  required
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Ej. Servicio de mantenimiento preventivo de maquinaria"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prod-moneda" className="block text-xs font-medium text-slate-700 mb-1">
                    Moneda *
                  </label>
                  <select
                    id="prod-moneda"
                    value={moneda}
                    onChange={(e) => setMoneda(e.target.value as Moneda)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="PEN">Soles (PEN - S/)</option>
                    <option value="USD">Dólares (USD - US$)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="prod-precio" className="block text-xs font-medium text-slate-700 mb-1">
                    Precio Unitario (Valor Venta sin IGV) *
                  </label>
                  <input
                    id="prod-precio"
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={precioInput}
                    onChange={(e) => setPrecioInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  {editing ? 'Guardar cambios' : 'Guardar Producto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
