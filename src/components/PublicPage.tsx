import type { PropsWithChildren } from "react";
import { Activity, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeading } from "@/components/PageHeading";
import { SeasonTabs } from "@/components/SeasonTabs";

interface PublicPageProps extends PropsWithChildren {
  title: string;
  description?: string;
}

export function PublicPage({ title, description, children }: PublicPageProps) {
  return (
    <main className="page page--public">
      <div className="container">
        <nav className="public-topbar" style={{ justifyContent: "space-between" }}>
          <Link className="button button--ghost" to="/"><ArrowLeft size={16} /> Teams</Link>
          <Link className="brand" to="/"><span className="brand-mark"><Activity size={19} /></span><span>Hou Stand</span></Link>
        </nav>
        <PageHeading description={description}>{title}</PageHeading>
        <SeasonTabs />
        {children}
      </div>
    </main>
  );
}
