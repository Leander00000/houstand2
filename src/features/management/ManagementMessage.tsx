import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

interface ManagementMessageProps {
  tone?: "info" | "success" | "warning";
  children: string;
}

export function ManagementMessage({ tone = "info", children }: ManagementMessageProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "warning" ? AlertTriangle : Info;
  const color = tone === "success" ? "#86efac" : tone === "warning" ? "#fcd34d" : "#bae6fd";

  return (
    <p
      role={tone === "warning" ? "alert" : "status"}
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        margin: "12px 0 0",
        color,
        fontSize: "0.86rem",
      }}
    >
      <Icon size={17} aria-hidden="true" style={{ flex: "0 0 auto", marginTop: 1 }} />
      <span>{children}</span>
    </p>
  );
}
