import { GraphCard } from "@/features/analytics/GraphCard";

interface EmptyGraphCardProps {
  title: string;
  description: string;
}

export function EmptyGraphCard({ title, description }: EmptyGraphCardProps) {
  return (
    <GraphCard title={title} description={description}>
      <p className="muted">Nog te weinig wedstrijd- of opstellingsdata om deze analyse te tonen.</p>
    </GraphCard>
  );
}
