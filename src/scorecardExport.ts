import { dateLocale, fill, messages, pick } from './i18n';
import { buildScorecardView, displayPlayerName, relativeScoreLabel, visibleScoreTypeCounts, type ScorecardHoleView, type ScorecardPlayer, type ScorecardPlayerReview, type ScorecardRound, type ScorecardRoundView } from './domain/scorecard';
import { buildScoreFlow, scoreFlowPalette, type ScoreFlowTone } from './scoreFlow';

export type ScorecardExportInput = {
  readonly roundName: string;
  readonly courseName: string;
  readonly generatedAt: string;
  readonly view: ScorecardRoundView;
};

export type ScorecardExportSaveResult =
  | { readonly ok: true; readonly method: 'photo-menu' | 'download' }
  | { readonly ok: false; readonly reason: 'browser-unavailable' | 'conversion-failed' | 'share-cancelled' };

export type ScorecardExportShareResult =
  | { readonly ok: true; readonly method: 'photo-menu' }
  | { readonly ok: false; readonly reason: 'browser-unavailable' | 'share-unavailable' | 'share-cancelled' | 'share-failed' };

const columnsPerNine = 9;
export const scorecardExportCanvasWidth = 1080;
const margin = 32;
const labelWidth = 160;
const cellWidth = 80;
const subtotalWidth = 88;
const holeGap = 4;
const clusterGap = 8;
const rowHeight = 64;
const rowGap = 4;
const sectionGap = 32;
const headerFont = 24;
const headerToBox = 12;
const boxPadding = 24;
const lineHeight = 32;
const textAscent = 14;
const textDescent = 4;
const cardGap = 16;
export const scorecardExportPixelRatio = 2;
export function exportTextBoxHeight(lineCount: number): number {
  if (lineCount <= 0) {
    return boxPadding * 2;
  }
  return boxPadding + textAscent + (lineCount - 1) * lineHeight + textDescent + boxPadding;
}
const svgNamespace = 'http' + '://www.w3.org/2000/svg';
const pngMimeType = 'image/png';
const ivory = '#f3efe6';
const paper = '#ffffff';
const green = '#1e3d32';
const brass = '#8d7344';
const ink = '#17241f';
const muted = '#5c564c';
const line = '#d9d2c5';

export function createScorecardExportSvg(input: ScorecardExportInput): string {
  const width = scorecardExportCanvasWidth;
  const nines = nineGroups(input.view.holes);
  const copy = messages().sheet;
  const title = copy.title;
  const subtitle = [input.courseName.trim(), input.roundName.trim(), scoreSummaryText(input.view)].filter(Boolean).join(' · ') || copy.fallback;
  const generatedAt = formatExportTimestamp(input.generatedAt);
  const parts: string[] = [];
  let y = 120;
  const summary = renderShareSummary(input, y, width);
  parts.push(summary.markup);
  y += summary.height + sectionGap;

  nines.forEach((group, index) => {
    const nineLabel = index === 0 ? messages().sheet.front : messages().sheet.back;
    const subtotalLabel = index === 0 ? 'OUT' : 'IN';
    parts.push(renderNine(group, input.view.players, y, nineLabel, subtotalLabel));
    y += nineBlockHeight(input.view.players.length) + sectionGap;
  });

  const totals = renderTotals(input.view, nines, y);
  parts.push(totals.markup);
  y += totals.height + sectionGap;

  const review = renderReview(input.view, y, width);
  if (review.markup) {
    parts.push(review.markup);
    y += review.height + sectionGap;
  }
  const penalties = renderNoteSection(messages().sheet.lost, penaltyTextLines(input.view), y, width, 'lost');
  if (penalties.markup) {
    parts.push(penalties.markup);
    y += penalties.height + sectionGap;
  }
  const memos = renderNoteSection(messages().sheet.memo, memoTextLines(input.view), y, width, 'memo');
  if (memos.markup) {
    parts.push(memos.markup);
    y += memos.height + sectionGap;
  }

  return [
    `<svg xmlns="${svgNamespace}" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}" role="img" aria-label="${escapeXml(title)}">`,
    '<style><![CDATA[text{font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Pretendard","Noto Sans KR",sans-serif}]]></style>',
    `<rect width="100%" height="100%" fill="${ivory}"/>`,
    `<text x="${margin}" y="64" font-size="32" font-weight="700" fill="${ink}">${escapeXml(title)}</text>`,
    `<text x="${width - margin}" y="64" text-anchor="end" font-size="16" font-weight="600" fill="${muted}">${escapeXml(generatedAt)}</text>`,
    `<text x="${margin}" y="96" font-size="16" font-weight="600" fill="${brass}">${escapeXml(subtitle)}</text>`,
    ...parts,
    '</svg>',
  ].join('');
}

export function scorecardExportPixelSize(width: number, height: number): { readonly width: number; readonly height: number } {
  return { width: Math.round(width * scorecardExportPixelRatio), height: Math.round(height * scorecardExportPixelRatio) };
}

export async function createScorecardExportPngBlob(svg: string): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return null;
  }

  return svgToPngBlob(svg);
}

export async function shareScorecardExportPng(fileName: string, blob: Blob): Promise<ScorecardExportShareResult> {
  if (typeof File === 'undefined' || typeof navigator === 'undefined') {
    return { ok: false, reason: 'browser-unavailable' };
  }

  const file = new File([blob], fileName, { type: pngMimeType });
  if (!canOpenPhotoSaveMenu(navigator, file)) {
    return { ok: false, reason: 'share-unavailable' };
  }

  try {
    await navigator.share({ files: [file], title: messages().sheet.shareTitle });
    return { ok: true, method: 'photo-menu' };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, reason: 'share-cancelled' };
    }
    return { ok: false, reason: 'share-failed' };
  }
}

export function downloadScorecardExportPng(fileName: string, blob: Blob): void {
  downloadBlob(fileName, blob);
}

export async function saveScorecardExportPng(fileName: string, svg: string): Promise<ScorecardExportSaveResult> {
  const blob = await createScorecardExportPngBlob(svg);
  if (!blob) {
    return { ok: false, reason: 'conversion-failed' };
  }

  const shareResult = await shareScorecardExportPng(fileName, blob);
  if (shareResult.ok) {
    return { ok: true, method: 'photo-menu' };
  }
  if (shareResult.reason === 'share-cancelled') {
    return { ok: false, reason: 'share-cancelled' };
  }

  downloadScorecardExportPng(fileName, blob);
  return { ok: true, method: 'download' };
}

export function scorecardExportFileName(courseName: string, generatedAt: string): string {
  const stem = messages().sheet.fileStem;
  const baseName = (courseName.trim() || stem)
    .replace(/[^\p{Letter}\p{Number}._-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || stem;
  const dateStamp = generatedAt.slice(0, 10) || 'local';

  return `${baseName}-${dateStamp}.png`;
}

export type FinishedRoundExportRecord = {
  readonly finishedAt: string;
  readonly roundName: string;
  readonly courseName: string;
  readonly card?: ScorecardRound;
};

export function finishedRoundExportSource(record: FinishedRoundExportRecord): { readonly fileName: string; readonly svg: string } | null {
  if (!record.card) {
    return null;
  }

  return {
    fileName: scorecardExportFileName(record.courseName, record.finishedAt),
    svg: createScorecardExportSvg({
      roundName: record.roundName,
      courseName: record.courseName,
      generatedAt: record.finishedAt,
      view: buildScorecardView(record.card),
    }),
  };
}

type SummaryPill = { readonly label: string; readonly tone: ScoreFlowTone };
type SummaryColumn = { readonly label: string; readonly value: string; readonly sub: string };

function renderShareSummary(input: ScorecardExportInput, y: number, width: number): { readonly markup: string; readonly height: number } {
  const cardX = margin;
  const cardW = width - margin * 2;
  const cardTop = y;
  const players = input.view.players;
  const review = input.view.reviews[0];
  const player = players[0];
  const playerId = player?.id ?? '';
  const nines = nineGroups(input.view.holes);
  const hasBack = nines.length > 1;
  const scored = Boolean(review && review.completedHoles > 0);
  const headline = input.courseName.trim() || input.roundName.trim() || messages().sheet.fallback;
  const roundName = input.roundName.trim();
  const playerName = player ? displayPlayerName(player, 0) : '';
  const meta = [roundName && roundName !== headline ? roundName : '', playerName].filter(Boolean).join(' · ');
  const badgeW = 196;
  const badgeH = players.length > 1 ? 124 : 112;
  const badgeX = cardX + cardW - 24 - badgeW;
  const badgeY = cardTop + 20;
  const textX = cardX + 28;
  const textMax = Math.max(80, badgeX - 16 - textX);
  const courseFit = fitExportText(headline, textMax, 32, 18);
  const metaFit = fitExportText(meta, textMax, 16, 12);
  const dateFit = fitExportText(formatExportTimestamp(input.generatedAt), textMax, 14, 11);
  const sheetX = cardX + 16;
  const sheetW = cardW - 32;
  const sheetPad = 20;
  const innerX = sheetX + sheetPad;
  const innerW = sheetW - sheetPad * 2;
  const sheetTop = badgeY + badgeH + 16;
  const splitH = 84;
  const pills = summaryPills(review);
  const pillRows = wrapPills(pills, innerW);
  const pillRowH = 32;
  const pillGap = 8;
  const pillsH = pillRows.length === 0 ? 0 : pillRows.length * pillRowH + (pillRows.length - 1) * pillGap;
  const statFit = fitExportText(summaryStatLine(review), innerW, 15, 12);
  const statH = statFit.text ? 24 : 0;
  const flow = buildScoreFlow(input.view.holes, playerId);
  const stripRows = flow.length > 9 ? 2 : flow.length > 0 ? 1 : 0;
  const stripCellH = 48;
  const stripGap = 8;
  const stripH = stripRows === 0 ? 0 : stripRows * stripCellH + (stripRows - 1) * stripGap;
  const extras = players.slice(1);
  const extraRowH = 28;
  const extraH = extras.length === 0 ? 0 : 8 + extras.length * extraRowH;

  let cursor = sheetPad + splitH + extraH;
  const pillsY = sheetTop + cursor + (pillsH > 0 ? 12 : 0);
  if (pillsH > 0) cursor += 12 + pillsH;
  const statY = sheetTop + cursor + (statH > 0 ? 16 : 0);
  if (statH > 0) cursor += 16 + statH;
  const stripY = sheetTop + cursor + (stripH > 0 ? 12 : 0);
  if (stripH > 0) cursor += 12 + stripH;
  cursor += sheetPad;
  const sheetH = cursor;
  const creditBaseline = sheetTop + sheetH + 22;
  const cardH = creditBaseline + 18 - cardTop;
  const relative = scored && review ? review.totalRelative : null;
  const badge = badgePalette(relative);
  const parts: string[] = [
    `<rect x="${cardX}" y="${cardTop}" width="${cardW}" height="${cardH}" rx="22" fill="${green}"/>`,
    `<rect x="${cardX + 8}" y="${cardTop + 8}" width="${cardW - 16}" height="${cardH - 16}" rx="16" fill="none" stroke="#c6a15b" stroke-width="1.5"/>`,
    placedText(messages().sheet.round, textX, cardTop + 40, 13, '700', '#d7c4a2'),
    placedText(courseFit.text, textX, cardTop + 78, courseFit.fontSize, '700', ivory),
  ];
  if (metaFit.text) parts.push(placedText(metaFit.text, textX, cardTop + 106, metaFit.fontSize, '600', ivory));
  parts.push(placedText(dateFit.text, textX, metaFit.text ? cardTop + 128 : cardTop + 106, dateFit.fontSize, '600', '#e7efe9'));
  parts.push(`<rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="18" fill="${badge.fill}" stroke="#c6a15b" stroke-width="2"/>`);
  if (players.length > 1 && playerName) {
    const badgeName = fitExportText(playerName, badgeW - 24, 13, 11);
    parts.push(placedText(badgeName.text, badgeX + badgeW / 2, badgeY + 24, badgeName.fontSize, '700', badge.sub, 'middle'));
  }
  const badgeRelative = relative === null ? '—' : exportRelativeLabel(relative);
  const badgeStrokes = scored && review ? fill(messages().sheet.strokes, { n: review.totalStrokes }) : messages().sheet.noScore;
  const relativeFit = fitExportText(badgeRelative, badgeW - 24, 40, 22);
  parts.push(placedText(relativeFit.text, badgeX + badgeW / 2, badgeY + (players.length > 1 ? 72 : 62), relativeFit.fontSize, '700', badge.ink, 'middle'));
  parts.push(placedText(badgeStrokes, badgeX + badgeW / 2, badgeY + (players.length > 1 ? 104 : 94), 16, '700', badge.sub, 'middle'));
  parts.push(`<rect data-summary="share-card" x="${sheetX}" y="${sheetTop}" width="${sheetW}" height="${sheetH}" rx="16" fill="#ffffff"/>`);

  const splitY = sheetTop + sheetPad;
  const columns = summaryColumns(hasBack, review, nines, playerId);
  const colW = Math.floor(innerW / Math.max(1, columns.length));
  columns.forEach((column, index) => {
    const x = innerX + index * colW;
    parts.push(placedText(column.label, x + colW / 2, splitY + 18, 12, '700', brass, 'middle'));
    parts.push(placedText(column.value, x + colW / 2, splitY + 52, 32, '700', ink, 'middle'));
    parts.push(placedText(column.sub, x + colW / 2, splitY + 74, 14, '700', relativeInk(column.sub), 'middle'));
  });
  extras.forEach((extra, index) => {
    const line = playerShareLine(extra, index + 1, hasBack, input.view.reviews[index + 1], nines, innerW);
    parts.push(placedText(line, innerX, splitY + splitH + 8 + index * extraRowH + 18, 13, '700', ink));
  });
  pillRows.forEach((row, rowIndex) => {
    let x = innerX;
    const rowY = pillsY + rowIndex * (pillRowH + pillGap);
    row.forEach((pill) => {
      const palette = scoreFlowPalette[pill.tone];
      const pillW = pillWidth(pill.label);
      parts.push(`<rect x="${Math.round(x)}" y="${rowY}" width="${pillW}" height="${pillRowH}" rx="16" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1"/>`);
      parts.push(placedText(pill.label, x + pillW / 2, rowY + 21, 13, '700', palette.ink, 'middle'));
      x += pillW + pillGap;
    });
  });
  if (statFit.text) parts.push(placedText(statFit.text, innerX, statY + 16, statFit.fontSize, '600', ink));
  if (flow.length > 0) {
    const stripColumns = Math.min(9, flow.length);
    const stripCellW = Math.floor((innerW - stripGap * (stripColumns - 1)) / stripColumns);
    const groups = flow.length > 9 ? [flow.slice(0, 9), flow.slice(9)] : [flow];
    const cells = groups.flatMap((group, rowIndex) => group.map((point, index) => {
      const palette = scoreFlowPalette[point.tone];
      const x = innerX + index * (stripCellW + stripGap);
      const rowY = stripY + rowIndex * (stripCellH + stripGap);
      const mark = point.relative === null ? '·' : relativeScoreLabel(point.relative);
      return [
        `<rect x="${x}" y="${rowY}" width="${stripCellW}" height="${stripCellH}" rx="8" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="1"/>`,
        placedText(String(point.holeNumber), x + stripCellW / 2, rowY + 16, 11, '600', palette.ink, 'middle'),
        placedText(mark, x + stripCellW / 2, rowY + 36, 16, '700', palette.ink, 'middle'),
      ].join('');
    }));
    parts.push(`<g data-summary="hole-strip">${cells.join('')}</g>`);
  }
  parts.push(placedText('han-ent', cardX + cardW - 24, creditBaseline, 12, '600', '#e7efe9', 'end'));
  return { markup: parts.filter(Boolean).join(''), height: cardH };
}

function summaryColumns(
  hasBack: boolean,
  review: ScorecardPlayerReview | undefined,
  nines: readonly (readonly ScorecardHoleView[])[],
  playerId: string,
): readonly SummaryColumn[] {
  const front = nines[0] ?? [];
  const back = nines[1];
  const scored = Boolean(review && review.completedHoles > 0);
  const columns: SummaryColumn[] = [{
    label: 'OUT',
    value: playerNineStrokes(front, playerId),
    sub: scored && review && review.frontHoles > 0 ? exportRelativeLabel(review.frontRelative) : '—',
  }];
  if (hasBack && back) {
    columns.push({
      label: 'IN',
      value: playerNineStrokes(back, playerId),
      sub: review && review.backHoles > 0 ? exportRelativeLabel(review.backRelative) : '—',
    });
  }
  columns.push({
    label: messages().sheet.total,
    value: scored && review ? `${review.totalStrokes}` : '—',
    sub: scored && review ? exportRelativeLabel(review.totalRelative) : '—',
  });
  return columns;
}

function playerShareLine(
  player: ScorecardPlayer,
  index: number,
  hasBack: boolean,
  review: ScorecardPlayerReview | undefined,
  nines: readonly (readonly ScorecardHoleView[])[],
  maxWidth: number,
): string {
  const figures = summaryColumns(hasBack, review, nines, player.id).map((column) => `${column.label} ${column.value} ${column.sub}`).join('  ');
  const figureWidth = estimateExportTextWidth(figures, 13);
  const name = fitExportText(displayPlayerName(player, index), Math.max(48, maxWidth - figureWidth - 12), 13, 11);
  const line = `${name.text}  ${figures}`;
  return estimateExportTextWidth(line, 13) <= maxWidth ? line : fitExportText(line, maxWidth, 13, 11).text;
}

function playerNineStrokes(holes: readonly ScorecardHoleView[], playerId: string): string {
  return sumDefined(holes.map((hole) => strokesFor(hole, playerId)));
}

function summaryPills(review: ScorecardPlayerReview | undefined): readonly SummaryPill[] {
  if (!review || review.completedHoles === 0) return [];
  const counts = review.scoreTypeCounts;
  const pills: SummaryPill[] = [];
  const pillsCopy = messages().sheet;
  if (counts.eagleOrBetter > 0) pills.push({ label: fill(pillsCopy.pillEagle, { n: counts.eagleOrBetter }), tone: 'eagle' });
  pills.push({ label: fill(pillsCopy.pillBirdie, { n: counts.birdie }), tone: 'birdie' });
  pills.push({ label: fill(pillsCopy.pillPar, { n: counts.par }), tone: 'par' });
  pills.push({ label: fill(pillsCopy.pillBogey, { n: counts.bogey }), tone: 'bogey' });
  if (counts.doubleBogey > 0) pills.push({ label: fill(pillsCopy.pillDouble, { n: counts.doubleBogey }), tone: 'double' });
  if (counts.tripleOrWorse > 0) pills.push({ label: fill(pillsCopy.pillTriple, { n: counts.tripleOrWorse }), tone: 'worse' });
  return pills;
}

function summaryStatLine(review: ScorecardPlayerReview | undefined): string {
  if (!review || review.completedHoles === 0) return '';
  const bits: string[] = [];
  const line = messages().sheet;
  if (review.averagePutts !== null) bits.push(fill(line.avgPutts, { n: review.averagePutts }));
  if (review.girRate !== null) bits.push(fill(line.gir, { value: formatPercent(review.girRate) }));
  if (review.onePuttCount > 0) bits.push(fill(line.onePutt, { n: review.onePuttCount }));
  if (review.threePuttCount > 0) bits.push(fill(line.threePutt, { n: review.threePuttCount }));
  return bits.join(' · ');
}

function wrapPills(pills: readonly SummaryPill[], maxWidth: number): SummaryPill[][] {
  const rows: SummaryPill[][] = [];
  let current: SummaryPill[] = [];
  let used = 0;
  for (const pill of pills) {
    const width = pillWidth(pill.label);
    const next = current.length === 0 ? width : used + 8 + width;
    if (current.length > 0 && next > maxWidth) {
      rows.push(current);
      current = [pill];
      used = width;
    } else {
      current.push(pill);
      used = next;
    }
  }
  if (current.length > 0) rows.push(current);
  return rows;
}

function pillWidth(label: string): number {
  return Math.ceil(estimateExportTextWidth(label, 13) + 22);
}

function badgePalette(relative: number | null): { readonly fill: string; readonly ink: string; readonly sub: string } {
  if (relative === null) return { fill: ivory, ink: muted, sub: muted };
  if (relative < 0) return { fill: '#10261f', ink: '#f3efe6', sub: '#d7c4a2' };
  if (relative > 0) return { fill: '#e7d3a4', ink: '#2a2416', sub: '#5c4318' };
  return { fill: '#f7f1e4', ink: green, sub: green };
}

function relativeInk(label: string): string {
  if (label === '—') return muted;
  if (label.startsWith('-')) return '#1e3d32';
  if (label.startsWith('+')) return '#8d3b3b';
  return green;
}

function placedText(
  value: string,
  x: number,
  y: number,
  size: number,
  weight: string,
  fill: string,
  anchor: 'start' | 'middle' | 'end' = 'start',
): string {
  if (!value) return '';
  return `<text x="${formatSvgNumber(x)}" y="${formatSvgNumber(y)}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escapeXml(value)}</text>`;
}

function formatSvgNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function nineBlockHeight(playerCount: number): number {
  const rows = 2 + playerCount;
  return 24 + 16 + rows * rowHeight + Math.max(0, rows - 1) * rowGap;
}

function nineGroups<T>(holes: readonly T[]): readonly (readonly T[])[] {
  if (holes.length === 0) {
    return [];
  }
  const groups: T[][] = [];
  for (let index = 0; index < holes.length; index += columnsPerNine) {
    groups.push(holes.slice(index, index + columnsPerNine));
  }
  return groups;
}

function renderNine(
  holes: readonly ScorecardHoleView[],
  players: readonly ScorecardPlayer[],
  y: number,
  label: string,
  subtotalLabel: string,
): string {
  const padded = Array.from({ length: columnsPerNine }, (_, index) => holes[index]);
  const rowY = y + 24 + 16;
  const rows = [
    renderRow(messages().sheet.hole, padded.map((hole) => hole?.holeNumber.toString() ?? ''), subtotalLabel, rowY, true),
    renderRow(messages().sheet.par, padded.map((hole) => hole?.par.toString() ?? ''), sumDefined(padded.map((hole) => hole?.par)), rowY + rowHeight + rowGap, false),
    ...players.map((player, index) => {
      const values = padded.map((hole) => holeValue(hole, player.id));
      return renderScoreRow(
        displayPlayerName(player, index),
        values,
        sumDefined(padded.map((hole) => strokesFor(hole, player.id))),
        rowY + (rowHeight + rowGap) * (index + 2),
      );
    }),
  ];
  return [
    `<text x="${margin}" y="${y + 24}" font-size="24" font-weight="700" fill="${brass}">${label}</text>`,
    ...rows,
  ].join('');
}

type ExportCell = {
  readonly main: string;
  readonly sub: string;
  readonly markers: readonly ('OB' | 'H')[];
};

function renderRow(label: string, values: readonly string[], subtotal: string, y: number, header: boolean): string {
  return renderCells(label, values.map((value) => ({ main: value, sub: '', markers: [] })), subtotal, y, header);
}

function renderScoreRow(label: string, values: readonly ExportCell[], subtotal: string, y: number): string {
  return renderCells(label, values, subtotal, y, false);
}

function renderCells(
  label: string,
  values: readonly ExportCell[],
  subtotal: string,
  y: number,
  header: boolean,
): string {
  let x = margin;
  const cells = [
    renderLabelCell(label, x, y, header),
  ];
  x += labelWidth + clusterGap;
  values.forEach((value, index) => {
    cells.push(renderValueCell(value, x, y, header, false));
    x += cellWidth + (index === values.length - 1 ? clusterGap : holeGap);
  });
  cells.push(renderValueCell({ main: subtotal, sub: '', markers: [] }, x, y, header, true));
  return cells.join('');
}

function renderLabelCell(label: string, x: number, y: number, header: boolean): string {
  const fill = header ? green : paper;
  const color = header ? ivory : ink;
  const maxWidth = labelWidth - 12;
  const id = `label-${x}-${y}`;
  return [
    `<rect x="${x}" y="${y}" width="${labelWidth}" height="${rowHeight}" rx="8" fill="${fill}" stroke="${header ? green : line}" stroke-width="1"/>`,
    `<defs><clipPath id="${id}"><rect x="${x + 1}" y="${y + 1}" width="${labelWidth - 2}" height="${rowHeight - 2}" rx="7"/></clipPath></defs>`,
    `<g clip-path="url(#${id})">`,
    clippedText(fitExportText(label, maxWidth, 16, 12), x, y, labelWidth, rowHeight, '700', color, maxWidth),
    '</g>',
  ].join('');
}

function renderValueCell(cell: ExportCell, x: number, y: number, header: boolean, subtotal: boolean): string {
  const width = subtotal ? subtotalWidth : cellWidth;
  const fill = header ? green : paper;
  const color = header ? ivory : subtotal ? brass : ink;
  const showDetail = !header && !subtotal && cell.sub.trim().length > 0;
  const showMarkers = !header && !subtotal && cell.markers.length > 0;
  const markerBand = showMarkers ? 16 : 0;
  const mainTop = y + markerBand;
  const mainHeight = showDetail ? rowHeight - markerBand - 22 : rowHeight - markerBand;
  const maxWidth = width - 8;
  const id = clipId(x, y);
  const parts = [
    `<rect x="${x}" y="${y}" width="${width}" height="${rowHeight}" rx="8" fill="${fill}" stroke="${header ? green : line}" stroke-width="1"/>`,
    `<defs><clipPath id="${id}"><rect x="${x + 1}" y="${y + 1}" width="${width - 2}" height="${rowHeight - 2}" rx="7"/></clipPath></defs>`,
    `<g clip-path="url(#${id})">`,
  ];
  if (showMarkers) {
    parts.push(renderMarkers(cell.markers, x, y, width));
  }
  parts.push(clippedText(
    fitExportText(cell.main || '—', maxWidth, header ? 20 : showDetail ? 18 : 22, 14),
    x,
    mainTop,
    width,
    mainHeight,
    '700',
    color,
    maxWidth,
  ));
  if (showDetail) {
    parts.push(clippedText(
      fitExportText(cell.sub, maxWidth, 12, 9),
      x,
      y + rowHeight - 22,
      width,
      20,
      '600',
      muted,
      maxWidth,
    ));
  }
  parts.push('</g>');
  return parts.join('');
}

function clipId(x: number, y: number): string {
  return `cell-${x}-${y}`;
}

function renderMarkers(markers: readonly ('OB' | 'H')[], x: number, y: number, width: number): string {
  let cursor = x + width - 4;
  const parts: string[] = [];
  for (const marker of [...markers].reverse()) {
    const badgeWidth = marker === 'OB' ? 18 : 14;
    cursor -= badgeWidth;
    parts.push(`<rect x="${cursor}" y="${y + 3}" width="${badgeWidth}" height="12" rx="4" fill="${brass}"/>`);
    parts.push(`<text class="cell-marker" x="${cursor + badgeWidth / 2}" y="${y + 12}" text-anchor="middle" font-size="8" font-weight="700" fill="${ivory}">${marker}</text>`);
    cursor -= 2;
  }
  return parts.join('');
}

function renderTotals(
  view: ScorecardRoundView,
  nines: readonly (readonly ScorecardHoleView[])[],
  y: number,
): { readonly markup: string; readonly height: number } {
  const lineCount = Math.max(1, view.players.length);
  const height = headerFont + headerToBox + lineCount * lineHeight;
  const lines = view.players.map((player, index) => {
    const review = view.reviews[index];
    const name = displayPlayerName(player, index);
    const out = nines[0] ? sumDefined(nines[0].map((hole) => strokesFor(hole, player.id))) : '—';
    const inn = nines[1] ? sumDefined(nines[1].map((hole) => strokesFor(hole, player.id))) : '—';
    const total = review?.completedHoles ? fill(messages().sheet.strokes, { n: review.totalStrokes }) : '—';
    const relative = review?.completedHoles ? exportRelativeLabel(review.totalRelative) : '—';
    const pieces = [`${name}  OUT ${out}`, nines[1] ? `IN ${inn}` : '', `${messages().sheet.total} ${total}  ${relative}`].filter(Boolean);
    const baseline = y + headerFont + headerToBox + textAscent + index * lineHeight;
    return `<text x="${margin}" y="${baseline}" font-size="16" font-weight="600" fill="${ink}">${escapeXml(pieces.join('  '))}</text>`;
  });
  return {
    height,
    markup: [
      `<text x="${margin}" y="${y + headerFont}" font-size="${headerFont}" font-weight="700" fill="${green}">${escapeXml(messages().sheet.total)}</text>`,
      ...lines,
    ].join(''),
  };
}

function renderReview(view: ScorecardRoundView, y: number, width: number): { readonly markup: string; readonly height: number } {
  const textWidth = width - margin * 2 - boxPadding * 2;
  const cards = view.reviews.map((review, index) => reviewCardLines(view, index).flatMap((line) => wrapToWidth(line, textWidth, 16)));
  return renderTextSection(messages().sheet.review, cards, y, width, 'review');
}

function reviewCardLines(view: ScorecardRoundView, index: number): readonly string[] {
  const review = view.reviews[index];
  const name = displayPlayerName(view.players[index] ?? { id: review?.playerId ?? '', name: review?.playerName ?? '' }, index);
  const copy = messages().sheet;
  if (!review) {
    return [name, copy.noScore];
  }
  const score = review.completedHoles ? exportRelativeLabel(review.totalRelative) : '—';
  const strokes = review.completedHoles ? fill(copy.strokes, { n: review.totalStrokes }) : '—';
  const types = visibleScoreTypeCounts(review.scoreTypeCounts).map((entry) => `${entry.label} ${entry.count}`).join(' · ');
  const holes = fill(pick(review.completedHoles, messages().review.holes), { n: review.completedHoles });
  return [
    name,
    fill(copy.reviewLine, { holes, strokes, score }),
    fill(copy.nines, { front: exportRelativeLabel(review.frontRelative), back: exportRelativeLabel(review.backRelative) }),
    fill(copy.onPutts, { on: formatStat(review.averageOnGreenShots), putts: formatStat(review.averagePutts) }),
    fill(copy.girScramble, { gir: formatPercent(review.girRate), scramble: formatPercent(review.parSaveRate) }),
    fill(copy.puttCounts, { one: review.onePuttCount, three: review.threePuttCount }),
    types || copy.noScore,
  ];
}

function renderNoteSection(
  title: string,
  lines: readonly string[],
  y: number,
  width: number,
  section: string,
): { readonly markup: string; readonly height: number } {
  if (lines.length === 0) {
    return { markup: '', height: 0 };
  }
  const textWidth = width - margin * 2 - boxPadding * 2;
  const wrapped = lines.flatMap((line) => wrapToWidth(line, textWidth, 16));
  return renderTextSection(title, [wrapped], y, width, section);
}

function renderTextSection(
  title: string,
  cards: readonly (readonly string[])[],
  y: number,
  width: number,
  section: string,
): { readonly markup: string; readonly height: number } {
  const headerBaseline = y + headerFont;
  let boxTop = headerBaseline + headerToBox;
  const markup = [`<text x="${margin}" y="${headerBaseline}" font-size="${headerFont}" font-weight="700" fill="${green}">${escapeXml(title)}</text>`];
  cards.forEach((lines, cardIndex) => {
    const boxHeight = exportTextBoxHeight(lines.length);
    markup.push(`<rect data-section="${section}" x="${margin}" y="${boxTop}" width="${width - margin * 2}" height="${boxHeight}" rx="12" fill="${paper}" stroke="${line}" stroke-width="1"/>`);
    lines.forEach((text, lineIndex) => {
      const emphasis = section === 'review' && lineIndex < 2;
      const size = section === 'review' && lineIndex === 0 ? 18 : 16;
      const baseline = boxTop + boxPadding + textAscent + lineIndex * lineHeight;
      markup.push(`<text x="${margin + boxPadding}" y="${baseline}" font-size="${size}" font-weight="${emphasis ? '700' : '600'}" fill="${section === 'review' && lineIndex === 0 ? green : ink}">${escapeXml(text)}</text>`);
    });
    boxTop += boxHeight;
    if (cardIndex < cards.length - 1) {
      boxTop += cardGap;
    }
  });
  return { markup: markup.join(''), height: boxTop - y };
}

function holeValue(hole: ScorecardHoleView | undefined, playerId: string): ExportCell {
  if (!hole) {
    return { main: '', sub: '', markers: [] };
  }
  const cell = hole.cells.find((candidate) => candidate.playerId === playerId);
  const markers: ('OB' | 'H')[] = [];
  if (cell?.badge.includes('OB')) markers.push('OB');
  if (cell?.badge.includes('해저드') || cell?.badge.includes('Hazard')) markers.push('H');
  return { main: cell?.main ?? '—', sub: cell?.sub?.trim() ?? '', markers };
}

function strokesFor(hole: ScorecardHoleView | undefined, playerId: string): number | undefined {
  if (!hole) {
    return undefined;
  }
  const cell = hole.cells.find((candidate) => candidate.playerId === playerId);
  if (!cell || cell.main === '—' || cell.main === '') {
    return undefined;
  }
  const relative = Number(cell.main);
  return Number.isFinite(relative) ? hole.par + relative : undefined;
}

function sumDefined(values: readonly (number | undefined)[]): string {
  const numbers = values.filter((value): value is number => typeof value === 'number');
  return numbers.length > 0 ? `${numbers.reduce((sum, value) => sum + value, 0)}` : '—';
}

function clippedText(
  fitted: { readonly text: string; readonly fontSize: number },
  x: number,
  y: number,
  width: number,
  height: number,
  weight: string,
  fill: string,
  maxWidth: number,
): string {
  if (!fitted.text) {
    return '';
  }
  const baseline = y + height / 2 + fitted.fontSize * 0.35;
  return `<text class="cell-fit" data-max="${maxWidth}" x="${x + width / 2}" y="${baseline.toFixed(1)}" text-anchor="middle" font-size="${fitted.fontSize}" font-weight="${weight}" fill="${fill}">${escapeXml(fitted.text)}</text>`;
}

export function estimateExportTextWidth(value: string, fontSize: number): number {
  let width = 0;
  for (const char of Array.from(value)) {
    if (char === ' ' || char === '·') {
      width += fontSize * 0.35;
    } else if (char.charCodeAt(0) < 128) {
      width += fontSize * 0.62;
    } else {
      width += fontSize;
    }
  }
  return width;
}

export function fitExportText(value: string, maxWidth: number, maxFont: number, minFont: number): { readonly text: string; readonly fontSize: number } {
  const trimmed = value.trim();
  if (!trimmed) {
    return { text: '', fontSize: maxFont };
  }
  let fontSize = maxFont;
  while (fontSize > minFont && estimateExportTextWidth(trimmed, fontSize) > maxWidth) {
    fontSize -= 1;
  }
  if (estimateExportTextWidth(trimmed, fontSize) <= maxWidth) {
    return { text: trimmed, fontSize };
  }
  const characters = Array.from(trimmed);
  let count = characters.length;
  while (count > 0 && estimateExportTextWidth(`${characters.slice(0, count).join('')}…`, minFont) > maxWidth) {
    count -= 1;
  }
  return { text: count > 0 ? `${characters.slice(0, count).join('')}…` : '…', fontSize: minFont };
}

function penaltyTextLines(view: ScorecardRoundView): readonly string[] {
  return view.reviews.flatMap((review, index) => review.lostStrokeHoles.map((lost) => {
    const name = displayPlayerName(view.players[index] ?? { id: review.playerId, name: review.playerName }, index);
    return `${name} ${lost.holeNumber}H ${lost.label}`;
  }));
}

function memoTextLines(view: ScorecardRoundView): readonly string[] {
  return view.memoHighlights.map((memo) => `${memo.holeNumber}H ${memo.memo.replace(/\s*\n\s*/g, ' · ')}`);
}

function wrapToWidth(value: string, maxWidth: number, fontSize: number): readonly string[] {
  const characters = Array.from(value);
  if (characters.length === 0) {
    return [];
  }
  const lines: string[] = [];
  let current = '';
  for (const char of characters) {
    const next = `${current}${char}`;
    if (current && estimateExportTextWidth(next, fontSize) > maxWidth) {
      lines.push(current);
      current = char.trim() ? char : '';
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function scoreSummaryText(view: ScorecardRoundView): string {
  const firstReview = view.reviews[0];
  if (!firstReview || firstReview.completedHoles === 0) {
    return messages().sheet.noScore;
  }
  return fill(pick(firstReview.completedHoles, messages().sheet.summary), {
    n: firstReview.completedHoles,
    score: exportRelativeLabel(firstReview.totalRelative),
  });
}

function exportRelativeLabel(relative: number): string {
  return relative === 0 ? '±0' : relativeScoreLabel(relative);
}

function formatStat(value: number | null): string {
  return value === null ? '—' : `${value}`;
}

function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value}%`;
}

function formatExportTimestamp(value: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return value;
  }
  return new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short', hour12: false }).format(parsed);
}

async function svgToPngBlob(svg: string): Promise<Blob | null> {
  const size = exportedSvgSize(svg);
  if (!size) {
    return null;
  }

  const pixelSize = scorecardExportPixelSize(size.width, size.height);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = pixelSize.width;
    canvas.height = pixelSize.height;
    const context = canvas.getContext('2d');
    if (!context) {
      return null;
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = ivory;
    context.fillRect(0, 0, pixelSize.width, pixelSize.height);
    context.drawImage(image, 0, 0, pixelSize.width, pixelSize.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, pngMimeType));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('scorecard export image load failed'));
    image.src = url;
  });
}

function exportedSvgSize(svg: string): { readonly width: number; readonly height: number } | null {
  const width = Number(svg.match(/<svg[^>]*\swidth="(\d+)"/)?.[1]);
  const height = Number(svg.match(/<svg[^>]*\sheight="(\d+)"/)?.[1]);
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : null;
}

function canOpenPhotoSaveMenu(value: Navigator | null, file: File): value is Navigator & { share: (data: ShareData) => Promise<void>; canShare: (data: ShareData) => boolean } {
  if (!value || !('share' in value) || !('canShare' in value)) {
    return false;
  }

  try {
    return value.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
