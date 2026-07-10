import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

interface MetricCardProps {
  label: string;
  value: ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
}

export function MetricCard({ label, value, tone = "default" }: MetricCardProps) {
  return (
    <article className={cx("glass-card", "metric-card", tone !== "default" && `metric-card--${tone}`)}>
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
    </article>
  );
}
