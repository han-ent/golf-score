import { relativeScoreLabel } from './domain/scorecard';
import { messages } from './i18n';
import {
  buildScoreFlow,
  flowPipLabel,
  flowTotalText,
  scoreFlowChartHeight,
  scoreFlowChartWidth,
  scoreFlowGeometry,
  scoreFlowLabel,
  scoreFlowTotal,
  type ScoreFlowPoint,
} from './scoreFlow';

type ScoreFlowProps = {
  readonly holes: Parameters<typeof buildScoreFlow>[0];
  readonly playerId: string;
  readonly selectedHole: number;
  readonly onSelectHole: (holeNumber: number) => void;
};

export function ScoreFlow({ holes, playerId, selectedHole, onSelectHole }: ScoreFlowProps) {
  const points = buildScoreFlow(holes, playerId);
  const geometry = scoreFlowGeometry(points);
  const columns = points.length > 9 ? 9 : Math.max(points.length, 1);
  const rows = points.length > 9 ? [points.slice(0, 9), points.slice(9)] : [points];

  return (
    <section className="score-flow" aria-label={scoreFlowLabel(points)}>
      <div className="score-flow-head">
        <p className="score-flow-label">{messages().flow.label}</p>
        <strong className="score-flow-total">{flowTotalText(scoreFlowTotal(points))}</strong>
      </div>
      <svg
        className="flow-chart"
        viewBox={`0 0 ${scoreFlowChartWidth} ${scoreFlowChartHeight}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line className="flow-zero" x1="2" y1={geometry.zeroY} x2={scoreFlowChartWidth - 2} y2={geometry.zeroY} />
        {geometry.paths.map((path, index) => <path className="flow-line" key={`${index}-${path}`} d={path} />)}
      </svg>
      {rows.map((row) => (
        <ol className="flow-strip" key={row[0]?.holeNumber ?? 'row'} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {row.map((point) => (
            <li key={point.holeNumber}>
              <FlowPip point={point} selected={point.holeNumber === selectedHole} onSelectHole={onSelectHole} />
            </li>
          ))}
        </ol>
      ))}
    </section>
  );
}

function FlowPip({
  point,
  selected,
  onSelectHole,
}: {
  readonly point: ScoreFlowPoint;
  readonly selected: boolean;
  readonly onSelectHole: (holeNumber: number) => void;
}) {
  return (
    <button
      className={selected ? 'flow-pip is-current' : 'flow-pip'}
      type="button"
      data-tone={point.tone}
      aria-current={selected ? 'true' : undefined}
      aria-label={flowPipLabel(point)}
      onClick={() => onSelectHole(point.holeNumber)}
    >
      <span className="flow-hole">{point.holeNumber}</span>
      <span className="flow-mark">{point.relative === null ? '·' : relativeScoreLabel(point.relative)}</span>
    </button>
  );
}
