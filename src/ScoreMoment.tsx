import { scoreMomentLabel, type ScoreMomentKind } from './scoreMoment';

export function ScoreMoment({ kind }: { readonly kind: ScoreMomentKind }) {
  return (
    <p className={`score-moment score-moment-${kind}`} role="status" data-score-moment={kind}>
      {scoreMomentLabel(kind)}
    </p>
  );
}
