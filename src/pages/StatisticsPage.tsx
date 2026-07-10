import { TeamPage } from "@/components/TeamPage";
import { PageState } from "@/components/ui/PageState";
import { AnalyticsGraph } from "@/features/analytics/AnalyticsGraph";
import { graphsForPlacement } from "@/features/analytics/registry";
import { useTeamAnalytics } from "@/features/analytics/useTeamAnalytics";

export function StatisticsPage() {
  const { context, visibility, isLoading, isError } = useTeamAnalytics();
  const overrides = new Map(visibility.map((row) => [row.graph_key, { placement: row.placement, sortOrder: row.sort_order }]));
  const graphs = graphsForPlacement("statistics", overrides);

  if (isLoading) return <TeamPage title="Statistieken"><PageState type="loading" /></TeamPage>;
  if (isError || !context) return <TeamPage title="Statistieken"><PageState type="error">De statistieken konden niet volledig worden geladen.</PageState></TeamPage>;

  return (
    <TeamPage title="Statistieken" description="Analyse van wedstrijdresultaten, sets, scenario's en tegenstandersterkte.">
      {graphs.length === 0 ? (
        <PageState type="empty">Er zijn voor dit team geen grafieken onder Statistieken geplaatst.</PageState>
      ) : (
        <div className="section-stack">
          {graphs.map((graph) => <AnalyticsGraph key={graph.key} graphKey={graph.key} context={context} />)}
        </div>
      )}
    </TeamPage>
  );
}
