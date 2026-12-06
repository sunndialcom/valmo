// src/core/repositories/frontend-label-printer.ts
import bwipjs from 'bwip-js/browser';
import { CONFIG } from '~/core/config';
import { LabelMetadataSchema } from '~/core/models/labels/schemas';
import type {
  FrontendLabelPrinter,
  NativeLabelFailure,
  NativeLabelPage,
} from '~/core/ports/frontend-label-printer';
import type { RvpPickup } from '~/core/services/closure/enumerate-rvp-pickups';

const normalize = (value: string): string => value.trim().toUpperCase();
const formatBookingDate = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number): string => String(part).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${pad(date.getDate())} ${months[date.getMonth()]} '${String(date.getFullYear()).slice(-2)}`;
};
const escapeHtml = (value: string): string => [...value]
  .map((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    if (character === '&' || character === '<' || character === '>'
      || codePoint === 34 || codePoint === 39) {
      return `&#${codePoint};`;
    }
    return character;
  })
  .join('');
const text = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

type BarcodeOptions = {
  readonly scale: number;
  readonly height?: number;
  readonly includetext: boolean;
};

export interface BarcodeRenderer {
  toCanvas(canvas: HTMLCanvasElement, options: BarcodeRenderOptions): HTMLCanvasElement;
  toSVG(options: BarcodeRenderOptions): string;
  raw(options: BarcodeRenderOptions): BarcodeRawResult[];
}

export type BarcodeRawResult =
  | { readonly sbs: readonly number[] }
  | { readonly pixx: number };

export interface BarcodeRenderOptions extends BarcodeOptions {
  readonly bcid: 'code128' | 'datamatrix';
  readonly text: string;
  readonly textxalign: 'center';
  readonly rotate?: 'N' | 'R' | 'L' | 'I';
}

const barcodeData = (
  value: string,
  bcid: 'code128' | 'datamatrix',
  options: BarcodeOptions,
  renderer: BarcodeRenderer = bwipjs,
  rotate: 'N' | 'R' | 'L' | 'I' = 'N',
): string => {
  const renderOptions: BarcodeRenderOptions = {
    bcid,
    text: value,
    ...options,
    textxalign: 'center',
    rotate,
  };
  const svg = renderer.toSVG(renderOptions);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const awbBarcode = (
  value: string,
  variant: RvpLabelVariant,
  renderer: BarcodeRenderer,
): string => barcodeData(value, 'code128', {
  scale: 3,
  height: variant === 'legacy' ? 16 : 6,
  includetext: true,
}, renderer);

const parentOrderBarcode = (
  value: string,
  renderer: BarcodeRenderer,
): string => barcodeData(
  value,
  'code128',
  { scale: 1, height: 12, includetext: true },
  renderer,
);

const dataMatrixBarcode = (
  value: string,
  variant: RvpLabelVariant,
  renderer: BarcodeRenderer,
): string => barcodeData(
  value,
  'datamatrix',
  variant === 'legacy'
    ? { scale: 3.5, height: 12, includetext: true }
    : { scale: 3, height: 8, includetext: true },
  renderer,
);

const V2_MM_TO_PX = 96 / 25.4;
const V2_CODE128_X_DIM_MM = 0.375;
const V2_CODE128_QUIET_MM = 3.75;
const V2_DATAMATRIX_QUIET_MM = 2.5;
const V2_DATAMATRIX_MODULE_MM = 0.55;

const v2Code128Metrics = (
  value: string,
  barHeightMm: number,
  renderer: BarcodeRenderer,
  padTopMm = V2_CODE128_QUIET_MM,
  padBottomMm = V2_CODE128_QUIET_MM,
): { readonly widthMm: number; readonly heightMm: number } => {
  let modules = 0;
  try {
    const raw = renderer.raw(
      { bcid: 'code128', text: value, scale: 1, height: 1, includetext: false, textxalign: 'center' },
    );
    const symbol = raw.find((item): item is { readonly sbs: readonly number[] } => 'sbs' in item);
    modules = symbol?.sbs.reduce((sum, width) => sum + width, 0) ?? 0;
  } catch {
    modules = 0;
  }
  return {
    widthMm: modules > 0
      ? modules * V2_CODE128_X_DIM_MM + 2 * V2_CODE128_QUIET_MM
      : 0,
    heightMm: barHeightMm + padTopMm + padBottomMm,
  };
};

const v2DataMatrixMetrics = (
  value: string,
  renderer: BarcodeRenderer,
  padRightMm = V2_DATAMATRIX_QUIET_MM,
): { readonly widthMm: number; readonly heightMm: number } => {
  let moduleCount = 0;
  try {
    const raw = renderer.raw(
      { bcid: 'datamatrix', text: value, scale: 1, includetext: false, textxalign: 'center' },
    );
    const symbol = raw.find((item): item is { readonly pixx: number } => 'pixx' in item);
    moduleCount = symbol?.pixx ?? 0;
  } catch {
    moduleCount = 0;
  }
  const symbolMm = moduleCount * V2_DATAMATRIX_MODULE_MM;
  const measuredSymbolMm = symbolMm > 0 ? symbolMm : 14;
  return {
    widthMm: measuredSymbolMm + V2_DATAMATRIX_QUIET_MM + padRightMm,
    heightMm: measuredSymbolMm + 2 * V2_DATAMATRIX_QUIET_MM,
  };
};

const v2SymbolData = (
  value: string,
  bcid: 'code128' | 'datamatrix',
  rotate: 'N' | 'R',
  barHeightMm: number,
  renderer: BarcodeRenderer,
): string => {
  const svg = renderer.toSVG({
    bcid,
    text: value,
    scale: 4,
    ...(bcid === 'code128' ? { height: barHeightMm * V2_MM_TO_PX } : {}),
    includetext: false,
    textxalign: 'center',
    rotate,
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg preserveAspectRatio="none" '))}`;
};

export const RVP_LABEL_STYLES = `
  .rvp-label-line-height-1 { line-height: 1.2; }
  .rvp-label-legacy, .rvp-label-ecom { font-size: 9.33px; }
  .rvp-label-legacy h1, .rvp-label-ecom h1 { font-size: 2em; font-weight: 500; }
  .rvp-label-legacy h2, .rvp-label-ecom h2 { font-size: 1.5em; font-weight: 500; }
  .rvp-label-legacy h3, .rvp-label-ecom h3 { font-size: 1.17em; font-weight: 500; }
  .rvp-label-legacy { display: flex; flex-wrap: wrap; flex-direction: column;
    justify-content: space-between; background: #fff; }
  .rvp-label-legacy__block { margin: 2.67px 5.33px; }
  .rvp-label-legacy__heading { padding: 0 10.67px; }
  .rvp-label-legacy__heading h1 { margin: 0; }
  .rvp-label-legacy__barcode { text-align: center; margin-bottom: 5.33px; max-width: 100%; }
  .rvp-label-legacy__barcode canvas, .rvp-label-legacy__barcode img,
  .rvp-label-ecom canvas, .rvp-label-ecom img { max-width: 100%; height: auto; }
  .rvp-label-legacy__row { display: flex; flex-direction: row; align-items: center; max-width: 100%; }
  .rvp-label-legacy__fields { flex-basis: 60%; max-width: 70%; overflow-wrap: break-word; }
  .rvp-label-legacy__fields h2, .rvp-label-legacy__fields h3 { margin: 0; }
  .rvp-label-legacy__dm { flex-basis: 40%; max-width: 30%; }
  .rvp-label-legacy__dm canvas, .rvp-label-legacy__dm img { display: block; width: 100px; padding-right: 13.33px;
    margin-left: 6.67px; margin-right: auto; box-sizing: border-box; }
  .rvp-label-legacy__shipto { overflow-wrap: break-word; max-width: 100%; }
  .rvp-label-legacy__shipto h2, .rvp-label-legacy__shipto h3 { margin: 0; }
  .rvp-label-ecom { display: flex; flex-direction: column; gap: 5.33px;
    justify-content: space-between; font-size: 8px; background: #fff; }
  .rvp-label-ecom__row { display: flex; flex-direction: row; }
  .rvp-label-ecom__col { flex: 1; display: flex; flex-direction: column; gap: 5.33px; }
  .rvp-label-ecom__pair { display: flex; flex-direction: row; gap: 5.33px; }
  .rvp-label-ecom__rule { height: 300px; width: 3.33px; background-color: #000; border-radius: 20px; }
  .rvp-label-ecom__rotated-wrap { position: relative; }
  .rvp-label-ecom__rotated { display: flex; flex-direction: column; align-items: center;
    gap: 10.67px; position: absolute; transform: rotate(-90deg); left: -100px;
    right: 0; top: 32.5%; }
  .rvp-label-v2 {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    background: #fff;
    color: rgb(0 0 0 / 65%);
    font-family: Roboto, Arial, sans-serif;
    font-size: 14px;
    line-height: 1.5;
  }
  .rvp-label-v2 * { box-sizing: border-box; }
  .rvp-label-v2__heading { flex: none; }
  .rvp-label-v2__topline { display: flex; flex-direction: row; align-items: center; }
  .rvp-label-v2__barcode-slot { flex: none; display: flex; align-items: center; justify-content: center; background: #fff; }
  .rvp-label-v2__barcode-slot img { display: block; width: 100%; height: 100%; }
  .rvp-label-v2__body { display: flex; flex-direction: row; align-items: flex-start; justify-content: space-between; }
  .rvp-label-v2__main { display: flex; min-width: 0; flex: none; flex-direction: column; }
  .rvp-label-v2__details { display: flex; min-width: 0; flex-direction: column; align-items: stretch; gap: 0; }
  .rvp-label-v2__fields { min-width: 0; flex: none; overflow-wrap: anywhere; }
  .rvp-label-v2__shiprow { display: flex; flex-direction: row; align-items: flex-start; gap: 0; }
  .rvp-label-v2__textcol { display: flex; min-width: 0; flex: none; flex-direction: column; overflow-wrap: anywhere; }
  .rvp-label-v2__field { line-height: 1.2; }
  .rvp-label-v2__field h2, .rvp-label-v2__field h3 { margin: 0; font-weight: 500; }
  .rvp-label-v2__field h2 { font-size: 12px; }
  .rvp-label-v2__field h3 { font-size: 10px; }
  .rvp-label-v2__field b { font-weight: 700; }
  .rvp-label-v2__shipto { margin-top: 2mm; line-height: 1.2; }
  .rvp-label-v2__dm-stack { display: flex; flex: none; flex-direction: column; }
  .rvp-label-v2__rail { display: flex; flex: none; flex-direction: column; }
  .rvp-label-v2__symbol-error { border: .5mm solid #000; padding: 1mm 2mm; text-align: center; font-weight: 700; text-transform: uppercase; }
`;

export type RvpLabelVariant = 'legacy' | 'ecom' | 'v2';

export const selectRvpLabelVariant = (
  customerId: number | null | undefined,
): RvpLabelVariant => customerId === 22404 ? 'ecom' : 'v2';

export const isNumericWaybill = (waybillNo: string): boolean =>
  waybillNo.length > 0 && !Number.isNaN(Number(waybillNo));

export const getRvpPrintStyles = (waybillNo: string): string => {
  const stockSize = isNumericWaybill(waybillNo) ? '7.5in 6in' : '3in 4in';
  return `@media print { @page { size: ${stockSize}; margin: 10px; padding: 0; } }\n${RVP_LABEL_STYLES}`;
};

export const renderRvpLabelHtml = (
  input: unknown,
  variant: RvpLabelVariant = 'legacy',
  documentObject: Document = document,
  barcodeRenderer: BarcodeRenderer = bwipjs,
): string => {
  const data = LabelMetadataSchema.parse(input);
  if (variant === 'legacy') {
    return renderLegacyRvpLabel(data, documentObject, barcodeRenderer);
  }
  if (variant === 'ecom') {
    return renderEcomRvpLabel(data, documentObject, barcodeRenderer);
  }
  return renderV2RvpLabel(data, documentObject, barcodeRenderer);
};

const renderV2RvpLabel = (
  data: ReturnType<typeof LabelMetadataSchema.parse>,
  documentObject: Document,
  renderer: BarcodeRenderer,
): string => {
  const narrow = !isNumericWaybill(data.waybillNo);
  const stock = narrow
    ? {
      widthMm: 76.2,
      heightMm: 101.6,
      padMm: 2,
      barHeightMm: 20,
      verticalBarHeightMm: 12,
      dmModuleMm: 0.55,
      splitBarHeightMm: 12,
      splitPadTopMm: 3.75,
      fieldsGapMm: 3.75,
      headingPx: 16,
      h2Px: 12,
      h3Px: 10,
    }
    : {
      widthMm: 190.5,
      heightMm: 152.4,
      padMm: 5.29,
      barHeightMm: 20,
      verticalBarHeightMm: 20,
      dmModuleMm: 0.55,
      headingPx: 32,
      h2Px: 24,
      h3Px: 18.72,
    };
  const horizontalMetrics = v2Code128Metrics(
    data.waybillNo,
    stock.barHeightMm,
    renderer,
    narrow && stock.splitPadTopMm ? stock.splitPadTopMm : V2_CODE128_QUIET_MM,
    narrow ? 0 : V2_CODE128_QUIET_MM,
  );
  const verticalMetrics = narrow
    ? v2Code128Metrics(data.waybillNo, stock.verticalBarHeightMm, renderer)
    : null;
  const matrixMetrics = v2DataMatrixMetrics(
    data.waybillNo,
    renderer,
    narrow ? 1.15 : V2_DATAMATRIX_QUIET_MM,
  );
  const horizontalBarcode = v2SymbolData(
    data.waybillNo,
    'code128',
    'N',
    stock.barHeightMm,
    renderer,
  );
  const verticalBarcode = verticalMetrics
    ? v2SymbolData(
      data.waybillNo,
      'code128',
      'R',
      stock.verticalBarHeightMm,
      renderer,
    )
    : '';
  const matrix = v2SymbolData(
    data.waybillNo,
    'datamatrix',
    'N',
    0,
    renderer,
  );
  const orderId = text(data.orderId ?? data.parentOrderId);
  const fieldValues: Array<readonly [string, string]> = [
    ['AWB:', data.waybillNo],
  ];
  if (orderId) fieldValues.push(['Order ID:', orderId]);
  if (data.returnCode) fieldValues.push(['Return Code:', data.returnCode]);
  if (data.packetId) fieldValues.push(['Packet ID:', data.packetId]);
  const fields = fieldValues.map(([label, value]) =>
    `<div class="rvp-label-v2__field"><h3>${escapeHtml(label)}</h3><h2><b>${escapeHtml(value)}</b></h2></div>`,
  ).join('');
  const dmWidthMm = matrixMetrics.widthMm;
  const dmHeightMm = matrixMetrics.heightMm;
  const horizontalWidthMm = horizontalMetrics.widthMm;
  const shipWidthMm = Math.max(
    24,
    stock.widthMm - 2 * stock.padMm - dmWidthMm
      - (verticalMetrics?.heightMm ?? 0),
  );
  const topBarcode = `<div class="rvp-label-v2__topline" data-slot="topline"><div class="rvp-label-v2__barcode-slot" data-slot="barcode-h" style="width:${horizontalWidthMm}mm;height:${horizontalMetrics.heightMm}mm;padding:0 ${stock.padMm}mm"><img alt="${escapeHtml(data.waybillNo)} Code128" src="${horizontalBarcode}"></div></div>`;
  return `<section class="rvp-label-v2" data-valmo-native-label data-slot="label-v2" data-stock="${narrow ? 'narrow' : 'wide'}" data-waybill="${escapeHtml(data.waybillNo)}" style="width:${stock.widthMm}mm;min-height:${stock.heightMm}mm">
    <div class="rvp-label-v2__heading" data-slot="heading" style="padding-inline:${stock.padMm}mm"><h1 style="margin:0;font-size:${stock.headingPx}px;line-height:1.15;font-weight:500">RVP</h1></div>
    ${topBarcode}
    <div class="rvp-label-v2__body" data-slot="body">
      <div class="rvp-label-v2__main" data-slot="main" style="width:${stock.widthMm - 18}mm">
        <div class="rvp-label-v2__details" data-slot="details" data-stacked="${narrow}" style="padding-left:${stock.padMm}mm">
          <div class="rvp-label-v2__fields" data-slot="fields" style="width:${shipWidthMm}mm;margin-top:${stock.fieldsGapMm ?? 0}mm">${fields}</div>
          <div class="rvp-label-v2__shiprow" data-slot="shiprow">
            <div class="rvp-label-v2__textcol" data-slot="textcol" style="width:${shipWidthMm}mm">
              <div class="rvp-label-v2__shipto" data-slot="shipto"><h3 style="font-size:${stock.h3Px}px;font-weight:500;margin:0">Ship To:</h3><h2 style="font-size:${stock.h2Px}px;font-weight:700;margin:0">${escapeHtml(text(data.sellerName))}</h2><h3 style="font-size:${stock.h3Px}px;font-weight:700;margin:0">${escapeHtml(text(data.shipperAddress))}</h3></div>
            </div>
            <div class="rvp-label-v2__dm-stack" data-slot="dm-stack" style="margin-right:${narrow ? '-3.75mm' : '0'}"><div class="rvp-label-v2__barcode-slot" data-slot="datamatrix" style="width:${dmWidthMm}mm;height:${dmHeightMm}mm;padding:${V2_DATAMATRIX_QUIET_MM}mm"><img alt="${escapeHtml(data.waybillNo)} Data Matrix" src="${matrix}"></div></div>
          </div>
        </div>
      </div>
      ${narrow && verticalMetrics ? `<div class="rvp-label-v2__rail" data-slot="rail"><div class="rvp-label-v2__barcode-slot" data-slot="barcode-v" style="width:${verticalMetrics.heightMm}mm;height:${verticalMetrics.widthMm}mm"><img alt="${escapeHtml(data.waybillNo)} vertical Code128" src="${verticalBarcode}"></div></div>` : ''}
    </div>
  </section>`;
};

const renderLegacyRvpLabel = (
  data: ReturnType<typeof LabelMetadataSchema.parse>,
  documentObject: Document,
  barcodeRenderer: BarcodeRenderer,
): string => {
  const waybillNo = data.waybillNo;
  const parentOrderId = data.parentOrderId ?? '';
  const matrix = dataMatrixBarcode(waybillNo, 'legacy', barcodeRenderer);
  const metadataFields = [
    ['Order ID:', parentOrderId],
    ['Return Code:', data.returnCode ?? ''],
    ['Packet ID:', data.packetId ?? ''],
  ].filter(([, value]) => value !== '').map(([label, value]) =>
    `<div class="rvp-label-line-height-1"><h3>${label}</h3><h2><b>${escapeHtml(String(value))}</b></h2></div>`,
  ).join('');
  return `<section class="rvp-label-legacy" data-valmo-native-label data-waybill="${escapeHtml(waybillNo)}">
    <div class="rvp-label-legacy__block rvp-label-legacy__heading"><h1>RVP</h1></div>
    <div class="rvp-label-legacy__barcode"><img alt="${escapeHtml(waybillNo)} Code128" src="${awbBarcode(waybillNo, 'legacy', barcodeRenderer)}"></div>
    <div class="rvp-label-legacy__row">
      <div class="rvp-label-legacy__block rvp-label-legacy__fields">
        <div class="rvp-label-line-height-1"><h3>AWB:</h3><h2><b>${escapeHtml(waybillNo)}</b></h2></div>
        ${metadataFields}
      </div>
      <div class="rvp-label-legacy__dm"><img alt="${escapeHtml(waybillNo)} Data Matrix" src="${matrix}"></div>
    </div>
    <div class="rvp-label-legacy__block rvp-label-legacy__shipto">
      <h3>Ship To:</h3><h2><b>${escapeHtml(text(data.sellerName))}</b></h2>
      <h3><b>${escapeHtml(text(data.shipperAddress))}</b></h3>
    </div>
  </section>`;
};

const renderEcomRvpLabel = (
  data: ReturnType<typeof LabelMetadataSchema.parse>,
  documentObject: Document,
  barcodeRenderer: BarcodeRenderer,
): string => {
  const waybillNo = escapeHtml(data.waybillNo);
  const sellerGST = text(data.sellerGst ?? data.sellerGST);
  const description = text(data.description ?? data.desc);
  const orderValue = text(data.orderValue || data.consignmentAmount);
  const parentOrderId = text(data.parentOrderId);
  const employeeCode = text(data.employeeCode);
  const timestamp = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  const printedAt = `${timestamp.getFullYear()}-${pad(timestamp.getMonth() + 1)}-${pad(timestamp.getDate())} ${pad(timestamp.getHours())}:${pad(timestamp.getMinutes())}:${pad(timestamp.getSeconds())}`;

  return `<section class="rvp-label-ecom" data-valmo-native-label data-waybill="${waybillNo}">
    <div class="rvp-label-ecom__row">
      <div style="flex:1"><img alt="${waybillNo} Code128" src="${awbBarcode(data.waybillNo, 'ecom', barcodeRenderer)}"></div>
      <div class="rvp-label-ecom__row" style="flex:1">
        <img alt="${waybillNo} Data Matrix" src="${dataMatrixBarcode(data.waybillNo, 'ecom', barcodeRenderer)}">
        <div style="font-size:16px">RVP</div>
      </div>
    </div>
    <div class="rvp-label-ecom__row" style="gap:8px">
      <div class="rvp-label-ecom__col" style="justify-content:space-between">
        <div class="rvp-label-ecom__col">
          <strong> Ship To: </strong><strong>${escapeHtml(text(data.sellerName))}</strong>
          <div>${escapeHtml(text(data.shipperAddress))}</div>
          <div class="rvp-label-ecom__row" style="margin-top:12px">
            <div> Seller GSTIN : </div><div>${escapeHtml(sellerGST)}</div>
          </div>
          <div class="rvp-label-ecom__row">
            <div> Product Description : </div><div>${escapeHtml(description)}</div>
          </div>
          <div class="rvp-label-ecom__row">
            <div> Quantity : </div><div>${escapeHtml(text(data.quantity || 1))}</div>
          </div>
        </div>
        <div class="rvp-label-ecom__row" style="gap:8px;justify-content:space-between">
          <div class="rvp-label-ecom__pair" style="flex:1">
            <div> Employee Code : </div><div>${escapeHtml(employeeCode)}</div>
          </div>
          <div class="rvp-label-ecom__pair" style="flex:1">
            <div> Time : </div><div>${printedAt}</div>
          </div>
        </div>
      </div>
      <div class="rvp-label-ecom__rule"></div>
      <div class="rvp-label-ecom__col">
        <strong> Ship From: </strong><strong>${escapeHtml(text(data.consigneeName))}</strong>
        <div>${escapeHtml(text(data.consigneeAddress))}</div>
        <div class="rvp-label-ecom__row" style="margin-top:12px">
          <div> Invoice Value : </div><div>${escapeHtml(orderValue)}</div>
        </div>
        <div class="rvp-label-ecom__row">
          <div> Taxable Value : </div><div>${escapeHtml(orderValue)}</div>
        </div>
        <div class="rvp-label-ecom__row">
          <div> GST Amount : </div><div>${escapeHtml(text(data.gst))}</div>
        </div>
        <div class="rvp-label-ecom__row">
          <div> Invoice No : </div><div>${escapeHtml(text(data.invoiceNumber || 0))}</div>
        </div>
        <div class="rvp-label-ecom__row">
          <div> Invoice Date : </div><div>${escapeHtml(formatBookingDate(data.bookingDate))}</div>
        </div>
      </div>
      <div class="rvp-label-ecom__rotated-wrap">
        <div class="rvp-label-ecom__rotated">
          <div>Customer Order Id</div>
          <img alt="Customer Order Id Code128" src="${parentOrderId ? parentOrderBarcode(parentOrderId, barcodeRenderer) : ''}">
        </div>
      </div>
    </div>
    <div><strong>Disclaimer</strong> : Ecom Express Pvt Ltd. Is merely a courier service provider. For any query related to product or sale of product please contact seller/shipper/e-commerce-website</div>
  </section>`;
};

const failure = (
  waybillNo: string,
  reason: string,
): { readonly success: false; readonly error: NativeLabelFailure } => ({
  success: false,
  error: { waybillNo, reason, code: 'capture-unsupported' },
});

export class DomFrontendLabelPrinter implements FrontendLabelPrinter {
  public constructor(
    private readonly barcodeRenderer: BarcodeRenderer = bwipjs,
    private readonly variantForCustomer: (customerId: number | null | undefined) => RvpLabelVariant | null =
      selectRvpLabelVariant,
  ) {}

  public async capture(
    pickup: RvpPickup,
    document: Document,
  ): Promise<
    | { readonly success: true; readonly value: NativeLabelPage }
    | { readonly success: false; readonly error: NativeLabelFailure }
  > {
    const endpoint = `${CONFIG.origin}${CONFIG.endpoints.label}/${encodeURIComponent(pickup.waybillNo)}/print`;
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json, text/plain, */*' },
      });
      if (!response.ok) {
        return failure(pickup.waybillNo, `Valmo label request failed (${response.status}).`);
      }
      const body: unknown = await response.json();
      const parsed = LabelMetadataSchema.safeParse(body);
      if (!parsed.success) {
        return failure(pickup.waybillNo, 'Valmo returned invalid label metadata.');
      }
      if (normalize(parsed.data.waybillNo) !== normalize(pickup.waybillNo)) {
        return failure(pickup.waybillNo, 'Valmo returned metadata for another waybill.');
      }
      const variant = this.variantForCustomer(parsed.data.customerId);
      if (variant === null) {
        return failure(
          pickup.waybillNo,
          'Valmo label variant is ambiguous; refusing to print an unverified layout.',
        );
      }
      return {
        success: true,
        value: {
          waybillNo: pickup.waybillNo,
          html: renderRvpLabelHtml(
            parsed.data,
            variant,
            document,
            this.barcodeRenderer,
          ),
          styles: [getRvpPrintStyles(pickup.waybillNo)],
          cleanup: (): void => undefined,
        },
      };
    } catch (error) {
      return failure(
        pickup.waybillNo,
        error instanceof Error ? error.message : 'Label request failed.',
      );
    }
  }
}
