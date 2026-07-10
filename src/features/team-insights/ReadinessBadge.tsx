import { AlertTriangle, Check, CircleHelp } from "lucide-react";
import { readinessLabel, type ReadinessStatus } from "@/features/team-insights/readiness";

interface ReadinessBadgeProps {
  status: ReadinessStatus;
}

export function ReadinessBadge({ status }: ReadinessBadgeProps) {
  const Icon = status === "ready" ? Check : status === "possible" ? CircleHelp : AlertTriangle;
  return (
    <span className={`readiness-badge readiness-badge--${status}`}>
      <Icon aria-hidden="true" size={14} />
      {readinessLabel(status)}
    </span>
  );
}
