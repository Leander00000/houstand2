import type { HTMLAttributes, PropsWithChildren, ReactNode } from "react";
import { cx } from "@/lib/cx";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <section className={cx("card", className)} {...props} />;
}

interface CardHeaderProps extends PropsWithChildren {
  description?: string;
  action?: ReactNode;
}

export function CardHeader({ children, description, action }: CardHeaderProps) {
  return (
    <header className="card-header">
      <div>
        <h2 className="card-title">{children}</h2>
        {description ? <p className="card-description">{description}</p> : null}
      </div>
      {action}
    </header>
  );
}
