import type { HTMLAttributes } from "react";
import { cx } from "@/lib/cx";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "default" | "active" | "archived" | "planning" | "win" | "draw" | "loss";
}

export function Badge({ className, tone = "default", ...props }: BadgeProps) {
  return <span className={cx("badge", tone !== "default" && `badge--${tone}`, className)} {...props} />;
}
