import { LabGraph } from "@/features/analytics/LabGraph";
import { ANALYTICS_GRAPHS, type AnalyticsGraphKey } from "@/features/analytics/registry";
import { StatisticsGraph } from "@/features/analytics/StatisticsGraph";
import type { AnalyticsContext } from "@/features/analytics/types";

interface AnalyticsGraphProps {
  graphKey: AnalyticsGraphKey;
  context: AnalyticsContext;
}

export function AnalyticsGraph({ graphKey, context }: AnalyticsGraphProps) {
  const definition = ANALYTICS_GRAPHS.find((graph) => graph.key === graphKey);
  return definition?.group === "statistics"
    ? <StatisticsGraph graphKey={graphKey} context={context} />
    : <LabGraph graphKey={graphKey} context={context} />;
}
