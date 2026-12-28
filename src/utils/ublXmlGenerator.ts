import type {
  EmpresaConfig,
  FacturaCalculada,
  FacturaItem,
  Moneda,
} from '../types/models';
import { UNIDADES_MEDIDA } from '../types/models';
import { round2 } from './finance';

function escapeXml(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveSunatUnitCode(unidadMedida: string): string {
  const clean = (unidadMedida || '').trim().toUpperCase();
  const matched = UNIDADES_MEDIDA.find(
    (u) => u.code.toUpperCase() === clean || u.sunatCode.toUpperCase() === clean
  );
  if (matched) return matched.sunatCode;
  if (clean.includes('SERV') || clean === 'ZZ') return 'ZZ';
  if (clean.includes('KG')) return 'KGM';
  if (clean.includes('GLN') || clean.includes('GAL')) return 'GLL';
  if (clean.includes('CAJ') || clean === 'BX') return 'BX';
  if (clean.includes('MTR') || clean === 'M') return 'MTR';
  if (clean.includes('LTR') || clean === 'L') return 'LTR';
  return 'NIU';
}

const UNIDADES = [
  '',
  'UNO',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISEIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
  'VEINTE',
];

const DECENAS = [
  '',
  'DIEZ',
  'VEINTE',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];

const CENTENAS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

function convertHundreds(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100);
  const rem = n % 100;
  let out = CENTENAS[c];
  if (rem === 0) return out;
  if (out) out += ' ';
  if (rem <= 20) {
    return out + UNIDADES[rem];
  }
  if (rem < 30) {
    return out + 'VEINTI' + UNIDADES[rem - 20];
  }
  const d = Math.floor(rem / 10);
  const u = rem % 10;
  return out + DECENAS[d] + (u > 0 ? ` Y ${UNIDADES[u]}` : '');
}

function integerToSpanishWords(n: number): string {
  if (n === 0) return 'CERO';
  const parts: string[] = [];

  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const rest = n % 1_000;

  if (millions > 0) {
    if (millions === 1) {
      parts.push('UN MILLON');
    } else {
      parts.push(`${convertHundreds(millions)} MILLONES`);
    }
  }
  if (thousands > 0) {
    if (thousands === 1) {
      parts.push('MIL');
    } else {
      parts.push(`${convertHundreds(thousands)} MIL`);
    }
  }
  if (rest > 0) {
    parts.push(convertHundreds(rest));
  }

  return parts.join(' ').trim();
}

/**
 * Formats an amount in Peruvian invoice wording, e.g.:
 * "TRESCIENTOS SETENTA Y UNO CON 66/100 DOLARES AMERICANOS"
 */
export function amountToSpanishWords(amount: number, moneda: Moneda): string {
  const safe = Math.max(0, round2(amount));
  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);
  const centsStr = String(cents).padStart(2, '0');
  const currencyName = moneda === 'PEN' ? 'SOLES' : 'DOLARES AMERICANOS';
  return `${integerToSpanishWords(whole)} CON ${centsStr}/100 ${currencyName}`;
}

/**
 * Generates an unsigned SUNAT Peru UBL 2.1 Invoice XML draft ready for review or signing.
 */
export function buildUbl21InvoiceXml(
  factura: FacturaCalculada,
  empresa: EmpresaConfig,
  itemsOverride?: readonly FacturaItem[]
): string {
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
              `Comprobante ${factura.serie_numero} - ${factura.razon_social}`,
            precio_unitario: factura.subtotal,
            importe: factura.subtotal,
          },
        ];

  const currency = factura.moneda;
  const supplierRuc = empresa.ruc.trim() || '00000000000';
  const supplierName = empresa.razon_social.trim() || 'MI EMPRESA S.A.C.';
  const supplierAddress = empresa.direccion.trim() || 'LIMA - PERU';
  const amountWords = amountToSpanishWords(factura.importe_total, currency);
  const isCredit = factura.dias_credito > 0;

  const paymentTermsXml = isCredit
    ? `  <cac:PaymentTerms>
    <cbc:ID>FormaPago</cbc:ID>
    <cbc:PaymentMeansID>Credito</cbc:PaymentMeansID>
    <cbc:Amount currencyID="${currency}">${factura.importe_total.toFixed(2)}</cbc:Amount>
  </cac:PaymentTerms>
  <cac:PaymentTerms>
    <cbc:ID>FormaPago</cbc:ID>
    <cbc:PaymentMeansID>Cuota001</cbc:PaymentMeansID>
    <cbc:Amount currencyID="${currency}">${factura.importe_total.toFixed(2)}</cbc:Amount>
    <cbc:PaymentDueDate>${escapeXml(factura.fecha_vencimiento)}</cbc:PaymentDueDate>
  </cac:PaymentTerms>`
    : `  <cac:PaymentTerms>
    <cbc:ID>FormaPago</cbc:ID>
    <cbc:PaymentMeansID>Contado</cbc:PaymentMeansID>
  </cac:PaymentTerms>`;

  const linesXml = items
    .map((item, idx) => {
      const lineId = idx + 1;
      const sunatUnit = resolveSunatUnitCode(item.unidad_medida);
      const lineExtension = round2(item.importe);
      const lineIgv = round2(lineExtension * 0.18);
      const unitPriceWithIgv = round2(item.precio_unitario * 1.18);

      return `  <cac:InvoiceLine>
    <cbc:ID>${lineId}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="${escapeXml(sunatUnit)}" unitCodeListID="UN/ECE rec 20">${item.cantidad.toFixed(2)}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${currency}">${lineExtension.toFixed(2)}</cbc:LineExtensionAmount>
    <cac:PricingReference>
      <cac:AlternativeConditionPrice>
        <cbc:PriceAmount currencyID="${currency}">${unitPriceWithIgv.toFixed(4)}</cbc:PriceAmount>
        <cbc:PriceTypeCode listName="Tipo de Precio" listAgencyName="PE:SUNAT">01</cbc:PriceTypeCode>
      </cac:AlternativeConditionPrice>
    </cac:PricingReference>
    <cac:TaxTotal>
      <cbc:TaxAmount currencyID="${currency}">${lineIgv.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxSubtotal>
        <cbc:TaxableAmount currencyID="${currency}">${lineExtension.toFixed(2)}</cbc:TaxableAmount>
        <cbc:TaxAmount currencyID="${currency}">${lineIgv.toFixed(2)}</cbc:TaxAmount>
        <cac:TaxCategory>
          <cbc:Percent>18.00</cbc:Percent>
          <cbc:TaxExemptionReasonCode listAgencyName="PE:SUNAT" listName="Afectacion del IGV">10</cbc:TaxExemptionReasonCode>
          <cac:TaxScheme>
            <cbc:ID>1000</cbc:ID>
            <cbc:Name>IGV</cbc:Name>
            <cbc:TaxTypeCode>VAT</cbc:TaxTypeCode>
          </cac:TaxScheme>
        </cac:TaxCategory>
      </cac:TaxSubtotal>
    </cac:TaxTotal>
    <cac:Item>
      <cbc:Description><![CDATA[${item.descripcion.replace(/]]>/g, ']]&gt;')}]]></cbc:Description>
      <cac:SellersItemIdentification>
        <cbc:ID>${escapeXml(item.codigo_producto || `ITEM-${String(lineId).padStart(3, '0')}`)}</cbc:ID>
      </cac:SellersItemIdentification>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${currency}">${item.precio_unitario.toFixed(4)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`;
    })
    .join('\n');

  const exchangeRateComment =
    currency === 'USD'
      ? `<!-- Tipo de Cambio Referencial registrado: ${factura.tipo_cambio.toFixed(3)} | Total S/: ${factura.total_pen.toFixed(2)} | IGV S/: ${factura.igv_pen.toFixed(2)} -->\n`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Borrador XML UBL 2.1 (sin firma digital) generado para control interno y preparacion SUNAT -->
${exchangeRateComment}<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
         xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">
  <ext:UBLExtensions>
    <ext:UBLExtension>
      <ext:ExtensionContent/>
    </ext:UBLExtension>
  </ext:UBLExtensions>
  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>
  <cbc:CustomizationID>2.0</cbc:CustomizationID>
  <cbc:ID>${escapeXml(factura.serie_numero)}</cbc:ID>
  <cbc:IssueDate>${escapeXml(factura.fecha_emision)}</cbc:IssueDate>
  <cbc:DueDate>${escapeXml(factura.fecha_vencimiento)}</cbc:DueDate>
  <cbc:InvoiceTypeCode listID="0101" listAgencyName="PE:SUNAT" listName="Tipo de Documento">01</cbc:InvoiceTypeCode>
  <cbc:Note languageLocaleID="1000">${escapeXml(amountWords)}</cbc:Note>
  <cbc:DocumentCurrencyCode listID="ISO 4217 Alpha">${currency}</cbc:DocumentCurrencyCode>
  <cbc:LineCountNumeric>${items.length}</cbc:LineCountNumeric>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="6" schemeName="Documento de Identidad" schemeAgencyName="PE:SUNAT">${escapeXml(supplierRuc)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName><![CDATA[${supplierName.replace(/]]>/g, ']]&gt;')}]]></cbc:RegistrationName>
        <cac:RegistrationAddress>
          <cac:AddressLine>
            <cbc:Line><![CDATA[${supplierAddress.replace(/]]>/g, ']]&gt;')}]]></cbc:Line>
          </cac:AddressLine>
          <cac:Country>
            <cbc:IdentificationCode>PE</cbc:IdentificationCode>
          </cac:Country>
        </cac:RegistrationAddress>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyIdentification>
        <cbc:ID schemeID="6" schemeName="Documento de Identidad" schemeAgencyName="PE:SUNAT">${escapeXml(factura.ruc_cliente)}</cbc:ID>
      </cac:PartyIdentification>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName><![CDATA[${factura.razon_social.replace(/]]>/g, ']]&gt;')}]]></cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
${paymentTermsXml}
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${currency}">${factura.igv.toFixed(2)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${currency}">${factura.subtotal.toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${currency}">${factura.igv.toFixed(2)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cac:TaxScheme>
          <cbc:ID>1000</cbc:ID>
          <cbc:Name>IGV</cbc:Name>
          <cbc:TaxTypeCode>VAT</cbc:TaxTypeCode>
        </cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${currency}">${factura.subtotal.toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxInclusiveAmount currencyID="${currency}">${factura.importe_total.toFixed(2)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${currency}">${factura.importe_total.toFixed(2)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${linesXml}
</Invoice>
`;
}
