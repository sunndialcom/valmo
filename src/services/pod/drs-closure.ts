// src/services/pod/drs-closure.ts
import { toSVG } from 'bwip-js/generic';
import { z } from 'zod';
import printCss from './drs-closure.css?raw';
import {
  RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS,
  RvpShipmentPrintLabelLabelSchema,
  rvpShipmentPrintLabelFailure as fail,
  type RvpShipmentPrintLabelData,
  type RvpShipmentPrintLabelPrepared,
  type RvpShipmentPrintLabelResult,
  type RvpShipmentPrintLabelShipment,
} from '../../models/pod/drs-closure';
import type {
  RvpShipmentPrintLabelPrepare,
  RvpShipmentPrintLabelReads,
  RvpShipmentPrintLabelRender,
  RvpShipmentPrintLabelScheduler,
} from '../../ports/pod/drs-closure';

const PREPARATION_TIMEOUT_MS = 120_000;
const METADATA_WORKERS = 4;

interface RvpShipmentPrintLabelPreparationOptions {
  readonly reads: RvpShipmentPrintLabelReads;
  readonly render: RvpShipmentPrintLabelRender;
  readonly scheduler: RvpShipmentPrintLabelScheduler;
}

/** Prepares all labels or fails as one job, without invoking a browser print dialog. */
export function createRvpShipmentPrintLabelPreparation(
  options: RvpShipmentPrintLabelPreparationOptions,
): RvpShipmentPrintLabelPrepare {
  return async (selection, signal, isCurrent) => {
    const job = new AbortController();
    let cancelTimer = (): void => undefined;
    let cancelListener = (): void => undefined;
    const stop = new Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelPrepared>>(
      (resolve) => {
        const abort = (): void => {
          resolve(fail('route-disposed'));
          job.abort();
        };
        signal.addEventListener('abort', abort, { once: true });
        cancelListener = () => signal.removeEventListener('abort', abort);
        cancelTimer = options.scheduler.schedule(() => {
          resolve(fail('timeout'));
          job.abort();
        }, PREPARATION_TIMEOUT_MS);
        if (signal.aborted) abort();
      },
    );
    const prepare: RvpShipmentPrintLabelPrepare = async (selected, active, current) => {
      if (active.aborted || !current()) return fail('stale-selection');
      const rider = await options.reads.resolve(selected, active);
      if (active.aborted || !current()) return fail('stale-selection');
      if (!rider.success) return rider;
      const shipments = await options.reads.shipments(rider.value, active);
      if (active.aborted || !current()) return fail('stale-selection');
      if (!shipments.success) return shipments;
      if (!shipments.value.length) return fail('empty-batch');
      if (shipments.value.length > RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS)
        return fail('batch-too-large');
      return prepareLabels(options, shipments.value, job, current);
    };
    try {
      return await Promise.race([stop, prepare(selection, job.signal, isCurrent)]);
    } catch {
      return fail('unexpected');
    } finally {
      job.abort();
      cancelTimer();
      cancelListener();
    }
  };
}

async function prepareLabels(
  { reads, render }: RvpShipmentPrintLabelPreparationOptions,
  shipments: readonly RvpShipmentPrintLabelShipment[],
  job: AbortController,
  isCurrent: () => boolean,
): Promise<RvpShipmentPrintLabelResult<RvpShipmentPrintLabelPrepared>> {
  const batch = await readMetadata(reads, shipments, job, isCurrent);
  if (!batch.success) return batch;
  if (job.signal.aborted || !isCurrent()) return fail('stale-selection');
  const output = render(batch.value);
  return output.success
    ? { success: true, value: { html: output.html, count: batch.value.length } }
    : fail('render-failed');
}

async function readMetadata(
  reads: RvpShipmentPrintLabelReads,
  shipments: readonly RvpShipmentPrintLabelShipment[],
  job: AbortController,
  isCurrent: () => boolean,
): Promise<RvpShipmentPrintLabelResult<readonly RvpShipmentPrintLabelData[]>> {
  const queue = shipments.entries();
  const labels: RvpShipmentPrintLabelData[] = [];
  const workers = Array.from({ length: Math.min(METADATA_WORKERS, shipments.length) }, async () => {
    for (const [index, shipment] of queue) {
      if (job.signal.aborted || !isCurrent()) return fail('stale-selection');
      const label = await reads.metadata(shipment, job.signal);
      if (job.signal.aborted) return fail('route-disposed');
      if (!label.success) return label;
      labels[index] = label.value;
    }
    return undefined;
  });
  const firstFailure = new Promise<RvpShipmentPrintLabelResult<never>>((resolve) => {
    for (const worker of workers)
      void worker.then(
        (failure) => {
          if (failure) {
            resolve(failure);
            job.abort();
          }
        },
        () => {
          resolve(fail('unexpected'));
          job.abort();
        },
      );
  });
  return Promise.race([
    firstFailure,
    Promise.all(workers).then<RvpShipmentPrintLabelResult<readonly RvpShipmentPrintLabelData[]>>(
      (results) =>
        results.find((result) => result !== undefined) ?? { success: true, value: labels },
    ),
  ]);
}

const RVP_SHIPMENT_PRINT_LABEL_STOCK = { widthIn: 3, heightIn: 4, marginPx: 10 };
const RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN = 25.4;
const RVP_SHIPMENT_PRINT_LABEL_PX_PER_IN = 96;
const RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_WIDTH =
  RVP_SHIPMENT_PRINT_LABEL_STOCK.widthIn * RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN -
  (2 * RVP_SHIPMENT_PRINT_LABEL_STOCK.marginPx * RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN) /
    RVP_SHIPMENT_PRINT_LABEL_PX_PER_IN;
const RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_HEIGHT =
  RVP_SHIPMENT_PRINT_LABEL_STOCK.heightIn * RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN -
  (2 * RVP_SHIPMENT_PRINT_LABEL_STOCK.marginPx * RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN) /
    RVP_SHIPMENT_PRINT_LABEL_PX_PER_IN;
const RVP_SHIPMENT_PRINT_LABEL_GEOMETRY = {
  barHeight: 12,
  codeQuiet: 3.75,
  codeModule: 0.375,
  matrixQuiet: 2.5,
  matrixModule: 1.15,
  textInset: 2,
  headingPx: 16,
  headingLineHeight: 1.15,
  scale: 4,
  matrixUnitsPerModule: 2,
};
const RVP_SHIPMENT_PRINT_LABEL_CODE_BLOCK_HEIGHT =
  RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.barHeight + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet;
const RVP_SHIPMENT_PRINT_LABEL_HORIZONTAL_BLOCK_HEIGHT =
  RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.barHeight + RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet;
const RVP_SHIPMENT_PRINT_LABEL_SVG_VIEWBOX = /^<svg viewBox="0 0 (\d+) (\d+)" /;
const RVP_SHIPMENT_PRINT_LABEL_FIELD_TITLES = {
  waybillNo: 'AWB:',
  orderId: 'Order ID:',
  returnCode: 'Return Code:',
  packetId: 'Packet ID:',
};
const RvpShipmentPrintLabelBatchSchema = z
  .array(RvpShipmentPrintLabelLabelSchema)
  .min(1)
  .max(RVP_SHIPMENT_PRINT_LABEL_MAX_LABELS);

/** Shipment fields used by the standalone 3 × 4 inch RVP template. */
export type RvpShipmentPrintLabelInput = Readonly<z.input<typeof RvpShipmentPrintLabelLabelSchema>>;

/** Printable HTML or a non-sensitive error identifying the failed label, by zero-based index. */
export type RvpShipmentPrintLabelRenderOutput =
  | { readonly success: true; readonly html: string }
  | { readonly success: false; readonly reason: 'invalid-input' }
  | { readonly success: false; readonly reason: 'barcode-unavailable'; readonly index: number };

type RvpShipmentPrintLabelBarcode = Readonly<{ svg: string; width: number }>;
type RvpShipmentPrintLabelSymbols = Readonly<{
  horizontal: RvpShipmentPrintLabelBarcode;
  vertical: RvpShipmentPrintLabelBarcode;
  matrix: RvpShipmentPrintLabelBarcode;
}>;
type RvpShipmentPrintLabelLayout = Readonly<{
  bodyWidth: number;
  shipToWidth: number;
  matrixRightQuiet: number;
  hasHorizontal: boolean;
  hasVertical: boolean;
  hasTopMatrix: boolean;
}>;

/** Builds a self-contained print document; it does not fetch data or open a print dialog. */
export function renderRvpShipmentPrintLabels(input: unknown): RvpShipmentPrintLabelRenderOutput {
  const parsedLabelBatch = RvpShipmentPrintLabelBatchSchema.safeParse(input);
  if (!parsedLabelBatch.success) return { success: false, reason: 'invalid-input' };
  const labelPages: string[] = [];
  for (const [labelIndex, labelInput] of parsedLabelBatch.data.entries()) {
    const labelSymbols = encodeSymbols(labelInput.waybillNo);
    if (!labelSymbols) return { success: false, reason: 'barcode-unavailable', index: labelIndex };
    labelPages.push(renderPage(labelInput, labelSymbols));
  }
  return { success: true, html: renderDocument(labelPages) };
}

function encodeSymbols(waybill: string): RvpShipmentPrintLabelSymbols | undefined {
  try {
    const horizontalBarcode = encodeBarcode(waybill, 'code128', 'N');
    const verticalBarcode = encodeBarcode(waybill, 'code128', 'R');
    const dataMatrixBarcode = encodeBarcode(waybill, 'datamatrix', 'N');
    if (!horizontalBarcode || !verticalBarcode || !dataMatrixBarcode) return undefined;
    if (
      dataMatrixBarcode.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet >
      RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_WIDTH - RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.textInset
    ) {
      return undefined;
    }
    return { horizontal: horizontalBarcode, vertical: verticalBarcode, matrix: dataMatrixBarcode };
  } catch {
    return undefined;
  }
}

function encodeBarcode(
  waybill: string,
  bcid: 'code128' | 'datamatrix',
  rotate: 'N' | 'R',
): RvpShipmentPrintLabelBarcode | undefined {
  const barcodeOptions = {
    bcid,
    text: waybill,
    rotate,
    scale: RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.scale,
    includetext: false,
  };
  const barcodeSvg = toSVG(
    bcid === 'code128'
      ? { ...barcodeOptions, height: RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.barHeight }
      : barcodeOptions,
  );
  const viewBoxMatch = RVP_SHIPMENT_PRINT_LABEL_SVG_VIEWBOX.exec(barcodeSvg);
  if (!viewBoxMatch) return undefined;
  const svgExtent = Number(viewBoxMatch[rotate === 'R' ? 2 : 1]);
  if (!Number.isFinite(svgExtent) || svgExtent <= 0) return undefined;
  const widthMm = bcid === 'code128' ? measureCode(svgExtent) : measureMatrix(svgExtent);
  return {
    svg: barcodeSvg.replace('<svg ', '<svg preserveAspectRatio="none" aria-hidden="true" '),
    width: widthMm,
  };
}

function measureCode(extent: number): number {
  return (
    (extent / RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.scale) *
    RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeModule
  );
}

function measureMatrix(extent: number): number {
  return (
    (extent /
      (RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixUnitsPerModule *
        RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.scale)) *
    RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixModule
  );
}

function renderPage(
  label: RvpShipmentPrintLabelInput,
  symbols: RvpShipmentPrintLabelSymbols,
): string {
  const labelLayout = measureLayout(symbols);
  const barcodeRailHtml = labelLayout.hasVertical ? renderCode(symbols.vertical, 'vertical') : '';
  return `<section class="label">
    <h1>RVP</h1>
    ${renderTopline(labelLayout, symbols)}
    <div class="body">
      <div class="main" style="width:${mm(labelLayout.bodyWidth)}">
        <div class="details" style="margin-top:${mm(RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet)}">
          ${renderFields(label)}
          <div class="ship-row">
            ${renderDestination(label, labelLayout.shipToWidth)}
            ${renderMatrix(symbols.matrix, labelLayout.matrixRightQuiet)}
          </div>
        </div>
      </div>
      ${barcodeRailHtml}
    </div>
  </section>`;
}

function measureLayout({
  horizontal,
  vertical,
  matrix,
}: RvpShipmentPrintLabelSymbols): RvpShipmentPrintLabelLayout {
  const headingHeightMm =
    (RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.headingPx *
      RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.headingLineHeight *
      RVP_SHIPMENT_PRINT_LABEL_MM_PER_IN) /
    RVP_SHIPMENT_PRINT_LABEL_PX_PER_IN;
  const horizontalWidthMm = horizontal.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet;
  const matrixBlockWidthMm = matrix.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet;
  const hasHorizontalBarcode = horizontalWidthMm <= RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_WIDTH;
  const hasVerticalBarcode =
    vertical.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet <=
    RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_HEIGHT -
      headingHeightMm -
      RVP_SHIPMENT_PRINT_LABEL_HORIZONTAL_BLOCK_HEIGHT;
  const bodyWidthMm =
    RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_WIDTH -
    (hasVerticalBarcode ? RVP_SHIPMENT_PRINT_LABEL_CODE_BLOCK_HEIGHT : 0);
  const matrixRightQuietMm = hasVerticalBarcode
    ? RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixModule
    : RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet;
  const matrixWidthMm =
    matrix.width + RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet + matrixRightQuietMm;
  return {
    bodyWidth: bodyWidthMm,
    shipToWidth:
      bodyWidthMm -
      RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.textInset -
      matrixWidthMm +
      (hasVerticalBarcode ? RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet : 0),
    matrixRightQuiet: matrixRightQuietMm,
    hasHorizontal: hasHorizontalBarcode,
    hasVertical: hasVerticalBarcode,
    hasTopMatrix:
      hasHorizontalBarcode &&
      horizontalWidthMm + 2 * matrixBlockWidthMm <=
        RVP_SHIPMENT_PRINT_LABEL_PRINTABLE_WIDTH -
          RVP_SHIPMENT_PRINT_LABEL_CODE_BLOCK_HEIGHT -
          2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.textInset,
  };
}

function renderTopline(
  layout: RvpShipmentPrintLabelLayout,
  { horizontal, matrix }: RvpShipmentPrintLabelSymbols,
): string {
  if (!layout.hasHorizontal) return '';
  const horizontalBarcodeHtml = renderCode(horizontal, 'horizontal');
  const topDataMatrixHtml = layout.hasTopMatrix
    ? renderMatrix(matrix, RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet, true)
    : '';
  return `<div class="topline">${topDataMatrixHtml}${horizontalBarcodeHtml}</div>`;
}

function renderCode(
  barcode: RvpShipmentPrintLabelBarcode,
  direction: 'horizontal' | 'vertical',
): string {
  const isVerticalBarcode = direction === 'vertical';
  const barcodeLengthMm = barcode.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.codeQuiet;
  const widthMm = isVerticalBarcode ? RVP_SHIPMENT_PRINT_LABEL_CODE_BLOCK_HEIGHT : barcodeLengthMm;
  const heightMm = isVerticalBarcode
    ? barcodeLengthMm
    : RVP_SHIPMENT_PRINT_LABEL_HORIZONTAL_BLOCK_HEIGHT;
  return `<div class="symbol code-${direction}" style="width:${mm(widthMm)};height:${mm(heightMm)}">
    ${barcode.svg}
  </div>`;
}

function renderMatrix(
  barcode: RvpShipmentPrintLabelBarcode,
  rightQuiet: number,
  shouldRotate = false,
): string {
  const widthMm = barcode.width + RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet + rightQuiet;
  const heightMm = barcode.width + 2 * RVP_SHIPMENT_PRINT_LABEL_GEOMETRY.matrixQuiet;
  const rotationClass = shouldRotate ? ' matrix-rotated' : '';
  return `<div class="symbol matrix${rotationClass}" style="width:${mm(widthMm)};height:${mm(heightMm)};
    padding-right:${mm(rightQuiet)}">${barcode.svg}</div>`;
}

function renderFields(label: RvpShipmentPrintLabelInput): string {
  return `<div class="fields">
    ${renderField(RVP_SHIPMENT_PRINT_LABEL_FIELD_TITLES.waybillNo, label.waybillNo)}
    ${renderField(RVP_SHIPMENT_PRINT_LABEL_FIELD_TITLES.orderId, label.orderId)}
    ${renderField(RVP_SHIPMENT_PRINT_LABEL_FIELD_TITLES.returnCode, label.returnCode)}
    ${renderField(RVP_SHIPMENT_PRINT_LABEL_FIELD_TITLES.packetId, label.packetId)}
  </div>`;
}

function renderField(title: string, value: string | undefined): string {
  if (value === undefined) return '';
  return `<div><h3>${title}</h3><h2><b>${escapeText(value)}</b></h2></div>`;
}

function renderDestination(label: RvpShipmentPrintLabelInput, width: number): string {
  return `<div class="ship-to" style="width:${mm(width)}">
    <h3>Ship To:</h3><h2><b>${escapeText(label.sellerName)}</b></h2>
    <h3><b data-rvp-ship-to-address>${escapeText(label.shipperAddress)}</b></h3>
  </div>`;
}

function escapeText(value: string): string {
  const entityPrefix = String.fromCharCode(38);
  return value
    .replaceAll(String.fromCharCode(38), `${entityPrefix}amp;`)
    .replaceAll(String.fromCharCode(60), `${entityPrefix}lt;`)
    .replaceAll(String.fromCharCode(62), `${entityPrefix}gt;`);
}

function mm(value: number): string {
  return `${value.toFixed(2)}mm`;
}

function renderDocument(pages: readonly string[]): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Label</title>
<style>${printCss}</style>
</head>
<body>${pages.join('')}</body>
</html>`;
}
