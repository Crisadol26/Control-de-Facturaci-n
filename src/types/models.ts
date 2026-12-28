export type Moneda = 'PEN' | 'USD';

export type DashboardCurrencyView = 'CONSOLIDADO_PEN' | 'PEN' | 'USD';

export type EstadoFactura = 'Pagado' | 'Pago Parcial' | 'Pendiente' | 'Vencido';

export type EstadoSunat = 'Borrador' | 'Exportado SFS' | 'Aceptado SUNAT';

export const ESTADOS_SUNAT: readonly EstadoSunat[] = [
  'Borrador',
  'Exportado SFS',
  'Aceptado SUNAT',
] as const;

export type MedioPago =
  | 'Transferencia'
  | 'Yape/Plin'
  | 'Detracción'
  | 'Cheque'
  | 'Efectivo';

export const MEDIOS_PAGO: readonly MedioPago[] = [
  'Transferencia',
  'Yape/Plin',
  'Detracción',
  'Cheque',
  'Efectivo',
] as const;

export const DIAS_CREDITO_PRESETS: readonly number[] = [0, 15, 30, 45, 60] as const;

export type TipoGasto =
  | 'Insumos'
  | 'Servicios'
  | 'Transporte'
  | 'Logística'
  | 'Varios';

export const TIPOS_GASTO: readonly TipoGasto[] = [
  'Insumos',
  'Servicios',
  'Transporte',
  'Logística',
  'Varios',
] as const;

export const UNIDADES_MEDIDA = [
  { code: 'NIU/UND', sunatCode: 'NIU', label: 'NIU/UND (Unidad)' },
  { code: 'ZZ/SERV', sunatCode: 'ZZ', label: 'ZZ/SERV (Servicio)' },
  { code: 'KG', sunatCode: 'KGM', label: 'KG (Kilogramo)' },
  { code: 'GLN', sunatCode: 'GLL', label: 'GLN (Galón)' },
  { code: 'CAJA', sunatCode: 'BX', label: 'CAJA (Caja)' },
  { code: 'MTR', sunatCode: 'MTR', label: 'MTR (Metro)' },
  { code: 'LTR', sunatCode: 'LTR', label: 'LTR (Litro)' },
] as const;

export interface EmpresaConfig {
  razon_social: string;
  ruc: string;
  direccion: string;
  telefono: string;
  correo: string;
  tipo_cambio_defecto: number; // Default daily USD -> PEN exchange rate (e.g. 3.750)
}

export const DEFAULT_EMPRESA_CONFIG: EmpresaConfig = {
  razon_social: '',
  ruc: '',
  direccion: '',
  telefono: '',
  correo: '',
  tipo_cambio_defecto: 3.75,
};

export interface Cliente {
  id: string;
  ruc: string;
  razon_social: string;
  contacto: string;
  telefono: string;
  correo: string;
  dias_credito_defecto: number;
  notas: string;
}

export interface Proveedor {
  id: string;
  ruc: string;
  razon_social: string;
  contacto: string;
  telefono: string;
  correo: string;
  dias_credito_defecto: number;
  notas: string;
}

export interface Producto {
  id: string;
  codigo: string;
  unidad_medida: string; // e.g. NIU/UND, ZZ/SERV, KG, GLN, CAJA
  descripcion: string;
  precio_unitario: number; // Base unit price (Valor Unitario sin IGV)
  moneda: Moneda;
}

export interface FacturaItem {
  id: string;
  id_factura: string;
  serie_numero: string;
  orden: number;
  cantidad: number;
  unidad_medida: string;
  codigo_producto: string;
  descripcion: string;
  precio_unitario: number;
  importe: number; // cantidad * precio_unitario (base sin IGV)
}

export interface Factura {
  id: string;
  serie_numero: string;
  fecha_emision: string; // YYYY-MM-DD
  ruc_cliente: string;
  razon_social: string;
  dias_credito: number;
  fecha_vencimiento: string; // YYYY-MM-DD
  moneda: Moneda;
  importe_total: number;
  subtotal: number;
  igv: number;
  tipo_cambio: number; // 1.000 for PEN; e.g. 3.755 for USD
  total_pen: number; // importe_total * tipo_cambio
  igv_pen: number; // igv * tipo_cambio
  observaciones: string;
  estado: EstadoFactura;
  estado_sunat: EstadoSunat;
}

export interface Compra {
  id: string;
  serie_numero: string;
  fecha_emision: string; // YYYY-MM-DD
  ruc_proveedor: string;
  razon_social: string;
  tipo_gasto: string;
  dias_credito: number;
  fecha_vencimiento: string; // YYYY-MM-DD
  moneda: Moneda;
  importe_total: number;
  subtotal: number;
  igv_credito_fiscal: number;
  tipo_cambio: number; // 1.000 for PEN; e.g. 3.755 for USD
  total_pen: number; // importe_total * tipo_cambio
  igv_credito_fiscal_pen: number; // igv_credito_fiscal * tipo_cambio
  estado_pago: EstadoFactura;
  monto_pagado: number;
  observaciones: string;
}

export interface Pago {
  id_pago: string;
  id_factura: string;
  serie_numero: string;
  fecha_pago: string; // YYYY-MM-DD
  monto: number;
  moneda: Moneda;
  medio_pago: MedioPago;
  nro_operacion: string;
  observaciones: string;
}

export type SemaforoEstado = 'pagado' | 'pendiente' | 'por_vencer' | 'parcial' | 'vencido';

export interface FacturaCalculada extends Factura {
  monto_pagado: number;
  saldo_pendiente: number;
  monto_pagado_pen: number;
  saldo_pendiente_pen: number;
  dias_diferencia: number; // >= 0: días restantes; < 0: días de atraso (valor negativo)
  dias_atraso: number; // > 0 solo si está vencida con saldo > 0
  por_vencer_pronto: boolean; // <= 3 días restantes y saldo > 0
  semaforo: SemaforoEstado;
  pagos: Pago[];
  items: FacturaItem[];
}

export interface CompraCalculada extends Compra {
  subtotal_pen: number;
  saldo_pendiente: number;
  saldo_pendiente_pen: number;
  dias_diferencia: number;
  dias_atraso: number;
  por_vencer_pronto: boolean;
  semaforo: SemaforoEstado;
}

export type FiltroEstadoFactura =
  | 'todas'
  | 'vencidas'
  | 'vencidas_por_vencer'
  | 'por_cobrar'
  | 'pagadas'
  | 'parcial';

export interface FiltrosFacturas {
  estado: FiltroEstadoFactura;
  clienteRuc: string;
  moneda: 'TODAS' | Moneda;
  fechaDesde: string;
  fechaHasta: string;
  busqueda: string;
}

export type FiltroEstadoCompra =
  | 'todas'
  | 'vencidas'
  | 'por_pagar'
  | 'parcial'
  | 'pagadas';

export interface FiltrosCompras {
  estado: FiltroEstadoCompra;
  proveedorRuc: string;
  tipoGasto: string;
  moneda: 'TODAS' | Moneda;
  fechaDesde: string;
  fechaHasta: string;
  busqueda: string;
}

export interface DashboardMetrics {
  view: DashboardCurrencyView;
  displayMoneda: Moneda;
  totalFacturadoMes: number;
  cantidadFacturasMes: number;
  totalCobrado: number;
  cantidadPagosPeriodo: number;
  totalPorCobrarEnPlazo: number;
  cantidadPorCobrarEnPlazo: number;
  totalVencido: number;
  cantidadVencidas: number;
  clientesConDeudaVencida: number;
  facturasPorVencerPronto: number;
  igvVentasMesPEN: number;
}

export interface ComprasDashboardMetrics {
  view: DashboardCurrencyView;
  displayMoneda: Moneda;
  totalComprasMes: number;
  subtotalComprasMesPEN: number;
  cantidadComprasMes: number;
  igvCreditoFiscalMesPEN: number;
  cantidadComprasMesTotal: number;
  totalPorPagar: number;
  cantidadPorPagar: number;
  totalPorPagarVencido: number;
  cantidadPorPagarVencidas: number;
}

export interface FiscalIgvComparison {
  period: string;
  subtotalComprasPEN: number;
  igvVentasPEN: number;
  igvComprasPEN: number;
  igvNetoPEN: number; // igvVentasPEN - igvComprasPEN (>0 a pagar, <=0 saldo a favor)
  cantidadVentas: number;
  cantidadCompras: number;
}

export type TimelineGranularity = 'mensual' | 'semanal';

export interface TimelinePoint {
  bucketKey: string;
  label: string;
  cobrado: number;
  porCobrar: number;
  vencido: number;
}

export type StorageMode = 'unconnected' | 'local-folder' | 'demo-memory';

export type NavSection =
  | 'resumen'
  | 'facturas'
  | 'compras'
  | 'productos'
  | 'clientes'
  | 'configuracion';

export interface AppDataSnapshot {
  clientes: Cliente[];
  facturas: Factura[];
  facturaItems: FacturaItem[];
  pagos: Pago[];
  productos: Producto[];
  proveedores: Proveedor[];
  compras: Compra[];
  empresaConfig: EmpresaConfig;
}

export interface AppBackupPayload {
  version: string;
  exportedAt: string;
  app: 'FactuControl' | 'KipuCobro';
  data: AppDataSnapshot;
}
