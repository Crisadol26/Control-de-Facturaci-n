import { useState, type ReactNode } from 'react';
import {
  FileText,
  FolderSync,
  LayoutDashboard,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import type { NavSection, StorageMode } from '../types/models';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  storageMode: StorageMode;
  folderName: string | null;
  isSyncing: boolean;
  lastSavedAt: string | null;
  overdueCount: number;
  overduePurchasesCount: number;
  onRefreshFromFolder: () => void;
  onChangeFolder: () => void;
  onQuickNewInvoice: () => void;
  children: ReactNode;
}

const NAV_ITEMS: ReadonlyArray<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'facturas', label: 'Facturas y Cobranzas', icon: FileText },
  { id: 'compras', label: 'Compras / Gastos', icon: ShoppingBag },
  { id: 'productos', label: 'Productos', icon: Package },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'configuracion', label: 'Configuración', icon: Settings },
];

const SECTION_TITLES: Record<NavSection, string> = {
  resumen: 'Resumen Ejecutivo',
  facturas: 'Facturas y Cobranzas',
  compras: 'Compras / Gastos · Crédito Fiscal',
  productos: 'Catálogo de Productos y Servicios',
  clientes: 'Cartera de Clientes',
  configuracion: 'Configuración y Respaldo',
};

export function Layout({
  activeSection,
  onNavigate,
  storageMode,
  folderName,
  isSyncing,
  lastSavedAt,
  overdueCount,
  overduePurchasesCount,
  onRefreshFromFolder,
  onChangeFolder,
  onQuickNewInvoice,
  children,
}: LayoutProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  const handleSelectNav = (section: NavSection) => {
    onNavigate(section);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Rail Spacer (keeps main content steady without reflow jitter on sidebar hover) */}
      <div className="hidden lg:block w-16 shrink-0" aria-hidden="true" />

      {/* Desktop Collapsible Auto-Hiding Sidebar */}
      <aside
        data-testid="desktop-sidebar"
        data-expanded={sidebarExpanded ? 'true' : 'false'}
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
        onFocus={() => setSidebarExpanded(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setSidebarExpanded(false);
          }
        }}
        className={`hidden lg:flex lg:flex-col fixed inset-y-0 left-0 z-40 bg-white border-r border-slate-200 transition-all duration-200 ease-out overflow-hidden ${
          sidebarExpanded ? 'w-60 shadow-xl' : 'w-16'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center gap-2.5 border-b border-slate-200 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm tracking-tight shrink-0">
            FC
          </div>
          <span
            className={`text-base font-bold tracking-tight text-slate-900 whitespace-nowrap transition-opacity duration-150 ${
              sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            FactuControl
          </span>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Navegación principal" className="flex-1 px-2.5 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const badgeCount =
              item.id === 'facturas'
                ? overdueCount
                : item.id === 'compras'
                ? overduePurchasesCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                title={sidebarExpanded ? undefined : item.label}
                className={`relative w-full flex items-center gap-3 px-2.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="relative flex items-center justify-center w-5 h-5 shrink-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarExpanded && badgeCount > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full text-[9px] font-mono font-bold flex items-center justify-center leading-none ${
                        item.id === 'facturas'
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-600 text-white'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </span>

                <span
                  className={`flex-1 flex items-center justify-between gap-2 min-w-0 transition-opacity duration-150 ${
                    sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                  {item.id === 'facturas' && overdueCount > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        isActive ? 'text-red-300' : 'text-red-600'
                      }`}
                      title={`${overdueCount} facturas vencidas`}
                    >
                      {overdueCount}
                    </span>
                  )}
                  {item.id === 'compras' && overduePurchasesCount > 0 && (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        isActive ? 'text-amber-300' : 'text-amber-700'
                      }`}
                      title={`${overduePurchasesCount} compras vencidas`}
                    >
                      {overduePurchasesCount}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Storage Control */}
        <div className="p-3 border-t border-slate-200 space-y-2.5 shrink-0">
          {sidebarExpanded && (
            <div className="text-xs space-y-1 px-1">
              <p className="font-medium text-slate-900 truncate">
                {storageMode === 'local-folder'
                  ? `Carpeta: ${folderName ?? 'Local'}`
                  : 'Modo Demo (En Memoria)'}
              </p>
              <p className="text-slate-500 truncate">
                {isSyncing
                  ? 'Guardando CSV...'
                  : lastSavedAt
                  ? `Último guardado: ${lastSavedAt}`
                  : storageMode === 'local-folder'
                  ? 'CSV sincronizado'
                  : 'Cambios no guardados en disco'}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onChangeFolder}
            aria-label={
              storageMode === 'local-folder' ? 'Cambiar carpeta' : 'Vincular carpeta local'
            }
            title={storageMode === 'local-folder' ? 'Cambiar carpeta' : 'Vincular carpeta local'}
            className={`w-full inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer ${
              sidebarExpanded ? 'justify-center gap-2 px-3 py-2' : 'justify-center p-2'
            }`}
          >
            <FolderSync className="w-4 h-4 shrink-0" />
            {sidebarExpanded && (
              <span className="whitespace-nowrap">
                {storageMode === 'local-folder' ? 'Cambiar carpeta' : 'Vincular carpeta local'}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 shadow-xl z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-sm">
                  FC
                </div>
                <span className="text-base font-bold text-slate-900">FactuControl</span>
              </div>
              <button
                type="button"
                aria-label="Cerrar menú"
                onClick={() => setMobileNavOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Navegación móvil" className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'facturas' && overdueCount > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold ${
                          isActive ? 'text-red-300' : 'text-red-600'
                        }`}
                      >
                        {overdueCount}
                      </span>
                    )}
                    {item.id === 'compras' && overduePurchasesCount > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums font-semibold ${
                          isActive ? 'text-amber-300' : 'text-amber-700'
                        }`}
                      >
                        {overduePurchasesCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onChangeFolder();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 cursor-pointer"
              >
                <FolderSync className="w-4 h-4" />
                <span>
                  {storageMode === 'local-folder' ? 'Cambiar carpeta' : 'Vincular carpeta local'}
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 sticky top-0 z-30 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Abrir menú de navegación"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Sync Status Text Indicator */}
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 border-r border-slate-200 pr-3">
              {storageMode === 'local-folder' ? (
                <>
                  <span className="truncate max-w-[260px]">
                    {isSyncing
                      ? 'Sincronizando CSV...'
                      : `Sincronizado con carpeta local: ${folderName ?? ''}`}
                  </span>
                  <button
                    type="button"
                    onClick={onRefreshFromFolder}
                    disabled={isSyncing}
                    aria-label="Refrescar archivos CSV desde carpeta local"
                    title="Recargar CSV desde la carpeta local"
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onChangeFolder}
                  className="text-amber-700 hover:text-amber-900 font-medium underline underline-offset-4 whitespace-nowrap cursor-pointer"
                >
                  Modo Demo (En Memoria) · Vincular carpeta
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onQuickNewInvoice}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Nueva Factura</span>
            </button>
          </div>
        </header>

        {/* Mobile Demo Banner */}
        {storageMode === 'demo-memory' && (
          <div className="md:hidden px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
            <span>Modo Demo (datos solo en memoria)</span>
            <button
              type="button"
              onClick={onChangeFolder}
              className="font-semibold underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              Vincular carpeta
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
