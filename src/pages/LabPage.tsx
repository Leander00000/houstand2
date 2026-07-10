import { FlaskConical } from "lucide-react";
import { TeamPage } from "@/components/TeamPage";
import { PageState } from "@/components/ui/PageState";
import { AnalyticsGraph } from "@/features/analytics/AnalyticsGraph";
import { graphsForPlacement } from "@/features/analytics/registry";
import { useTeamAnalytics } from "@/features/analytics/useTeamAnalytics";

export function LabPage() {
  const { context, visibility, isLoading, isError } = useTeamAnalytics();
  const overrides = new Map(visibility.map((row) => [row.graph_key, { placement: row.placement, sortOrder: row.sort_order }]));
  const graphs = graphsForPlacement("lab", overrides);

  if (isLoading) return <TeamPage title="Experiment Lab"><PageState type="loading" /></TeamPage>;
  if (isError || !context) return <TeamPage title="Experiment Lab"><PageState type="error">De Lab-analyses konden niet volledig worden geladen.</PageState></TeamPage>;

  return (
    <TeamPage
      title="Experiment Lab"
      eyebrow="Experimenteel"
      description="Verdiepende analyses van rollen, opstellingen, speelpatronen en voorspellingen."
      actions={<span className="brand-mark" aria-hidden="true"><FlaskConical size={20} /></span>}
    >
      {context.teamMatches.length === 0 ? (
        <PageState type="empty">Geen wedstrijden gevonden voor dit team en seizoen.</PageState>
      ) : graphs.length === 0 ? (
        <PageState type="empty">Er zijn voor dit team geen grafieken onder Lab geplaatst.</PageState>
      ) : (
        <div className="section-stack">
          {graphs.map((graph) => <AnalyticsGraph key={graph.key} graphKey={graph.key} context={context} />)}
        </div>
      )}
    </TeamPage>
  );
}
