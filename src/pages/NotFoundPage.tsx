import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { PageState } from "@/components/ui/PageState";

export function NotFoundPage() {
  return (
    <main className="auth-page">
      <div style={{ width: "min(100%, 620px)" }}>
        <PageState type="empty" title="Pagina niet gevonden">Deze pagina bestaat niet of is verplaatst.</PageState>
        <Link className="button button--primary" style={{ margin: "16px auto 0", display: "flex", width: "fit-content" }} to="/"><ArrowLeft size={16} /> Terug naar teams</Link>
      </div>
    </main>
  );
}
