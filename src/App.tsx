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
const quickKinds = [
  ['par', '파'],
  ['bogey', '보기'],
  ['double', '더블'],
] as const;

type ExportPreview = { readonly source: string; readonly fileName: string; readonly blob: Blob };
type ConfirmKind = 'reset' | 'clear' | 'finish' | 'discard-setup' | 'clear-history' | 'delete-history' | 'delete-selected';

export function App() {
  const session = useScorecardSession();
  const { round } = session;
  const preferences = useFieldPreferences();
  const wakeLock = useWakeLock(preferences.wakeLock);
  const [manualScoreDrafts, setManualScoreDrafts] = useState<Record<string, string>>({});
  const [setupDraft, setSetupDraft] = useState<RoundSetupDraft | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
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
  const quickHint = `파 ${par}: 파 ${quickScoreForPar(par, 'par').onGreenShots}온 2펏 · 보기 ${quickScoreForPar(par, 'bogey').onGreenShots}온 2펏 · 더블 ${quickScoreForPar(par, 'double').onGreenShots}온 2펏. 퍼트는 1–4.`;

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
    setExportStatus('스코어카드 사진을 만드는 중입니다.');
    const blob = await createScorecardExportPngBlob(exportSvg);
    if (!blob) {
      setExportStatus('이 브라우저에서는 스코어카드 사진을 만들 수 없습니다.');
      return;
    }
    const shareResult = await shareScorecardExportPng(fileName, blob);
    if (shareResult.ok) {
      setExportStatus('내보내기 메뉴를 열었습니다. 카카오톡 나에게 보내기 등 원하는 앱을 선택해 주세요.');
      return;
    }
    if (shareResult.reason === 'share-cancelled') {
      setExportStatus('내보내기를 취소했습니다.');
      return;
    }
    try {
      const source = await blobToDataUrl(blob);
      setExportPreview({ source, fileName, blob });
      setExportStatus('이 브라우저에서는 내보내기 메뉴가 제한되어 아래 미리보기를 만들었습니다.');
    } catch {
      downloadScorecardExportPng(fileName, blob);
      setExportStatus('파일 다운로드를 요청했습니다. 인앱 브라우저에서는 저장 위치가 표시되지 않을 수 있습니다.');
    }
  }

  function downloadExportPreview() {
    if (!exportPreview) {
      return;
    }
    downloadScorecardExportPng(exportPreview.fileName, exportPreview.blob);
    setExportStatus('파일 다운로드를 요청했습니다. 카카오톡 인앱 브라우저에서는 아래 이미지를 길게 눌러 저장하는 방법이 더 안정적입니다.');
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
      setExportStatus(null);
      setExportPreview(null);
      controller.resetScorecardDrafts();
      session.resetRound();
      setSettingsOpen(false);
    }
    if (confirmKind === 'clear') {
      setManualScoreDrafts({});
      setExportStatus(null);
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
  const pendingHistoryName = pendingHistory?.courseName.trim() || pendingHistory?.roundName.trim() || '이 라운드';
  const confirmCopy: Record<ConfirmKind, { title: string; body: string; confirm: string; danger?: boolean }> = {
    reset: { title: '새 라운드', body: '지금 라운드의 점수와 메모를 비울까요?', confirm: '비우고 시작' },
    clear: { title: '지금 라운드 지우기', body: '지금 치고 있는 라운드의 점수와 메모를 지웁니다. 지난 라운드 기록과 평균은 남습니다.', confirm: '지우기' },
    finish: { title: '라운드 마치기', body: '이 라운드를 지난 기록에 남기고 새 라운드를 시작할까요?', confirm: '기록하고 시작' },
    'discard-setup': { title: '저장하지 않고 닫기', body: '라운드 설정의 변경 내용을 버릴까요?', confirm: '버리고 닫기' },
    'clear-history': {
      title: '지난 기록 전부 삭제',
      body: `저장된 지난 라운드 ${session.history.length}개가 이 기기에서 완전히 지워집니다. 되돌릴 수 없습니다. 지금 치고 있는 라운드는 그대로 남습니다.`,
      confirm: '전부 삭제',
      danger: true,
    },
    'delete-history': {
      title: '이 지난 기록 삭제',
      body: `${pendingHistoryName} 기록이 지난 라운드에서 지워집니다. 되돌릴 수 없습니다. 지금 치고 있는 라운드는 그대로 남습니다.`,
      confirm: '삭제',
      danger: true,
    },
    'delete-selected': {
      title: '선택한 기록 삭제',
      body: `선택한 ${historySelection?.length ?? 0}개 기록을 삭제할까요? 되돌릴 수 없습니다.`,
      confirm: '삭제',
      danger: true,
    },
  };
  const viewedHistory = session.history.find((record) => record.id === viewedHistoryId) ?? null;

  return (
    <main className="app-shell">
      <header className="app-bar">
        <div>
          <p className="product"><span className="product-name">골프 스코어</span><span className="product-enjoy">Enjoy!</span></p>
          <p className="status-text">{session.storageStatus === 'memory-only' ? session.storageMessage : '이 기기에 저장됨'}</p>
        </div>
        <div className="app-bar-actions">
          <button className="text-button" type="button" aria-pressed={preferences.sunlight} onClick={() => preferences.setSunlight(!preferences.sunlight)}>햇빛</button>
          <button className="text-button" type="button" aria-pressed={preferences.wakeLock} onClick={() => preferences.setWakeLock(!preferences.wakeLock)}>화면 유지</button>
          <button className="text-button" type="button" onClick={openSettings}>설정</button>
        </div>
      </header>
      {wakeLock.message ? <p className="notice">{wakeLock.message}</p> : null}

      <div className="hole-nav" aria-label="홀 이동">
        <button type="button" onClick={controller.previousHole} disabled={controller.holeNumber <= 1}>이전 홀</button>
        <button type="button" onClick={controller.advanceHole} disabled={controller.holeNumber >= round.settings.holeCount}>다음 홀</button>
      </div>

      <section className="hole-entry" aria-labelledby="hole-input-title">
        <div className="title-row">
          <h1 id="hole-input-title">{controller.holeNumber}번 홀</h1>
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
        <div className="par-choices" role="radiogroup" aria-label="이 홀의 파">
          {[3, 4, 5].map((choice) => (
            <button key={choice} type="button" role="radio" aria-checked={par === choice} onClick={() => session.updateHoleSetup(controller.holeNumber, { par: choice })}>
              파 {choice}
            </button>
          ))}
        </div>
        {round.players.length > 1 ? (
          <div className="player-switch" role="radiogroup" aria-label="입력할 선수">
            {round.players.map((player, index) => (
              <button key={player.id} type="button" role="radio" aria-checked={index === activeIndex} onClick={() => controller.selectPlayer(index)} title={displayPlayerName(player, index)}>
                <span className="clip">{displayPlayerName(player, index)}</span>
              </button>
            ))}
          </div>
        ) : null}
        <p className="player-line">
          <span className="clip">{activePlayer ? displayPlayerName(activePlayer, activeIndex) : '1번'}</span>
          <b className={moment && moment.holeNumber === controller.holeNumber ? 'moment-score' : undefined}>{activeCell?.main ?? '—'}</b>
        </p>
        <div className="quick-row" aria-label="한 번에 기록">
          {quickKinds.map(([kind, label]) => (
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
              {label}
            </button>
          ))}
        </div>
        <p className="hint">{quickHint}</p>

        {activePlayer ? (
          <>
            <p className="detail-label">온</p>
            <div className="choice-row" role="group" aria-label="온">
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
            <p className="detail-label">펏</p>
            <div className="putt-stepper">
              <button className="text-button" type="button" onClick={() => changePutts(-1)} aria-label="퍼트 줄이기">−</button>
              <strong className={puttsAssumed ? 'putt-value assumed' : 'putt-value'}>{puttValue}</strong>
              <button className="text-button" type="button" onClick={() => changePutts(1)} aria-label="퍼트 늘리기">+</button>
            </div>
            <div className="choice-row putt-choices" role="group" aria-label="퍼트 1에서 4">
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
            {currentScore?.entryMode === 'on-putt' && currentScore.puttsAssumed === true ? <p className="assumed-note">기본 2펏입니다. 1–4를 누르면 굵게 바뀝니다.</p> : null}
            <div className="penalty-row">
              <button type="button" aria-pressed={(penalty?.ob ?? 0) > 0} onClick={() => session.updateHolePenalty(controller.holeNumber, activePlayer.id, 'ob', 1)}>OB</button>
              <button type="button" aria-pressed={(penalty?.hazard ?? 0) > 0} onClick={() => session.updateHolePenalty(controller.holeNumber, activePlayer.id, 'hazard', 1)}>해저드</button>
              <button type="button" onClick={() => { controller.updateHoleInOne(activePlayer.id); noteScore(1); }}>홀인원</button>
              <button type="button" className="danger" onClick={() => { controller.clearPlayerScore(activePlayer.id); setMoment(null); }}>지우기</button>
            </div>
            <p className="hint">OB·해저드는 타수에 더하지 않습니다. 누르면 이 홀 메모에 횟수가 늘고, 배지의 − 로 줄입니다.</p>
            {breakdown.badges.length || breakdown.summary ? (
              <div className="score-readout">
                {breakdown.badges.length ? (
                  <div className="penalty-badges">
                    {breakdown.badges.map((badge) => (
                      <span className="penalty-badge" key={badge}>
                        {badge}
                        <button
                          type="button"
                          aria-label={`${badge} 한 번 줄이기`}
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
              직접 타수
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
                placeholder="예: 7"
              />
            </label>
          </>
        ) : null}

        <button className="memo-button text-button" type="button" aria-expanded={memoOpen} onClick={() => setMemoState((current) => ({ hole: controller.holeNumber, open: current.hole === controller.holeNumber ? !current.open : true }))}>홀 메모</button>
        {memoOpen ? (
          <label className="memo-card">
            이 홀 메모
            <textarea value={controller.memoInputValue(controller.holeNumber)} onChange={(event) => controller.updateMemoDraft(controller.holeNumber, event.currentTarget.value)} placeholder="티샷, 세컨드, 퍼트" />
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
        <h2 id="review-title">라운드 리뷰</h2>
        <p className="hint">항목을 누르거나 가리키면 계산과 지난 라운드 평균을 보여 줍니다.</p>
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
                <p className="player-line"><span>{review.completedHoles}홀</span><b>{review.completedHoles ? relativeScoreLabel(review.totalRelative) : '—'}</b></p>
                {headline ? <p className="compare-line">{headline}</p> : <p className="compare-line">마친 라운드가 없으면 이번 기록만 보여 줍니다.</p>}
                <StatList
                  listId={`review-${review.playerId}`}
                  label={`${playerLabel} 기록`}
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
                    <h3>타수를 잃은 홀</h3>
                    <ul className="lost-list">{review.lostStrokeHoles.map((lost) => <li key={lost.holeNumber}>{lost.holeNumber}H {lost.label}</li>)}</ul>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
        {controller.roundView.memoHighlights.length ? (
          <div className="memo-highlights">
            <h3>메모</h3>
            <ul>{controller.roundView.memoHighlights.map((memo) => <li key={memo.holeNumber}><strong>{memo.holeNumber}H</strong> {memo.memo}</li>)}</ul>
          </div>
        ) : null}
      </section>

      <section className="history-card" aria-labelledby="history-title">
        <h2 id="history-title">지난 라운드</h2>
        {historySummary ? (
          <>
            <p>첫 번째 선수 기준 {historySummary.rounds}라운드. 평균 {historySummary.averageStrokes}타, 평균 {relativeScoreLabel(historySummary.averageRelative)}.</p>
            <StatList
              listId="history-average"
              label="지난 라운드 평균"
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
        ) : <p>마친 라운드가 없습니다.</p>}
        <button className="secondary-button" type="button" disabled={!hasScores} onClick={() => setConfirmKind('finish')}>이 라운드 마치기</button>
        <button className="secondary-button" type="button" disabled={session.history.length === 0} onClick={() => setConfirmKind('clear-history')}>지난 기록 전부 삭제</button>
      </section>

      <section className="export-card" aria-labelledby="export-title">
        <h2 id="export-title">스코어카드 내보내기</h2>
        <p>코스, 총타, 파 대비, 전반·후반, 홀별 흐름을 사진 한 장으로 만들어 카카오톡 등으로 내보냅니다.</p>
        <div className="export-actions">
          <button className="primary-button" type="button" onClick={handleExportPng}>스코어카드 내보내기</button>
          <button className="secondary-button" type="button" onClick={() => setConfirmKind('clear')}>지금 라운드 지우기</button>
        </div>
        {exportStatus ? <p className="status-text">{exportStatus}</p> : null}
        {exportPreview ? (
          <div className="export-preview" aria-label="스코어카드 이미지 미리보기">
            <img src={exportPreview.source} alt="내보낼 스코어카드 미리보기" />
            <p>카카오톡 인앱 브라우저에서 다운로드 파일이 안 보이면, 이미지를 길게 눌러 저장/공유하세요. 계속 안 되면 우측 상단 메뉴에서 Chrome 또는 Safari로 열어 다시 내보내면 안정적입니다.</p>
            <div className="export-actions">
              <button className="secondary-button" type="button" onClick={downloadExportPreview}>파일 다운로드</button>
              <button className="secondary-button" type="button" onClick={() => setExportPreview(null)}>미리보기 닫기</button>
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
              <button className="secondary-button" type="button" onClick={() => setConfirmKind(null)}>취소</button>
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
  return (
    <footer className="app-credit">
      <p>
        원작 <a href={attributionRepoUrl} target="_blank" rel="noreferrer noopener">han-ent</a>
        {blogUrl ? (
          <>
            <span aria-hidden="true">·</span>
            <a href={blogUrl} target="_blank" rel="noreferrer noopener">공식 블로그</a>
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
    const display = id === 'totalStrokes' ? `${formatStatValue(average, definition.unit)}타` : id === 'obCount' || id === 'hazardCount' ? `${formatStatValue(average, definition.unit)}회` : formatStatValue(average, definition.unit);
    return [{
      id,
      label: definition.label,
      display,
      formula: definition.formula,
      explanation: definition.explanation,
      note: `저장한 ${values.length}라운드 평균입니다. 이 항목이 없는 예전 기록은 빠집니다.`,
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
