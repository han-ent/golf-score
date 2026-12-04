import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

import { HistoryRoundSheet } from './HistoryRoundSheet';
import { PastRoundList } from './PastRoundList';
import { RoundSetupSheet } from './RoundSetupSheet';
import { ScorecardGrid } from './ScorecardGrid';
import { ScoreFlow } from './ScoreFlow';
import { ScoreMoment } from './ScoreMoment';
import { StatList } from './StatList';
import {
  describeHoleScore,
  displayPlayerName,
  quickScoreForPar,
  relativeScoreLabel,
  visibleScoreTypeCounts,
  type QuickScoreKind,
} from './domain/scorecard';
import { compareStats, comparisonHeadline, comparisonNote, firstPlayerPeers, historyPeers, statValueFromHistory, summarizeScorecardHistory, type FinishedRoundPlayer } from './domain/scorecardHistory';
import { formatStatValue, reviewStatDefinition, reviewStatIds, reviewStatsFor } from './domain/reviewStats';
import { isRoundSetupDraftDirty, roundEditorFromDraft, roundSetupDraftFromRound, type RoundSetupDraft } from './roundSetup';
import { LanguageToggle } from './LanguageToggle';
import { fill, messages, pick, useI18n, type ExportPhase } from './i18n';
import { useFieldPreferences } from './preferences';
import { createScorecardExportPngBlob, createScorecardExportSvg, downloadScorecardExportPng, scorecardExportFileName, shareScorecardExportPng } from './scorecardExport';
import { momentForRelative, prefersReducedScoreMotion, type ScoreMomentKind } from './scoreMoment';
import { manualScoreInputFromDraft, onPuttScoreInput, scoreAfterOnGreenChoice, useScorecardController } from './useScorecardController';
import { useScorecardSession } from './useScorecardSession';
import { useViewportSheet } from './useViewportSheet';
import { useWakeLock } from './useWakeLock';

const playerTones = ['#1e3d32', '#8d7344', '#3e5c4e', '#6d5a38'] as const;
const attributionRepoUrl = 'https://github.com/han-ent/golf-score';

// 공식 블로그(네이버) 주소.
// 정해지면 이 문자열만 채우세요. 비어 있거나 공백만 있으면 푸터에 링크를 그리지 않습니다.
// 예: 'https://blog.naver.com/아이디'
const OFFICIAL_BLOG_URL: string = '';
const onGreenChoices = [1, 2, 3, 4, 5, 6] as const;
const puttChoices = [1, 2, 3, 4] as const;
const quickKinds = ['par', 'bogey', 'double'] as const;

type ExportPreview = { readonly source: string; readonly fileName: string; readonly blob: Blob };
type ConfirmKind = 'reset' | 'clear' | 'finish' | 'discard-setup' | 'clear-history' | 'delete-history' | 'delete-selected';

export function App() {
  const { m } = useI18n();
  const session = useScorecardSession();
  const { round } = session;
  const preferences = useFieldPreferences();
  const wakeLock = useWakeLock(preferences.wakeLock);
  const [manualScoreDrafts, setManualScoreDrafts] = useState<Record<string, string>>({});
  const [setupDraft, setSetupDraft] = useState<RoundSetupDraft | null>(null);
  const [exportPhase, setExportPhase] = useState<ExportPhase | null>(null);
  const [exportPreview, setExportPreview] = useState<ExportPreview | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memoState, setMemoState] = useState<{ readonly hole: number; readonly open: boolean }>({ hole: 1, open: false });
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  const [viewedHistoryId, setViewedHistoryId] = useState<string | null>(null);
  const [pendingHistoryId, setPendingHistoryId] = useState<string | null>(null);
  const [historySelection, setHistorySelection] = useState<readonly string[] | null>(null);
  const [moment, setMoment] = useState<{ readonly id: number; readonly kind: ScoreMomentKind; readonly holeNumber: number } | null>(null);
  useEffect(() => {
    if (!moment) return undefined;
    const timeout = window.setTimeout(() => setMoment(null), prefersReducedScoreMotion() ? 1400 : 780);
    return () => window.clearTimeout(timeout);
  }, [moment]);
  useViewportSheet(settingsOpen || confirmKind !== null || viewedHistoryId !== null);
  const controller = useScorecardController({ round, session });
  const memoOpen = memoState.hole === controller.holeNumber && memoState.open;
  const activePlayer = controller.activePlayer ?? round.players[0];
  const activeIndex = controller.activePlayerIndex;
  const currentScore = activePlayer ? controller.scoreForPlayer(controller.holeNumber, activePlayer.id) : undefined;
  const selectedHole = controller.roundView.holes.find((hole) => hole.holeNumber === controller.holeNumber);
  const activeCell = selectedHole?.cells.find((cell) => cell.playerId === activePlayer?.id);
  const activeReview = controller.roundView.reviews[activeIndex];
  const puttValue = currentScore && typeof currentScore.putts === 'number' ? currentScore.putts : 2;
  const puttsAssumed = currentScore?.entryMode === 'hio' ? false : currentScore?.entryMode !== 'on-putt' || currentScore.puttsAssumed === true;
  const par = controller.parForHole(controller.holeNumber);
  const penalty = round.holes.find((hole) => hole.holeNumber === controller.holeNumber)?.penalties.find((mark) => mark.playerId === activePlayer?.id);
  const breakdown = describeHoleScore(par, currentScore, penalty);
  const historySummary = summarizeScorecardHistory(session.history);
  const historyPeersForCard = firstPlayerPeers(session.history);
  const hasScores = round.holes.some((hole) => hole.scores.length > 0);
  const exportStatus = exportPhase ? m.export[exportPhase] : null;
  const quickHint = fill(m.quick.hint, {
    par,
    parOn: quickScoreForPar(par, 'par').onGreenShots,
    bogeyOn: quickScoreForPar(par, 'bogey').onGreenShots,
    doubleOn: quickScoreForPar(par, 'double').onGreenShots,
  });

  function playerStyle(index: number): CSSProperties {
    return preferences.sunlight ? ({ '--player-tone': '#000000' } as CSSProperties) : ({ '--player-tone': playerTones[index % playerTones.length] } as CSSProperties);
  }

  function openSettings() {
    setSetupDraft(roundSetupDraftFromRound(round));
    setSettingsOpen(true);
  }

  function requestCloseSettings(next: RoundSetupDraft) {
    setSetupDraft(next);
    if (isRoundSetupDraftDirty(next, round)) {
      setConfirmKind('discard-setup');
      return;
    }
    setSettingsOpen(false);
    setSetupDraft(null);
  }

  function saveSetup(next: RoundSetupDraft) {
    if (!isRoundSetupDraftDirty(next, round)) {
      return;
    }
    session.applyRoundEditor(roundEditorFromDraft(next, round.settings.holeCount));
    setSettingsOpen(false);
    setSetupDraft(null);
  }

  function manualDraftKey(playerId: string) {
    return `${controller.holeNumber}:${playerId}`;
  }

  function quickPressed(kind: QuickScoreKind): boolean {
    if (!currentScore || currentScore.entryMode !== 'on-putt' || currentScore.puttsAssumed === true || currentScore.putts !== 2) {
      return false;
    }
    return quickScoreForPar(par, kind).onGreenShots === currentScore.onGreenShots;
  }

  async function handleExportPng() {
    const now = new Date().toISOString();
    const fileName = scorecardExportFileName(round.courseName || round.roundName, now);
    const exportSvg = createScorecardExportSvg({ roundName: round.roundName, courseName: round.courseName, generatedAt: now, view: controller.roundView });
    setExportPreview(null);
    setExportPhase('making');
    const blob = await createScorecardExportPngBlob(exportSvg);
    if (!blob) {
      setExportPhase('unsupported');
      return;
    }
    const shareResult = await shareScorecardExportPng(fileName, blob);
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
      setExportPreview({ source, fileName, blob });
      setExportPhase('previewReady');
    } catch {
      downloadScorecardExportPng(fileName, blob);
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

  function noteScore(strokes: number) {
    const kind = momentForRelative(strokes - par);
    if (!kind) {
      setMoment(null);
      return;
    }
    setMoment((current) => ({ id: (current?.id ?? 0) + 1, kind, holeNumber: controller.holeNumber }));
  }

  function changePutts(delta: number) {
    if (!activePlayer) return;
    const basePutts = currentScore?.entryMode === 'on-putt' && currentScore.putts !== undefined ? currentScore.putts : 2;
    const onGreenShots = currentScore?.entryMode === 'on-putt' && currentScore.onGreenShots !== undefined ? currentScore.onGreenShots : 2;
    controller.adjustPutts(activePlayer.id, delta);
    noteScore(onPuttScoreInput(onGreenShots, basePutts + delta, false).strokes);
  }

  function choosePutts(choice: number) {
    if (!activePlayer) return;
    const onGreenShots = currentScore?.entryMode === 'on-putt' && currentScore.onGreenShots !== undefined ? currentScore.onGreenShots : 2;
    controller.updatePutts(activePlayer.id, choice);
    noteScore(onPuttScoreInput(onGreenShots, choice, false).strokes);
  }

  function runConfirm() {
    setMoment(null);
    if (confirmKind === 'reset') {
      setManualScoreDrafts({});
      setExportPhase(null);
      setExportPreview(null);
      controller.resetScorecardDrafts();
      session.resetRound();
      setSettingsOpen(false);
    }
    if (confirmKind === 'clear') {
      setManualScoreDrafts({});
      setExportPhase(null);
      setExportPreview(null);
      controller.resetScorecardDrafts();
      session.clearSavedRound();
    }
    if (confirmKind === 'finish') {
      const finished = session.finishRound();
      if (finished) {
        setManualScoreDrafts({});
        controller.resetScorecardDrafts();
      }
    }
    if (confirmKind === 'discard-setup') {
      setSettingsOpen(false);
      setSetupDraft(null);
    }
    if (confirmKind === 'clear-history') {
      session.clearHistory();
      setViewedHistoryId(null);
      setHistorySelection(null);
    }
    if (confirmKind === 'delete-history' && pendingHistoryId) {
      session.deleteHistoryRecord(pendingHistoryId);
      if (viewedHistoryId === pendingHistoryId) {
        setViewedHistoryId(null);
      }
      setHistorySelection((current) => current?.filter((id) => id !== pendingHistoryId) ?? null);
    }
    if (confirmKind === 'delete-selected' && historySelection && historySelection.length > 0) {
      session.deleteHistoryRecords(historySelection);
      if (viewedHistoryId && historySelection.includes(viewedHistoryId)) {
        setViewedHistoryId(null);
      }
      setHistorySelection(null);
    }
    setPendingHistoryId(null);
    setConfirmKind(null);
  }

  const pendingHistory = session.history.find((record) => record.id === pendingHistoryId);
  const pendingHistoryName = pendingHistory?.courseName.trim() || pendingHistory?.roundName.trim() || m.player.thisRound;
  const selectedCount = historySelection?.length ?? 0;
  const confirmCopy: Record<ConfirmKind, { title: string; body: string; confirm: string; danger?: boolean }> = {
    reset: m.confirm.reset,
    clear: m.confirm.clear,
    finish: m.confirm.finish,
    'discard-setup': m.confirm.discardSetup,
    'clear-history': {
      title: m.confirm.clearHistory.title,
      body: fill(pick(session.history.length, m.confirm.clearHistory.body), { n: session.history.length }),
      confirm: m.confirm.clearHistory.confirm,
      danger: true,
    },
    'delete-history': {
      title: m.confirm.deleteHistory.title,
      body: fill(m.confirm.deleteHistory.body, { name: pendingHistoryName }),
      confirm: m.confirm.deleteHistory.confirm,
      danger: true,
    },
    'delete-selected': {
      title: m.confirm.deleteSelected.title,
      body: fill(pick(selectedCount, m.confirm.deleteSelected.body), { n: selectedCount }),
      confirm: m.confirm.deleteSelected.confirm,
      danger: true,
    },
  };
  const viewedHistory = session.history.find((record) => record.id === viewedHistoryId) ?? null;

  return (
    <main className="app-shell">
      <header className="app-bar">
        <div className="app-bar-brand">
          <div className="app-bar-title">
            <p className="product"><span className="product-name">{m.product.name}</span><span className="product-enjoy">{m.product.enjoy}</span></p>
            <p className="status-text">{session.storageStatus === 'memory-only' ? m.storage[session.storageNotice] : m.storage.saved}</p>
          </div>
          <LanguageToggle />
        </div>
        <div className="app-bar-actions">
          <button className="text-button" type="button" aria-pressed={preferences.sunlight} onClick={() => preferences.setSunlight(!preferences.sunlight)}>{m.bar.sunlight}</button>
          <button className="text-button" type="button" aria-pressed={preferences.wakeLock} onClick={() => preferences.setWakeLock(!preferences.wakeLock)}>{m.bar.wake}</button>
          <button className="text-button" type="button" onClick={openSettings}>{m.bar.settings}</button>
        </div>
      </header>
      {wakeLock.message ? <p className="notice">{wakeLock.message}</p> : null}

      <div className="hole-nav" aria-label={m.nav.group}>
        <button type="button" onClick={controller.previousHole} disabled={controller.holeNumber <= 1}>{m.nav.previous}</button>
        <button type="button" onClick={controller.advanceHole} disabled={controller.holeNumber >= round.settings.holeCount}>{m.nav.next}</button>
      </div>

      <section className="hole-entry" aria-labelledby="hole-input-title">
        <div className="title-row">
          <h1 id="hole-input-title">{fill(m.hole.title, { n: controller.holeNumber })}</h1>
          <div className="running-total-wrap">
            {moment && moment.holeNumber === controller.holeNumber ? <ScoreMoment key={moment.id} kind={moment.kind} /> : null}
            <strong className="running-total">{activeReview?.completedHoles ? relativeScoreLabel(activeReview.totalRelative) : '—'}</strong>
          </div>
        </div>
        {activePlayer ? (
          <ScoreFlow
            holes={controller.roundView.holes}
            playerId={activePlayer.id}
            selectedHole={controller.holeNumber}
            onSelectHole={controller.selectHole}
          />
        ) : null}
        <div className="par-choices" role="radiogroup" aria-label={m.hole.parGroup}>
          {[3, 4, 5].map((choice) => (
            <button key={choice} type="button" role="radio" aria-checked={par === choice} onClick={() => session.updateHoleSetup(controller.holeNumber, { par: choice })}>
              {fill(m.hole.par, { n: choice })}
            </button>
          ))}
        </div>
        {round.players.length > 1 ? (
          <div className="player-switch" role="radiogroup" aria-label={m.player.group}>
            {round.players.map((player, index) => (
              <button key={player.id} type="button" role="radio" aria-checked={index === activeIndex} onClick={() => controller.selectPlayer(index)} title={displayPlayerName(player, index)}>
                <span className="clip">{displayPlayerName(player, index)}</span>
              </button>
            ))}
          </div>
        ) : null}
        <p className="player-line">
          <span className="clip">{activePlayer ? displayPlayerName(activePlayer, activeIndex) : fill(m.player.short, { n: 1 })}</span>
          <b className={moment && moment.holeNumber === controller.holeNumber ? 'moment-score' : undefined}>{activeCell?.main ?? '—'}</b>
        </p>
        <div className="quick-row" aria-label={m.quick.group}>
          {quickKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              aria-pressed={quickPressed(kind)}
              onClick={() => {
                const quick = quickScoreForPar(par, kind);
                controller.recordQuickScore(kind);
                noteScore(onPuttScoreInput(quick.onGreenShots, quick.putts, false).strokes);
              }}
            >
              {m.quick[kind]}
            </button>
          ))}
        </div>
        <p className="hint">{quickHint}</p>

        {activePlayer ? (
          <>
            <p className="detail-label">{m.entry.on}</p>
            <div className="choice-row" role="group" aria-label={m.entry.onGroup}>
              {onGreenChoices.map((choice) => (
                <button
                  className={currentScore?.onGreenShots === choice ? 'choice-chip active' : 'choice-chip'}
                  key={choice}
                  type="button"
                  aria-pressed={currentScore?.onGreenShots === choice}
                  onClick={() => {
                    const next = scoreAfterOnGreenChoice(choice, currentScore);
                    controller.updateOnGreenShots(activePlayer.id, choice);
                    noteScore(next.strokes);
                  }}
                >
                  {choice}
                </button>
              ))}
            </div>
            <p className="detail-label">{m.entry.putts}</p>
            <div className="putt-stepper">
              <button className="text-button" type="button" onClick={() => changePutts(-1)} aria-label={m.entry.fewerPutts}>−</button>
              <strong className={puttsAssumed ? 'putt-value assumed' : 'putt-value'}>{puttValue}</strong>
              <button className="text-button" type="button" onClick={() => changePutts(1)} aria-label={m.entry.morePutts}>+</button>
            </div>
            <div className="choice-row putt-choices" role="group" aria-label={m.entry.puttGroup}>
              {puttChoices.map((choice) => {
                const pressed = currentScore?.entryMode === 'on-putt' && currentScore.putts === choice && currentScore.puttsAssumed !== true;
                const assumedChip = !pressed && choice === puttValue && puttsAssumed;
                const chipClass = pressed ? 'choice-chip active' : assumedChip ? 'choice-chip assumed' : 'choice-chip';
                return (
                  <button className={chipClass} key={choice} type="button" aria-pressed={pressed} onClick={() => choosePutts(choice)}>
                    {choice}
                  </button>
                );
              })}
            </div>
            {currentScore?.entryMode === 'on-putt' && currentScore.puttsAssumed === true ? <p className="assumed-note">{m.entry.assumed}</p> : null}
            <div className="penalty-row">
              <button type="button" aria-pressed={(penalty?.ob ?? 0) > 0} onClick={() => session.updateHolePenalty(controller.holeNumber, activePlayer.id, 'ob', 1)}>OB</button>
              <button type="button" aria-pressed={(penalty?.hazard ?? 0) > 0} onClick={() => session.updateHolePenalty(controller.holeNumber, activePlayer.id, 'hazard', 1)}>{m.entry.hazard}</button>
              <button type="button" onClick={() => { controller.updateHoleInOne(activePlayer.id); noteScore(1); }}>{m.entry.holeInOne}</button>
              <button type="button" className="danger" onClick={() => { controller.clearPlayerScore(activePlayer.id); setMoment(null); }}>{m.entry.clear}</button>
            </div>
            <p className="hint">{m.entry.penaltyHint}</p>
            {breakdown.badges.length || breakdown.summary ? (
              <div className="score-readout">
                {breakdown.badges.length ? (
                  <div className="penalty-badges">
                    {breakdown.badges.map((badge) => (
                      <span className="penalty-badge" key={badge}>
                        {badge}
                        <button
                          type="button"
                          aria-label={fill(m.entry.reduceBadge, { badge })}
                          onClick={() => session.updateHolePenalty(controller.holeNumber, activePlayer.id, badge.startsWith('OB') ? 'ob' : 'hazard', -1)}
                        >
                          −
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                {breakdown.summary ? <p className="score-breakdown">{breakdown.summary}</p> : null}
              </div>
            ) : null}
            <label className="manual-score">
              {m.entry.manual}
              <input
                inputMode="numeric"
                value={manualScoreDrafts[manualDraftKey(activePlayer.id)] ?? ''}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setManualScoreDrafts((current) => ({ ...current, [manualDraftKey(activePlayer.id)]: value }));
                  controller.updateManualScore(activePlayer.id, value);
                  const parsed = manualScoreInputFromDraft(value);
                  if (parsed) noteScore(parsed.strokes);
                }}
                placeholder={m.entry.manualPlaceholder}
              />
            </label>
          </>
        ) : null}

        <button className="memo-button text-button" type="button" aria-expanded={memoOpen} onClick={() => setMemoState((current) => ({ hole: controller.holeNumber, open: current.hole === controller.holeNumber ? !current.open : true }))}>{m.entry.memo}</button>
        {memoOpen ? (
          <label className="memo-card">
            {m.entry.memoLabel}
            <textarea value={controller.memoInputValue(controller.holeNumber)} onChange={(event) => controller.updateMemoDraft(controller.holeNumber, event.currentTarget.value)} placeholder={m.entry.memoPlaceholder} />
          </label>
        ) : null}
      </section>

      <ScorecardGrid
        activeNine={controller.activeNine}
        holeCount={round.settings.holeCount}
        selectedHoleNumber={controller.holeNumber}
        visibleHoleNumbers={controller.visibleHoleNumbers}
        players={round.players}
        roundView={controller.roundView}
        displayPlayerName={displayPlayerName}
        playerStyle={playerStyle}
        onSelectHole={controller.selectHole}
      />

      <section className="review-card" aria-labelledby="review-title">
        <h2 id="review-title">{m.review.title}</h2>
        <p className="hint">{m.review.hint}</p>
        <div className="review-grid">
          {controller.roundView.reviews.map((review, index) => {
            const types = visibleScoreTypeCounts(review.scoreTypeCounts);
            const player = round.players[index] ?? { id: review.playerId, name: review.playerName };
            const playerLabel = displayPlayerName(player, index);
            const stats = reviewStatsFor(review);
            const peers = historyPeers(session.history, playerLabel, index);
            const comparisons = compareStats(stats, peers);
            const headline = comparisonHeadline(comparisons);
            return (
              <article className="review-player" key={review.playerId}>
                <strong className="clip">{playerLabel}</strong>
                <p className="player-line"><span>{fill(pick(review.completedHoles, m.review.holes), { n: review.completedHoles })}</span><b>{review.completedHoles ? relativeScoreLabel(review.totalRelative) : '—'}</b></p>
                {headline ? <p className="compare-line">{headline}</p> : <p className="compare-line">{m.review.alone}</p>}
                <StatList
                  listId={`review-${review.playerId}`}
                  label={fill(m.player.record, { name: playerLabel })}
                  rows={stats.map((stat) => ({
                    id: stat.id,
                    label: stat.label,
                    display: stat.display,
                    formula: stat.formula,
                    explanation: stat.explanation,
                    note: comparisonNote(comparisons.find((comparison) => comparison.id === stat.id), session.history.length),
                  }))}
                />
                {types.length ? <ul className="score-type-list">{types.map((type) => <li key={type.key}>{type.label} {type.count}</li>)}</ul> : null}
                {review.lostStrokeHoles.length ? (
                  <div>
                    <h3>{m.review.lost}</h3>
                    <ul className="lost-list">{review.lostStrokeHoles.map((lost) => <li key={lost.holeNumber}>{fill(m.review.lostItem, { hole: lost.holeNumber, label: lost.label })}</li>)}</ul>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        {controller.roundView.memoHighlights.length ? (
          <div className="memo-highlights">
            <h3>{m.review.memos}</h3>
            <ul>{controller.roundView.memoHighlights.map((memo) => <li key={memo.holeNumber}><strong>{memo.holeNumber}H</strong> {memo.memo}</li>)}</ul>
          </div>
        ) : null}
      </section>

      <section className="history-card" aria-labelledby="history-title">
        <h2 id="history-title">{m.history.title}</h2>
        {historySummary ? (
          <>
            <p>{fill(pick(historySummary.rounds, m.history.lead), { rounds: historySummary.rounds, strokes: historySummary.averageStrokes, relative: relativeScoreLabel(historySummary.averageRelative) })}</p>
            <StatList
              listId="history-average"
              label={m.history.average}
              rows={reviewStatIdsWithSamples(historyPeersForCard)}
            />
            <PastRoundList
              records={[...session.history].reverse()}
              selecting={historySelection !== null}
              selectedIds={historySelection ?? []}
              onOpen={(recordId) => setViewedHistoryId(recordId)}
              onStartSelecting={(recordId) => setHistorySelection((current) => current?.includes(recordId) ? current : [...(current ?? []), recordId])}
              onToggle={(recordId) => setHistorySelection((current) => {
                const ids = current ?? [];
                return ids.includes(recordId) ? ids.filter((id) => id !== recordId) : [...ids, recordId];
              })}
              onSelectAll={() => setHistorySelection(session.history.map((record) => record.id))}
              onCancelSelection={() => setHistorySelection(null)}
              onAskDelete={() => setConfirmKind('delete-selected')}
            />
          </>
        ) : <p>{m.history.empty}</p>}
        <button className="secondary-button" type="button" disabled={!hasScores} onClick={() => setConfirmKind('finish')}>{m.history.finish}</button>
        <button className="secondary-button" type="button" disabled={session.history.length === 0} onClick={() => setConfirmKind('clear-history')}>{m.history.clearAll}</button>
      </section>

      <section className="export-card" aria-labelledby="export-title">
        <h2 id="export-title">{m.export.title}</h2>
        <p>{m.export.body}</p>
        <div className="export-actions">
          <button className="primary-button" type="button" onClick={handleExportPng}>{m.export.action}</button>
          <button className="secondary-button" type="button" onClick={() => setConfirmKind('clear')}>{m.export.clearRound}</button>
        </div>
        {exportStatus ? <p className="status-text">{exportStatus}</p> : null}
        {exportPreview ? (
          <div className="export-preview" aria-label={m.export.previewGroup}>
            <img src={exportPreview.source} alt={m.export.previewAlt} />
            <p>{m.export.previewHelp}</p>
            <div className="export-actions">
              <button className="secondary-button" type="button" onClick={downloadExportPreview}>{m.export.download}</button>
              <button className="secondary-button" type="button" onClick={() => setExportPreview(null)}>{m.export.closePreview}</button>
            </div>
          </div>
        ) : null}
      </section>

      <AppCredit />

      {viewedHistory ? (
        <HistoryRoundSheet
          key={viewedHistory.id}
          record={viewedHistory}
          onClose={() => setViewedHistoryId(null)}
          onDelete={() => {
            setPendingHistoryId(viewedHistory.id);
            setConfirmKind('delete-history');
          }}
        />
      ) : null}

      {settingsOpen && setupDraft ? (
        <RoundSetupSheet
          round={round}
          draft={setupDraft}
          onDraft={setSetupDraft}
          onSave={saveSetup}
          onClose={requestCloseSettings}
          onNewRound={() => setConfirmKind('reset')}
        />
      ) : null}

      {confirmKind ? createPortal(
        <div className="sheet-backdrop">
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <h2 id="confirm-title">{confirmCopy[confirmKind].title}</h2>
            <p>{confirmCopy[confirmKind].body}</p>
            <div className="confirm-actions">
              <button className="secondary-button" type="button" onClick={() => setConfirmKind(null)}>{m.confirm.cancel}</button>
              <button className={confirmCopy[confirmKind].danger ? 'danger-button' : 'primary-button'} type="button" onClick={runConfirm}>{confirmCopy[confirmKind].confirm}</button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </main>
  );
}

function AppCredit() {
  const blogUrl = OFFICIAL_BLOG_URL.trim();
  const copy = messages();
  return (
    <footer className="app-credit">
      <p>
        {copy.credit.original} <a href={attributionRepoUrl} target="_blank" rel="noreferrer noopener">han-ent</a>
        {blogUrl ? (
          <>
            <span aria-hidden="true">·</span>
            <a href={blogUrl} target="_blank" rel="noreferrer noopener">{copy.credit.blog}</a>
          </>
        ) : null}
      </p>
    </footer>
  );
}

function reviewStatIdsWithSamples(peers: readonly FinishedRoundPlayer[]) {
  return reviewStatIds().flatMap((id) => {
    const definition = reviewStatDefinition(id);
    if (!definition) {
      return [];
    }
    const values = peers.map((peer) => statValueFromHistory(peer, id)).filter((value): value is number => value !== null);
    if (values.length === 0) {
      return [];
    }
    const average = Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
    const copy = messages();
    const formatted = formatStatValue(average, definition.unit);
    const display = id === 'totalStrokes' ? fill(copy.statDisplay.strokes, { n: formatted }) : id === 'obCount' || id === 'hazardCount' ? fill(copy.statDisplay.count, { n: formatted }) : formatted;
    return [{
      id,
      label: definition.label,
      display,
      formula: definition.formula,
      explanation: definition.explanation,
      note: fill(pick(values.length, copy.history.averageNote), { n: values.length }),
    }];
  });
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
