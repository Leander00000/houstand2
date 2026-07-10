import type { PropsWithChildren, ReactNode } from "react";
import { PageHeading } from "@/components/PageHeading";
import { SeasonTabs } from "@/components/SeasonTabs";

interface TeamPageProps extends PropsWithChildren {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
  showSeasonTabs?: boolean;
}

export function TeamPage({
  title,
  description,
  eyebrow,
  actions,
  showSeasonTabs = true,
  children,
}: TeamPageProps) {
  return (
    <main className="page">
      <div className="container">
        <PageHeading eyebrow={eyebrow} description={description} actions={actions}>{title}</PageHeading>
        {showSeasonTabs ? <SeasonTabs /> : null}
        {children}
      </div>
    </main>
  );
}
