import type { PropsWithChildren, ReactNode } from "react";

interface PageHeadingProps extends PropsWithChildren {
  eyebrow?: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeading({ eyebrow, children, description, actions }: PageHeadingProps) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{children}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-heading__actions">{actions}</div> : null}
    </header>
  );
}
