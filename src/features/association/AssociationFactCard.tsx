import type { LucideIcon } from "lucide-react";

interface AssociationFactCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  description?: string;
}

export function AssociationFactCard({ icon: Icon, label, value, description }: AssociationFactCardProps) {
  return (
    <article className="glass-card association-fact-card">
      <div className="association-fact-card__label">
        <span>{label}</span>
        <Icon size={17} aria-hidden="true" />
      </div>
      <strong>{value}</strong>
      {description ? <p>{description}</p> : null}
    </article>
  );
}
