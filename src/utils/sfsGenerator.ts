import type {
  EmpresaConfig,
  FacturaCalculada,
  FacturaItem,
} from '../types/models';
import { isValidRuc, round2, round4 } from './finance';
import { amountToSpanishWords, resolveSunatUnitCode } from './ublXmlGenerator';
import { buildZipArchive, type ZipEntryInput } from './zipBuilder';

export type SfsFileExtension = 'CAB' | 'DET' | 'TRI' | 'LEY';

export interface SfsGeneratedFile {
  ext: SfsFileExtension;
  fileName: string;
  content: string; // UTF-8 without BOM, pipe-delimited ('|')
}

export interface SfsInvoiceBundle {
  facturaId: string;
  serieNumero: string;
  baseName: string; // {RUC_EMISOR}-01-{SERIE}-{CORRELATIVO}
  files: readonly SfsGeneratedFile[];
}

/**
 * Strips pipe characters ('|') and newlines so SFS pipe-delimited rows remain structurally valid.
 */
function sanitizePipeField(value: string | number | null | undefined, maxLen = 250): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw
    .replace(/\|/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

/**
 * Splits a Peruvian invoice series & correlative (e.g. "F001-000412") into
 * SFS-compliant { serie: "F001", correlativo: "00000412" } (8-digit zero-padded correlative).
 */
export function parseSerieCorrelativo(serieNumero: string): {
  serie: string;
  correlativo: string;
} {
  const clean = (serieNumero || '').trim().toUpperCase();
  const hyphenIdx = clean.indexOf('-');
  if (hyphenIdx === -1) {
    const letters = clean.replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'F001';
    const digits = clean.replace(/\D/g, '').slice(-8) || '1';
    return {
      serie: letters,
      correlativo: digits.padStart(8, '0'),
    };
  }

  const rawSerie = clean.slice(0, hyphenIdx).replace(/[^A-Z0-9]/g, '') || 'F001';
  const rawCorr = clean.slice(hyphenIdx + 1).replace(/\D/g, '') || '1';
  const correlativo = rawCorr.length > 8 ? rawCorr.slice(-8) : rawCorr.padStart(8, '0');
  return { serie: rawSerie, correlativo };
}

/**
 * Computes the official SUNAT SFS base filename:
 * `{RUC_EMISOR}-01-{SERIE}-{CORRELATIVO}`
 */
export function buildSfsBaseFileName(rucEmisor: string, serieNumero: string): string {
  const cleanRuc = (rucEmisor || '').replace(/\D/g, '');
  const rucSegment = cleanRuc.length === 11 ? cleanRuc : '00000000000';
  const { serie, correlativo } = parseSerieCorrelativo(serieNumero);
  return `${rucSegment}-01-${serie}-${correlativo}`;
}

/**
 * Generates the 4 SUNAT Facturador (SFS v1.3.4 / v1.4 - UBL 2.1) flat text files
 * for a Type 01 Invoice (Factura): `.CAB`, `.DET`, `.TRI`, `.LEY`.
 *
 * All files are UTF-8 (without BOM) and pipe-delimited (`|`) as required by SFS DATA/.
 */
export function generateSfsFilesForInvoice(
  factura: FacturaCalculada,
  empresa: EmpresaConfig,
  itemsOverride?: readonly FacturaItem[]
): SfsInvoiceBundle {
  const cleanEmisorRuc = (empresa.ruc || '').replace(/\D/g, '');
  if (!isValidRuc(cleanEmisorRuc)) {
    throw new Error(
      'Configura el RUC de tu empresa (11 dígitos) en Configuración antes de exportar archivos SFS.'
    );
  }
  const cleanClienteRuc = (factura.ruc_cliente || '').replace(/\D/g, '');
  if (!isValidRuc(cleanClienteRuc)) {
    throw new Error(
      `La factura ${factura.serie_numero} no tiene un RUC de cliente válido de 11 dígitos.`
    );
  }

  const baseName = buildSfsBaseFileName(cleanEmisorRuc, factura.serie_numero);
  const subtotal = round2(factura.subtotal);
  const igv = round2(factura.igv);
  const importeTotal = round2(factura.importe_total);
  const razonSocialCliente = sanitizePipeField(factura.razon_social, 150) || 'CLIENTE';
  const fechaEmision = factura.fecha_emision || '';
  const fechaVencimiento = factura.fecha_vencimiento || fechaEmision || '-';

  // 1. .CAB (Cabecera - SUNAT SFS UBL 2.1, 18 campos)
  // tipOperacion|fecEmision|horEmision|fecVencimiento|codLocalEmisor|tipDocUsuario|numDocUsuario|
  // rznSocialUsuario|tipMoneda|sumTotTributos|sumTotValVenta|sumPrecioVenta|sumDescTotal|
  // sumOtrosCargos|sumTotalAnticipos|sumImpVenta|ublVersionId|customizationId|
  const cabFields = [
    '0101', // Tipo de operación: Venta interna
    fechaEmision,
    '00:00:00', // Hora de emisión
    fechaVencimiento,
    '0000', // Código domicilio fiscal emisor
    '6', // Tipo documento cliente: RUC
    cleanClienteRuc,
    razonSocialCliente,
    factura.moneda,
    igv.toFixed(2), // Sumatoria de tributos (IGV)
    subtotal.toFixed(2), // Total valor de venta (Op. Gravada)
    importeTotal.toFixed(2), // Total precio de venta
    '0.00', // Total descuentos
    '0.00', // Sumatoria otros cargos
    '0.00', // Total anticipos
    importeTotal.toFixed(2), // Importe total de la venta
    '2.1', // Versión UBL
    '2.0', // Versión Customization SUNAT
  ];
  const cabContent = `${cabFields.join('|')}|\n`;

  // Resolve items (or synthesize 1 fallback line for legacy invoices without saved items)
  const rawItems = itemsOverride && itemsOverride.length > 0 ? itemsOverride : factura.items;
  const items: FacturaItem[] =
    rawItems.length > 0
      ? [...rawItems]
      : [
          {
            id: `${factura.id}_item_1`,
            id_factura: factura.id,
            serie_numero: factura.serie_numero,
            orden: 1,
            cantidad: 1,
            unidad_medida: 'ZZ/SERV',
            codigo_producto: 'SERV-001',
            descripcion:
              factura.observaciones.trim() ||
              `Servicio / venta según comprobante ${factura.serie_numero}`,
            precio_unitario: subtotal,
            importe: subtotal,
          },
        ];

  // Reconcile per-line IGV rounding against header IGV so Σ lineIgv === igv (avoids SUNAT SFS 0.01 error)
  const rawLineBases = items.map((it) => round2(it.importe));
  const rawLineIgvs = rawLineBases.map((base) => round2(base * 0.18));
  const sumLineIgvsCents = rawLineIgvs.reduce((acc, v) => acc + Math.round(v * 100), 0);
  const headerIgvCents = Math.round(igv * 100);
  const igvDiffCents = headerIgvCents - sumLineIgvsCents;
  if (rawLineIgvs.length > 0 && Math.abs(igvDiffCents) <= items.length) {
    const lastIdx = rawLineIgvs.length - 1;
    rawLineIgvs[lastIdx] = round2(Math.max(0, rawLineIgvs[lastIdx] + igvDiffCents / 100));
  }

  // 2. .DET (Detalle - 1 línea por ítem, SUNAT SFS UBL 2.1, 36 campos)
  const detLines = items.map((item, idx) => {
    const unitSunat = resolveSunatUnitCode(item.unidad_medida);
    const qty = Math.max(0.01, round2(item.cantidad));
    const codigo =
      sanitizePipeField(item.codigo_producto, 30) || `ITEM-${String(idx + 1).padStart(3, '0')}`;
    const descripcion = sanitizePipeField(item.descripcion, 250) || `ITEM ${idx + 1}`;
    const valorUnitario = round4(item.precio_unitario);
    const valorVentaItem = rawLineBases[idx];
    const igvItem = rawLineIgvs[idx];
    const precioUnitarioConIgv = round2(valorUnitario * 1.18);

    const fields = [
      unitSunat, // 1. Unidad de medida SUNAT (NIU, ZZ, KGM, etc.)
      qty.toFixed(2), // 2. Cantidad
      codigo, // 3. Código de producto
      '-', // 4. Código producto SUNAT
      descripcion, // 5. Descripción
      valorUnitario.toFixed(4), // 6. Valor unitario (sin IGV)
      igvItem.toFixed(2), // 7. Sumatoria tributos por ítem
      '1000', // 8. Código tributo IGV
      igvItem.toFixed(2), // 9. Monto IGV del ítem
      valorVentaItem.toFixed(2), // 10. Base imponible IGV del ítem
      'IGV', // 11. Nombre tributo
      'VAT', // 12. Código tipo tributo
      '10', // 13. Afectación al IGV (10 = Gravado - Operación Onerosa)
      '18.00', // 14. Porcentaje IGV
      '-', // 15. Código tributo ISC
      '0.00', // 16. Monto ISC
      '0.00', // 17. Base ISC
      '', // 18. Nombre ISC
      '', // 19. Código tipo ISC
      '', // 20. Tipo sistema ISC
      '0.00', // 21. Porcentaje ISC
      '-', // 22. Código otros tributos
      '0.00', // 23. Monto otros tributos
      '0.00', // 24. Base otros tributos
      '', // 25. Nombre otros tributos
      '', // 26. Código tipo otros tributos
      '0.00', // 27. Porcentaje otros tributos
      '-', // 28. Código tributo ICBPER
      '0.00', // 29. Monto ICBPER
      '0', // 30. Cantidad bolsas ICBPER
      '', // 31. Nombre ICBPER
      '', // 32. Código tipo ICBPER
      '0.00', // 33. Monto ICBPER unitario
      precioUnitarioConIgv.toFixed(2), // 34. Precio de venta unitario (con IGV)
      valorVentaItem.toFixed(2), // 35. Valor de venta por ítem (sin IGV)
      '0.00', // 36. Valor referencial unitario
    ];
    return `${fields.join('|')}|`;
  });
  const detContent = `${detLines.join('\n')}\n`;

  // 3. .TRI (Tributos Generales)
  // 1000|IGV|VAT|base_imponible|monto_igv|
  const triContent = `1000|IGV|VAT|${subtotal.toFixed(2)}|${igv.toFixed(2)}|\n`;

  // 4. .LEY (Leyendas)
  // 1000|monto_en_letras|
  const amountWords = sanitizePipeField(
    amountToSpanishWords(importeTotal, factura.moneda),
    200
  );
  const leyContent = `1000|${amountWords}|\n`;

  const files: SfsGeneratedFile[] = [
    { ext: 'CAB', fileName: `${baseName}.CAB`, content: cabContent },
    { ext: 'DET', fileName: `${baseName}.DET`, content: detContent },
    { ext: 'TRI', fileName: `${baseName}.TRI`, content: triContent },
    { ext: 'LEY', fileName: `${baseName}.LEY`, content: leyContent },
  ];

  return {
    facturaId: factura.id,
    serieNumero: factura.serie_numero,
    baseName,
    files,
  };
}

/**
 * Generates SFS flat-file bundles for a batch of invoices and flattens all entries.
 */
export function generateSfsBatch(
  facturas: readonly FacturaCalculada[],
  empresa: EmpresaConfig
): {
  bundles: SfsInvoiceBundle[];
  allFiles: SfsGeneratedFile[];
} {
  const bundles = facturas.map((f) => generateSfsFilesForInvoice(f, empresa));
  const allFiles = bundles.flatMap((b) => b.files);
  return { bundles, allFiles };
}

/**
 * Packages SFS flat files into a standard PKWARE `.zip` binary archive for fallback download.
 */
export function buildSfsZipBytes(
  files: readonly SfsGeneratedFile[],
  timestamp?: Date
): Uint8Array {
  const entries: ZipEntryInput[] = files.map((f) => ({
    name: f.fileName,
    content: f.content,
  }));
  return buildZipArchive(entries, timestamp);
}
