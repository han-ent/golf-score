import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FocusEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';

import { scorecardPlayerCountOptions, type ScorecardRound } from './domain/scorecard';
import { fill, messages, pick } from './i18n';
import { isRoundSetupDraftDirty, resizeSetupNames, setupDropsScoredPlayers, type RoundSetupDraft } from './roundSetup';
import { placeFieldAboveFooter, syncSheetFooterHeight, viewportIsKeyboardOccluded } from './sheetKeyboard';

type RoundSetupSheetProps = {
  readonly round: ScorecardRound;
  readonly draft: RoundSetupDraft;
  readonly onDraft: (draft: RoundSetupDraft) => void;
  readonly onSave: (draft: RoundSetupDraft) => void;
  readonly onClose: (draft: RoundSetupDraft) => void;
  readonly onNewRound: () => void;
};

export function RoundSetupSheet({ round, draft, onDraft, onSave, onClose, onNewRound }: RoundSetupSheetProps) {
  const dirty = isRoundSetupDraftDirty(draft, round);
  const dropsScores = setupDropsScoredPlayers(draft, round);
  const formRef = useRef<HTMLFormElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const playerCountRef = useRef(draft.playerCount);
  const onDraftRef = useRef(onDraft);
  const [initial] = useState(draft);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const commit = useCallback((next: RoundSetupDraft) => {
    onDraftRef.current(next);
  }, []);

  useEffect(() => {
    onDraftRef.current = onDraft;
  }, [onDraft]);

  useEffect(() => {
    const sync = () => {
      const sheet = sheetRef.current;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const occluded = viewportIsKeyboardOccluded(window.innerHeight, viewportHeight);
      const active = document.activeElement;
      const inside = active instanceof Node && Boolean(sheet?.contains(active));
      setKeyboardOpen(occluded && inside);
      if (occluded && inside && active instanceof HTMLElement && sheet?.classList.contains('keyboard-open')) {
        placeFieldAboveFooter(active);
      }
    };
    const onFocusOut = () => {
      window.setTimeout(sync, 0);
    };
    const sheet = sheetRef.current;
    const scroller = sheet?.querySelector('.sheet-body');
    const onSheetScroll = () => {
      sheet?.querySelector('.sheet-header')?.classList.toggle('scrolled', (scroller?.scrollTop ?? 0) > 0);
    };
    sync();
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', onFocusOut);
    scroller?.addEventListener('scroll', onSheetScroll, { passive: true });
    return () => {
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);
      document.removeEventListener('focusin', sync);
      document.removeEventListener('focusout', onFocusOut);
      scroller?.removeEventListener('scroll', onSheetScroll);
    };
  }, []);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    syncSheetFooterHeight(sheet);
    if (!keyboardOpen) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement) placeFieldAboveFooter(active);
  }, [keyboardOpen]);

  function readDraft(): RoundSetupDraft {
    return draftFromForm(formRef.current, playerCountRef.current, initial);
  }

  const sheet = (
    <div className="sheet-backdrop">
      <div ref={sheetRef} className={keyboardOpen ? 'sheet setup-sheet keyboard-open' : 'sheet setup-sheet'} role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="sheet-header">
          <h2 id="settings-title">{messages().setup.title}</h2>
        </div>
        <div className="sheet-body">
          <SetupFields
            initial={initial}
            formRef={formRef}
            playerCountRef={playerCountRef}
            onCommit={commit}
          />
          {dropsScores ? <p className="save-state dirty">{messages().setup.dropScores}</p> : null}
        </div>
        <div className="sheet-actions">
          {keyboardOpen ? null : (
            <p className={dirty ? 'save-state dirty' : 'save-state'} role="status">
              {dirty ? messages().setup.dirty : messages().setup.clean}
            </p>
          )}
          <button className={dirty ? 'primary-button' : 'primary-button is-disabled'} type="button" aria-disabled={!dirty} onClick={() => onSave(readDraft())}>{messages().setup.save}</button>
          {keyboardOpen ? null : (
            <>
              <button className="secondary-button" type="button" onClick={onNewRound}>{messages().setup.newRound}</button>
              <button className="secondary-button" type="button" onClick={() => onClose(readDraft())}>{dirty ? messages().setup.discard : messages().setup.close}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? sheet : createPortal(sheet, document.body);
}

const SetupFields = memo(function SetupFields({
  initial,
  formRef,
  playerCountRef,
  onCommit,
}: {
  readonly initial: RoundSetupDraft;
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly playerCountRef: RefObject<number>;
  readonly onCommit: (draft: RoundSetupDraft) => void;
}) {
  const composing = useRef(false);
  const [playerCount, setPlayerCount] = useState(initial.playerCount);
  const [names, setNames] = useState(initial.names);

  function publish(nextCount = playerCount) {
    if (composing.current) return;
    onCommit(draftFromForm(formRef.current, nextCount, { ...initial, names }));
  }

  return (
    <form className="setup-fields" ref={formRef} onSubmit={(event) => event.preventDefault()}>
      <div className="field-grid">
        <label className="field-card">
          {messages().setup.roundName}
          <input name="roundName" defaultValue={initial.roundName} placeholder={messages().setup.roundPlaceholder} onFocus={revealField} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; publish(); }} onChange={(event) => commitIfReady(event, composing, () => publish())} />
        </label>
        <label className="field-card">
          {messages().setup.courseName}
          <input name="courseName" defaultValue={initial.courseName} placeholder={messages().setup.coursePlaceholder} onFocus={revealField} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; publish(); }} onChange={(event) => commitIfReady(event, composing, () => publish())} />
        </label>
        <label className="field-card">
          {messages().setup.holeCount}
          <input name="holeCount" inputMode="numeric" defaultValue={initial.holeCount} onFocus={revealField} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; publish(); }} onChange={(event) => commitIfReady(event, composing, () => publish())} />
        </label>
        <div className="field-card">
          <span>{messages().setup.playerCount}</span>
          <div className="segmented-control" role="radiogroup" aria-label={messages().setup.playerCountGroup}>
            {scorecardPlayerCountOptions.map((count) => (
              <button
                className="segment"
                key={count}
                type="button"
                role="radio"
                aria-checked={playerCount === count}
                aria-label={fill(pick(count, messages().setup.playerCountAria), { n: count })}
                onClick={() => {
                  composing.current = false;
                  const snapshot = draftFromForm(formRef.current, playerCount, { ...initial, names });
                  setNames(snapshot.names);
                  playerCountRef.current = count;
                  setPlayerCount(count);
                  onCommit({ ...snapshot, playerCount: count, names: resizeSetupNames(snapshot.names, count) });
                }}
              >
                {fill(messages().setup.playerCountButton, { n: count })}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="player-editor">
        {Array.from({ length: playerCount }, (_, index) => (
          <label className="field-card" key={`setup-player-${index}`}>
            {fill(messages().setup.playerField, { n: index + 1 })}
            <input
              name={`name-${index}`}
              defaultValue={names[index] ?? ''}
              placeholder={fill(messages().setup.playerField, { n: index + 1 })}
              onFocus={revealField}
              onCompositionStart={() => { composing.current = true; }}
              onCompositionEnd={() => { composing.current = false; publish(); }}
              onChange={(event) => commitIfReady(event, composing, () => publish())}
            />
          </label>
        ))}
      </div>
    </form>
  );
});

function draftFromForm(form: HTMLFormElement | null, playerCount: number, fallback: RoundSetupDraft): RoundSetupDraft {
  if (!form) {
    return { ...fallback, playerCount, names: resizeSetupNames(fallback.names, playerCount) };
  }
  const data = new FormData(form);
  const remembered = fallback.names.slice();
  for (let index = 0; index < playerCount; index += 1) {
    const value = data.get(`name-${index}`);
    if (typeof value === 'string') remembered[index] = value;
    else if (remembered[index] === undefined) remembered[index] = '';
  }
  return {
    roundName: String(data.get('roundName') ?? fallback.roundName),
    courseName: String(data.get('courseName') ?? fallback.courseName),
    holeCount: String(data.get('holeCount') ?? fallback.holeCount),
    playerCount,
    names: resizeSetupNames(remembered, playerCount),
  };
}

function commitIfReady(event: ChangeEvent<HTMLInputElement>, composing: RefObject<boolean>, publish: () => void) {
  const native = event.nativeEvent;
  if (composing.current || ('isComposing' in native && Boolean(native.isComposing))) return;
  publish();
}

function revealField(event: FocusEvent<HTMLInputElement>) {
  placeFieldAboveFooter(event.currentTarget);
}
