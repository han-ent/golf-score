import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { ScorecardNineGrid } from './ScorecardGrid';
import { StatList } from './StatList';
import { buildScorecardView, displayPlayerName, relativeScoreLabel, userTypedHoleMemo, type ScorecardRound } from './domain/scorecard';
import { formatFinishedRoundWhen, formatPenaltyHoleSummary, type FinishedRoundRecord } from './domain/scorecardHistory';
import { reviewStatsFor } from './domain/reviewStats';
import { createScorecardExportPngBlob, downloadScorecardExportPng, finishedRoundExportSource, shareScorecardExportPng } from './scorecardExport';
import { fill, messages, type ExportPhase } from './i18n';

const playerTones = ['#1e3d32', '#8d7344', '#3e5c4e', '#6d5a38'] as const;

type HistoryRoundSheetProps = {
  readonly record: FinishedRoundRecord;
  readonly onClose: () => void;
  readonly onDelete: () => void;
};

type ExportPreview = {
  readonly source: string;
  readonly fileName: string;
  readonly blob: Blob;
};

export function HistoryRoundSheet({ record, onClose, onDelete }: HistoryRoundSheetProps) {
  const [exporting, setExporting] = useState(false);
  const [exportPhase, setExportPhase] = useState<ExportPhase | null>(null);
  const [exportPreview, setExportPreview] = useState<ExportPreview | null>(null);
  const exportResultRef = useRef<HTMLDivElement>(null);
  const copy = messages();
  const exportStatus = exportPhase ? copy.export[exportPhase] : null;
  const title = record.courseName.trim() || record.roundName.trim() || copy.history.title;
  const canExport = record.card !== undefined;

  useEffect(() => {
    if (!exportPhase && !exportPreview) {
      return;
    }
    exportResultRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [exportPhase, exportPreview]);

  async function handleExport() {
    const prepared = finishedRoundExportSource(record);
    if (!prepared || exporting) {
      return;
    }
    setExportPreview(null);
    setExporting(true);
    setExportPhase('making');
    const blob = await createScorecardExportPngBlob(prepared.svg);
    setExporting(false);
    if (!blob) {
      setExportPhase('unsupported');
      return;
    }
    const shareResult = await shareScorecardExportPng(prepared.fileName, blob);
    if (shareResult.ok) {
      setExportPhase('opened');
      return;
    }
    if (shareResult.reason === 'share-cancelled') {
      setExportPhase('cancelled');
      return;
    }
    try {
      const source = await blobToDataUrl(blob);
      setExportPreview({ source, fileName: prepared.fileName, blob });
      setExportPhase('previewReady');
    } catch {
      downloadScorecardExportPng(prepared.fileName, blob);
      setExportPhase('downloadLimited');
    }
  }

  function downloadExportPreview() {
    if (!exportPreview) {
      return;
    }
    downloadScorecardExportPng(exportPreview.fileName, exportPreview.blob);
    setExportPhase('downloadHold');
  }

  const card = record.card;
  const view = card ? buildScorecardView(card) : null;
  const frontHoles = view ? view.holes.filter((hole) => hole.holeNumber <= 9).map((hole) => hole.holeNumber) : [];
  const backHoles = view ? view.holes.filter((hole) => hole.holeNumber >= 10).map((hole) => hole.holeNumber) : [];
  const penaltySummary = card ? formatPenaltyHoleSummary(card) : '';
  const notes = card ? freeformMemos(card) : [];
  const sheet = (
    <div className="sheet-backdrop">
      <div className="sheet history-sheet" role="dialog" aria-modal="true" aria-labelledby="history-view-title">
        <div className="history-viewer-bar">
          <h2 id="history-view-title" className="clip">{title}</h2>
          <button className="text-button" type="button" onClick={onClose}>{copy.history.close}</button>
        </div>
        <div className="sheet-body">
          <p className="history-meta">{fill(copy.history.readonly, { when: formatFinishedRoundWhen(record.finishedAt) })}</p>
          {record.roundName.trim() && record.courseName.trim() ? <p className="history-meta">{record.roundName.trim()}</p> : null}
          <div className="history-totals">
            {(view ? view.reviews : []).map((review, index) => (
              <div className="stat-line" key={review.playerId}>
                <span className="clip">{playerName(record, card, review.playerId, index)}</span>
                <b>{review.completedHoles ? fill(copy.history.strokes, { strokes: review.totalStrokes, relative: relativeScoreLabel(review.totalRelative) }) : '—'}</b>
              </div>
            ))}
            {view ? null : record.players.map((player) => (
              <div className="stat-line" key={player.playerId}>
                <span className="clip">{player.playerName || copy.player.fallback}</span>
                <b>{fill(copy.history.strokes, { strokes: player.totalStrokes, relative: relativeScoreLabel(player.totalRelative) })}</b>
              </div>
            ))}
          </div>
          {view && card ? (
            <div className="history-scorecard">
              {frontHoles.length ? (
                <section>
                  <p className="detail-label">{copy.grid.front}</p>
                  <ScorecardNineGrid
                    holeNumbers={frontHoles}
                    players={view.players}
                    roundView={view}
                    displayPlayerName={(player, index) => playerName(record, card, player.id, index)}
                    playerStyle={playerStyle}
                    subtotalLabel="OUT"
                    ariaLabel={copy.grid.frontCard}
                  />
                </section>
              ) : null}
              {backHoles.length ? (
                <section>
                  <p className="detail-label">{copy.grid.back}</p>
                  <ScorecardNineGrid
                    holeNumbers={backHoles}
                    players={view.players}
                    roundView={view}
                    displayPlayerName={(player, index) => playerName(record, card, player.id, index)}
                    playerStyle={playerStyle}
                    subtotalLabel="IN"
                    ariaLabel={copy.grid.backCard}
                  />
                </section>
              ) : null}
              <div className="history-grand-total">
                {view.players.map((player, index) => {
                  const review = view.reviews[index];
                  const out = nineTotal(view, frontHoles, player.id);
                  const inn = nineTotal(view, backHoles, player.id);
                  const total = review?.completedHoles ? fill(copy.history.strokes, { strokes: review.totalStrokes, relative: relativeScoreLabel(review.totalRelative) }) : '—';
                  return (
                    <p key={player.id}>
                      {fill(copy.history.outIn, {
                        name: playerName(record, card, player.id, index),
                        out,
                        back: backHoles.length ? fill(copy.history.backPart, { inn }) : '',
                        total,
                      })}
                    </p>
                  );
                })}
              </div>
              {penaltySummary ? <p className="history-meta">{penaltySummary}</p> : null}
              {notes.length ? (
                <div>
                  {notes.map((note) => <p className="history-meta" key={note.holeNumber}>{fill(copy.history.note, { n: note.holeNumber, text: note.text })}</p>)}
                </div>
              ) : null}
            </div>
          ) : <p className="history-meta">{copy.history.totalsOnly}</p>}
          {view ? (
            <div>
              <h3>{copy.review.title}</h3>
              {view.reviews.map((review) => (
                <StatList
                  key={review.playerId}
                  listId={`history-view-${record.id}-${review.playerId}`}
                  label={fill(copy.player.record, { name: review.playerName || copy.player.fallback })}
                  rows={reviewStatsFor(review).map((stat) => ({
                    id: stat.id,
                    label: stat.label,
                    display: stat.display,
                    formula: stat.formula,
                    explanation: stat.explanation,
                  }))}
                />
              ))}
            </div>
          ) : null}
          {exportStatus || exportPreview ? (
            <div className="history-export-result" ref={exportResultRef}>
              {exportStatus ? <p className="status-text">{exportStatus}</p> : null}
              {exportPreview ? (
                <div className="export-preview" aria-label={copy.export.previewGroup}>
                  <img src={exportPreview.source} alt={copy.export.previewAlt} />
                  <p>{copy.export.previewHelp}</p>
                  <div className="export-actions">
                    <button className="secondary-button" type="button" onClick={downloadExportPreview}>{copy.export.download}</button>
                    <button className="secondary-button" type="button" onClick={() => setExportPreview(null)}>{copy.export.closePreview}</button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="sheet-actions">
          {canExport ? (
            <button className="primary-button" type="button" disabled={exporting} onClick={handleExport}>{copy.export.action}</button>
          ) : null}
          <button className="danger-button" type="button" onClick={onDelete}>{copy.history.deleteOne}</button>
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    return Promise.reject(new Error('file reader unavailable'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('invalid file reader result')));
    reader.onerror = () => reject(reader.error ?? new Error('file reader failed'));
    reader.readAsDataURL(blob);
  });
}

function playerStyle(index: number): CSSProperties {
  return { '--player-tone': playerTones[index % playerTones.length] } as CSSProperties;
}

function playerName(record: FinishedRoundRecord, card: ScorecardRound | undefined, playerId: string, index: number): string {
  const saved = record.players.find((player) => player.playerId === playerId);
  if (saved?.playerName.trim()) {
    return saved.playerName.trim();
  }
  const player = card?.players[index];
  return player ? displayPlayerName(player, index) : fill(messages().player.short, { n: index + 1 });
}

function nineTotal(view: ReturnType<typeof buildScorecardView>, holeNumbers: readonly number[], playerId: string): string {
  let sum = 0;
  let any = false;
  for (const holeNumber of holeNumbers) {
    const hole = view.holes.find((candidate) => candidate.holeNumber === holeNumber);
    const cell = hole?.cells.find((candidate) => candidate.playerId === playerId);
    if (!hole || !cell || cell.main === '—' || cell.main === '') continue;
    const relative = Number(cell.main);
    if (!Number.isFinite(relative)) continue;
    sum += hole.par + relative;
    any = true;
  }
  return any ? `${sum}` : '—';
}

function freeformMemos(card: ScorecardRound): readonly { readonly holeNumber: number; readonly text: string }[] {
  return card.holes.flatMap((hole) => {
    const text = userTypedHoleMemo(hole.memo).replace(/\n/g, ' ');
    return text ? [{ holeNumber: hole.holeNumber, text }] : [];
  });
}
