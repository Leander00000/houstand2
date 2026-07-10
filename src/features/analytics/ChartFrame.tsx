import type { PropsWithChildren } from "react";

interface ChartFrameProps extends PropsWithChildren {
  label: string;
  minWidth?: number;
  height?: number;
}

export function ChartFrame({ label, minWidth = 500, height = 280, children }: ChartFrameProps) {
  return (
    <div className="table-shell" role="img" aria-label={label}>
      <div style={{ minWidth, height, padding: "12px 8px 4px" }}>{children}</div>
    </div>
  );
}
