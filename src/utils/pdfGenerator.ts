import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Cliente,
  EmpresaConfig,
  FacturaCalculada,
  FacturaItem,
} from '../types/models';
import {
  formatCurrency,
  formatDatePE,
  formatExchangeRate,
  getTodayISO,
  round2,
} from './finance';
import { amountToSpanishWords } from './ublXmlGenerator';

const SUNAT_DISCLAIMER =
  'Documento de control interno - Comprobante válido únicamente con validación SUNAT';

function renderCompanyHeader(
  doc: jsPDF,
  empresa: EmpresaConfig,
  rightBoxLines: string[]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;

  const companyName = empresa.razon_social.trim() || 'Mi Empresa (configurar en Configuración)';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(companyName, marginX, 18, { maxWidth: 112 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  let leftY = 24;
  if (empresa.ruc.trim()) {
    doc.text(`RUC: ${empresa.ruc.trim()}`, marginX, leftY);
    leftY += 4.5;
  }
  if (empresa.direccion.trim()) {
    const dirLines = doc.splitTextToSize(empresa.direccion.trim(), 110);
    doc.text(dirLines, marginX, leftY);
    leftY += dirLines.length * 4.2;
  }
  const contactParts = [empresa.telefono.trim(), empresa.correo.trim()].filter(Boolean);
  if (contactParts.length > 0) {
    doc.text(contactParts.join('  ·  '), marginX, leftY);
    leftY += 4.5;
  }

  const boxW = 70;
  const boxX = pageWidth - marginX - boxW;
  const boxY = 12;
  const boxH = Math.max(24, rightBoxLines.length * 5.5 + 8);

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

  let rightY = boxY + 6.5;
  rightBoxLines.forEach((line, idx) => {
    if (idx === 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
    } else if (idx === 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
    }
    doc.text(line, boxX + boxW / 2, rightY, { align: 'center' });
    rightY += idx === 1 ? 6 : 5;
  });

  const dividerY = Math.max(leftY + 3, boxY + boxH + 5);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, dividerY, pageWidth - marginX, dividerY);

  return dividerY + 7;
}

function renderFooter(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 16, pageWidth - marginX, pageHeight - 16);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(SUNAT_DISCLAIMER, marginX, pageHeight - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - marginX, pageHeight - 10.5, {
      align: 'right',
    });
  }
}

/**
 * Generates and downloads a clean internal control PDF for a single sales invoice,
 * including line items table, Spanish amount in words, USD TC equivalent, and payment history.
 */
export function downloadInvoicePdf(
  factura: FacturaCalculada,
  empresa: EmpresaConfig,
  itemsOverride?: readonly FacturaItem[]
): string {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;

  const estadoTexto =
    factura.estado === 'Vencido'
      ? `VENCIDO (${factura.dias_atraso} d atraso)`
      : factura.estado.toUpperCase();

  let cursorY = renderCompanyHeader(doc, empresa, [
    'CONTROL DE FACTURA',
    factura.serie_numero,
    `Estado: ${estadoTexto}`,
  ]);

  // Client & Invoice Metadata Two-Column Block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('DATOS DEL CLIENTE', marginX, cursorY);
  doc.text('CONDICIONES Y FECHAS', 118, cursorY);

  cursorY += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  const razonLines = doc.splitTextToSize(factura.razon_social, 98);
  doc.text(razonLines, marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`RUC: ${factura.ruc_cliente}`, marginX, cursorY + razonLines.length * 4.8 + 1);

  const metaRows: Array<[string, string]> = [
    ['Fecha de Emisión:', formatDatePE(factura.fecha_emision)],
    [
      'Condición de Pago:',
      factura.dias_credito === 0 ? 'Contado (0 días)' : `Crédito ${factura.dias_credito} días`,
    ],
    ['Fecha de Vencimiento:', formatDatePE(factura.fecha_vencimiento)],
    [
      'Moneda:',
      factura.moneda === 'PEN'
        ? 'Soles (PEN)'
        : `Dólares (USD) · TC ${formatExchangeRate(factura.tipo_cambio)}`,
    ],
  ];

  let metaY = cursorY;
  for (const [label, val] of metaRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, 118, metaY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, pageWidth - marginX, metaY, { align: 'right' });
    metaY += 5;
  }

  cursorY = Math.max(cursorY + razonLines.length * 4.8 + 9, metaY + 4);

  // Line Items Table (matching Peruvian commercial structure)
  const items =
    itemsOverride && itemsOverride.length > 0
      ? itemsOverride
      : factura.items;

  const itemBody =
    items.length > 0
      ? items.map((it, idx) => [
          String(idx + 1).padStart(3, '0'),
          it.descripcion,
          it.unidad_medida,
          it.cantidad.toFixed(2),
          it.precio_unitario.toFixed(4),
          formatCurrency(it.importe, factura.moneda),
        ])
      : [
          [
            '001',
            factura.observaciones.trim() ||
              `Comprobante ${factura.serie_numero} emitido a ${factura.razon_social}`,
            'ZZ/SERV',
            '1.00',
            factura.subtotal.toFixed(2),
            formatCurrency(factura.subtotal, factura.moneda),
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['#', 'Detalle / Descripción', 'U.M.', 'Cant.', 'P. Unitario', 'Importe']],
    body: itemBody,
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: [30, 41, 59],
      cellPadding: 3,
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 17, halign: 'right' },
      4: { cellWidth: 26, halign: 'right' },
      5: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
  cursorY = (lastAutoTable?.finalY ?? cursorY + 25) + 6;

  // Amount in words & Observations (Left) + Totals Box (Right)
  const summaryW = 84;
  const summaryX = pageWidth - marginX - summaryW;
  const leftW = summaryX - marginX - 6;

  const wordsText = `SON: ${amountToSpanishWords(factura.importe_total, factura.moneda)}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  const wordsLines = doc.splitTextToSize(wordsText, leftW);
  doc.text(wordsLines, marginX, cursorY + 4);

  let leftBlockY = cursorY + 4 + wordsLines.length * 4 + 3;
  if (factura.observaciones.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('OBSERVACIONES:', marginX, leftBlockY);
    leftBlockY += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const obsLines = doc.splitTextToSize(factura.observaciones.trim(), leftW);
    doc.text(obsLines, marginX, leftBlockY);
    leftBlockY += obsLines.length * 4;
  }

  if (factura.moneda === 'USD') {
    leftBlockY += 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Equivalente referencial en Soles (TC ${formatExchangeRate(factura.tipo_cambio)}):`,
      marginX,
      leftBlockY
    );
    leftBlockY += 4.2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Total: ${formatCurrency(factura.total_pen, 'PEN')}  ·  IGV: ${formatCurrency(
        factura.igv_pen,
        'PEN'
      )}`,
      marginX,
      leftBlockY
    );
    leftBlockY += 4;
  }

  const summaryRows: Array<{
    label: string;
    value: string;
    bold?: boolean;
    accent?: [number, number, number];
  }> = [
    { label: 'Op. Gravada (Subtotal)', value: formatCurrency(factura.subtotal, factura.moneda) },
    { label: 'IGV (18%)', value: formatCurrency(factura.igv, factura.moneda) },
    {
      label: 'Total General',
      value: formatCurrency(factura.importe_total, factura.moneda),
      bold: true,
    },
    {
      label: 'Monto Pagado',
      value: formatCurrency(factura.monto_pagado, factura.moneda),
      accent: [21, 128, 61],
    },
    {
      label: 'Saldo Pendiente',
      value: formatCurrency(factura.saldo_pendiente, factura.moneda),
      bold: true,
      accent: factura.saldo_pendiente > 0 ? [185, 28, 28] : [21, 128, 61],
    },
  ];

  const boxHeight = summaryRows.length * 6.8 + 6;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(summaryX, cursorY, summaryW, boxHeight, 2, 2, 'FD');

  let sumY = cursorY + 6.5;
  summaryRows.forEach((row) => {
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 9 : 8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(row.label, summaryX + 4, sumY);

    if (row.accent) {
      doc.setTextColor(row.accent[0], row.accent[1], row.accent[2]);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(row.value, summaryX + summaryW - 4, sumY, { align: 'right' });
    sumY += 6.8;
  });

  cursorY = Math.max(leftBlockY, cursorY + boxHeight) + 8;

  // Optional Payment History Table
  if (factura.pagos.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Historial de Pagos / Abonos Registrados', marginX, cursorY);

    autoTable(doc, {
      startY: cursorY + 3,
      margin: { left: marginX, right: marginX },
      head: [['Fecha Pago', 'Medio de Pago', 'N° Operación', 'Observaciones', 'Monto']],
      body: factura.pagos.map((p) => [
        formatDatePE(p.fecha_pago),
        p.medio_pago,
        p.nro_operacion || '—',
        p.observaciones || '—',
        formatCurrency(p.monto, p.moneda),
      ]),
      theme: 'striped',
      headStyles: {
        fillColor: [51, 65, 85],
        textColor: [255, 255, 255],
        fontSize: 8,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  renderFooter(doc);

  const safeSerie = factura.serie_numero.replace(/[^A-Za-z0-9_-]/g, '_');
  const fileName = `Factura_${safeSerie}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * Generates and downloads a Client Account Statement PDF listing all pending & overdue invoices.
 */
export function downloadClientStatementPdf(
  cliente: Cliente,
  facturasCliente: readonly FacturaCalculada[],
  empresa: EmpresaConfig,
  todayISO: string = getTodayISO()
): string {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;

  const pendientes = facturasCliente
    .filter((f) => f.saldo_pendiente > 0)
    .sort((a, b) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento));

  let cursorY = renderCompanyHeader(doc, empresa, [
    'ESTADO DE CUENTA',
    `RUC ${cliente.ruc}`,
    `Corte: ${formatDatePE(todayISO)}`,
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('CLIENTE', marginX, cursorY);

  cursorY += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(cliente.razon_social, marginX, cursorY);

  cursorY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const cliMeta = [
    `RUC: ${cliente.ruc}`,
    cliente.contacto ? `Contacto: ${cliente.contacto}` : '',
    cliente.correo ? `Correo: ${cliente.correo}` : '',
    cliente.telefono ? `Tel: ${cliente.telefono}` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(cliMeta, marginX, cursorY, { maxWidth: pageWidth - marginX * 2 });
  cursorY += 9;

  if (pendientes.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(21, 128, 61);
    doc.text(
      'El cliente no presenta facturas pendientes ni vencidas a la fecha de corte.',
      marginX,
      cursorY + 4
    );
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'Serie / N°',
          'Emisión',
          'Vencimiento',
          'Estado / Plazo',
          'Total',
          'Pagado',
          'Saldo Pendiente',
        ],
      ],
      body: pendientes.map((f) => [
        f.serie_numero,
        formatDatePE(f.fecha_emision),
        formatDatePE(f.fecha_vencimiento),
        f.estado === 'Vencido'
          ? `Vencido (${f.dias_atraso}d atraso)`
          : f.dias_diferencia === 0
          ? 'Vence hoy'
          : `${f.estado} (${f.dias_diferencia}d)`,
        formatCurrency(f.importe_total, f.moneda),
        formatCurrency(f.monto_pagado, f.moneda),
        formatCurrency(f.saldo_pendiente, f.moneda),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontSize: 8,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
    cursorY = (lastAutoTable?.finalY ?? cursorY + 30) + 8;

    const calcSummary = (moneda: 'PEN' | 'USD') => {
      const subset = pendientes.filter((f) => f.moneda === moneda);
      const vencido = round2(
        subset
          .filter((f) => f.estado === 'Vencido')
          .reduce((acc, f) => acc + f.saldo_pendiente, 0)
      );
      const enPlazo = round2(
        subset
          .filter((f) => f.estado !== 'Vencido')
          .reduce((acc, f) => acc + f.saldo_pendiente, 0)
      );
      return {
        count: subset.length,
        vencido,
        enPlazo,
        total: round2(vencido + enPlazo),
      };
    };

    const pen = calcSummary('PEN');
    const usd = calcSummary('USD');

    const summaryBody: string[][] = [];
    if (pen.count > 0) {
      summaryBody.push([
        'Soles (PEN)',
        String(pen.count),
        formatCurrency(pen.enPlazo, 'PEN'),
        formatCurrency(pen.vencido, 'PEN'),
        formatCurrency(pen.total, 'PEN'),
      ]);
    }
    if (usd.count > 0) {
      summaryBody.push([
        'Dólares (USD)',
        String(usd.count),
        formatCurrency(usd.enPlazo, 'USD'),
        formatCurrency(usd.vencido, 'USD'),
        formatCurrency(usd.total, 'USD'),
      ]);
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Moneda', 'Documentos', 'Por Cobrar (En Plazo)', 'Saldo Vencido', 'Deuda Total']],
      body: summaryBody,
      theme: 'plain',
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 9,
        textColor: [15, 23, 42],
      },
      columnStyles: {
        1: { halign: 'center' },
        2: { halign: 'right' },
        3: { halign: 'right', textColor: [185, 28, 28], fontStyle: 'bold' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  renderFooter(doc);

  const fileName = `Estado_Cuenta_${cliente.ruc}_${todayISO}.pdf`;
  doc.save(fileName);
  return fileName;
}
