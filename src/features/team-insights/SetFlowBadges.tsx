import type { SetFlowResult } from "@/features/team-insights/matchMetrics";

interface SetFlowBadgesProps {
  flow: SetFlowResult[];
}

export function SetFlowBadges({ flow }: SetFlowBadgesProps) {
  if (!flow.length) return <span className="muted">–</span>;
  return (
    <span className="set-flow" aria-label={`Setverloop ${flow.join(", ")}`}>
      {flow.map((result, index) => (
        <span key={`${index}-${result}`} className={`set-flow__badge set-flow__badge--${result.toLowerCase()}`} aria-hidden="true">
          {result}
        </span>
      ))}
    </span>
  );
}
