import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  FileDown,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DIAS_CREDITO_PRESETS,
  type Cliente,
  type FacturaCalculada,
} from '../types/models';
import { parseClientesCsv, serializeClientesCsv } from '../utils/csv';
import { generateId, isValidRuc } from '../utils/finance';
import { downloadTextFile } from '../services/fileSystemStorage';

interface ClientsViewProps {
  clientes: readonly Cliente[];
  facturas: readonly FacturaCalculada[];
  onSaveClient: (cliente: Cliente, isEdit: boolean) => void;
  onDeleteClient: (idCliente: string) => void;
  onBulkImportClients: (incoming: Cliente[]) => { added: number; updated: number };
  onExportClientStatementPdf: (cliente: Cliente) => void;
}

export function ClientsView({
  clientes,
  facturas,
  onSaveClient,
  onDeleteClient,
  onBulkImportClients,
  onExportClientStatementPdf,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Cliente | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Form state
  const [ruc, setRuc] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [contacto, setContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [diasCredito, setDiasCredito] = useState<number>(30);
  const [notas, setNotas] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filteredClientes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? clientes.filter(
          (c) =>
            c.ruc.toLowerCase().includes(q) ||
            c.razon_social.toLowerCase().includes(q) ||
            c.contacto.toLowerCase().includes(q)
        )
      : [...clientes];
    return list.sort((a, b) => a.razon_social.localeCompare(b.razon_social));
  }, [clientes, search]);

  const pendingCountByRuc = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of facturas) {
      if (f.saldo_pendiente > 0) {
        map.set(f.ruc_cliente, (map.get(f.ruc_cliente) ?? 0) + 1);
      }
    }
    return map;
  }, [facturas]);

  const openCreateModal = () => {
    setEditingClient(null);
    setRuc('');
    setRazonSocial('');
    setContacto('');
    setTelefono('');
    setCorreo('');
    setDiasCredito(30);
    setNotas('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (c: Cliente) => {
    setEditingClient(c);
    setRuc(c.ruc);
    setRazonSocial(c.razon_social);
    setContacto(c.contacto);
    setTelefono(c.telefono);
    setCorreo(c.correo);
    setDiasCredito(c.dias_credito_defecto);
    setNotas(c.notas);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanRuc = ruc.replace(/\D/g, '');
    if (!isValidRuc(cleanRuc)) {
      setFormError('El RUC debe tener exactamente 11 dígitos numéricos.');
      return;
    }

    if (!razonSocial.trim()) {
      setFormError('La Razón Social es obligatoria.');
      return;
    }

    const duplicate = clientes.some(
      (c) => c.ruc === cleanRuc && (!editingClient || editingClient.id !== c.id)
    );
    if (duplicate) {
      setFormError(`Ya existe un cliente registrado con el RUC ${cleanRuc}.`);
      return;
    }

    const cliente: Cliente = {
      id: editingClient?.id ?? generateId('cli'),
      ruc: cleanRuc,
      razon_social: razonSocial.trim(),
      contacto: contacto.trim(),
      telefono: telefono.trim(),
      correo: correo.trim(),
      dias_credito_defecto: Math.max(0, Math.trunc(diasCredito)),
      notas: notas.trim(),
    };

    onSaveClient(cliente, Boolean(editingClient));
    setModalOpen(false);
  };

  const handleCsvFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setImportFeedback(null);
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseClientesCsv(text).filter((c) => isValidRuc(c.ruc) && c.razon_social.trim());
      if (parsed.length === 0) {
        setImportError(
          'No se encontraron filas válidas en el CSV. Verifica las columnas: ruc (11 dígitos), razon_social, contacto, telefono, correo, dias_credito_defecto, notas.'
        );
      } else {
        const { added, updated } = onBulkImportClients(parsed);
        setImportFeedback(
          `Importación completada: ${added} cliente(s) nuevo(s) y ${updated} actualizado(s) en clientes.csv.`
        );
      }
    } catch {
      setImportError('Error al leer el archivo CSV seleccionado.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDownloadTemplate = () => {
    const sample: Cliente[] = [
      {
        id: 'cli_ejemplo_1',
        ruc: '20548796321',
        razon_social: 'Empresa Ejemplo S.A.C.',
        contacto: 'Ana Torres',
        telefono: '+51 987 654 321',
        correo: 'pagos@ejemplo.pe',
        dias_credito_defecto: 30,
        notas: 'Observaciones opcionales',
      },
    ];
    downloadTextFile(
      'plantilla_clientes.csv',
      serializeClientesCsv(sample),
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Bar: Search & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente por RUC, Razón Social o contacto..."
            aria-label="Buscar cliente por RUC o Razón Social"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCsvFileChange}
            className="hidden"
            aria-label="Seleccionar archivo CSV de clientes"
          />
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plantilla CSV</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo Cliente</span>
          </button>
        </div>
      </div>

      {importFeedback && (
        <div
          role="status"
          className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2"
        >
          <span>{importFeedback}</span>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setImportFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {importError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800 flex items-center justify-between gap-2"
        >
          <span>{importError}</span>
          <button
            type="button"
            aria-label="Cerrar error"
            onClick={() => setImportError(null)}
            className="text-red-700 hover:text-red-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clients Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredClientes.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              {clientes.length === 0
                ? 'Tu cartera de clientes está vacía'
                : 'No hay clientes que coincidan con tu búsqueda'}
            </p>
            <p className="text-xs text-slate-500">
              {clientes.length === 0
                ? 'Registra un cliente manualmente o importa un listado desde CSV.'
                : 'Verifica el RUC o Razón Social ingresado.'}
            </p>
            {clientes.length === 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar primer cliente</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">RUC</th>
                  <th className="py-3 px-4">Razón Social</th>
                  <th className="py-3 px-4">Contacto</th>
                  <th className="py-3 px-4 whitespace-nowrap">Teléfono / Correo</th>
                  <th className="py-3 px-4 whitespace-nowrap">Crédito defecto</th>
                  <th className="py-3 px-4">Notas</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredClientes.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap align-top">
                      {c.ruc}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 text-xs sm:text-sm align-top">
                      {c.razon_social}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 align-top whitespace-nowrap">
                      {c.contacto || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 align-top">
                      <div className="font-mono tabular-nums">{c.telefono || '—'}</div>
                      <div className="text-[11px] text-slate-500">{c.correo || ''}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap align-top tabular-nums">
                      {c.dias_credito_defecto === 0
                        ? 'Contado (0d)'
                        : `${c.dias_credito_defecto} días`}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-[200px] truncate align-top" title={c.notas}>
                      {c.notas || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap align-top">
                      {confirmDeleteId === c.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteClient(c.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onExportClientStatementPdf(c)}
                            aria-label={`Exportar Estado de Cuenta PDF de ${c.razon_social}`}
                            title="Exportar Estado de Cuenta (PDF)"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 text-slate-700 text-[11px] font-medium transition-colors cursor-pointer mr-1"
                          >
                            <FileDown className="w-3.5 h-3.5 shrink-0" />
                            <span className="whitespace-nowrap">
                              Estado PDF
                              {(pendingCountByRuc.get(c.ruc) ?? 0) > 0
                                ? ` (${pendingCountByRuc.get(c.ruc)})`
                                : ''}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            aria-label={`Editar cliente ${c.razon_social}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(c.id)}
                            aria-label={`Eliminar cliente ${c.razon_social}`}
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
        {filteredClientes.length > 0 && (
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 tabular-nums">
            Total en cartera: <strong className="text-slate-900">{filteredClientes.length}</strong>{' '}
            {filteredClientes.length === 1 ? 'cliente' : 'clientes'}
          </div>
        )}
      </div>

      {/* Create / Edit Client Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-xl my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2 id="client-modal-title" className="text-base font-semibold text-slate-900">
                {editingClient ? 'Editar cliente' : 'Registrar nuevo cliente'}
              </h2>
              <button
                type="button"
                aria-label="Cerrar formulario de cliente"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cli-ruc" className="block text-xs font-medium text-slate-700 mb-1">
                    RUC (11 dígitos) *
                  </label>
                  <input
                    id="cli-ruc"
                    type="text"
                    inputMode="numeric"
                    maxLength={11}
                    required
                    value={ruc}
                    onChange={(e) => setRuc(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="20548796321"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cli-razon" className="block text-xs font-medium text-slate-700 mb-1">
                    Razón Social *
                  </label>
                  <input
                    id="cli-razon"
                    type="text"
                    required
                    value={razonSocial}
                    onChange={(e) => setRazonSocial(e.target.value)}
                    placeholder="Ej. Industrias del Perú S.A.C."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cli-contacto" className="block text-xs font-medium text-slate-700 mb-1">
                    Persona de contacto
                  </label>
                  <input
                    id="cli-contacto"
                    type="text"
                    value={contacto}
                    onChange={(e) => setContacto(e.target.value)}
                    placeholder="Ej. María Pérez"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="cli-telefono" className="block text-xs font-medium text-slate-700 mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    id="cli-telefono"
                    type="text"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    placeholder="+51 999 888 777"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cli-correo" className="block text-xs font-medium text-slate-700 mb-1">
                    Correo electrónico
                  </label>
                  <input
                    id="cli-correo"
                    type="email"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    placeholder="tesoreria@empresa.pe"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="cli-dias" className="block text-xs font-medium text-slate-700 mb-1">
                    Días de crédito por defecto
                  </label>
                  <input
                    id="cli-dias"
                    type="number"
                    min={0}
                    max={365}
                    value={diasCredito}
                    onChange={(e) => setDiasCredito(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500 mr-1">Condición habitual:</span>
                {DIAS_CREDITO_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiasCredito(d)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      diasCredito === d
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {d === 0 ? 'Contado' : `${d} días`}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="cli-notas" className="block text-xs font-medium text-slate-700 mb-1">
                  Notas administrativas
                </label>
                <textarea
                  id="cli-notas"
                  rows={2}
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Días de pago, requerimientos de orden de compra, cuenta de detracción..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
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
                  className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  {editingClient ? 'Guardar cambios' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
