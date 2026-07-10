import { AlertTriangle, Database, Inbox } from "lucide-react";

interface PageStateProps {
  type: "loading" | "empty" | "error" | "config";
  title?: string;
  children?: string;
}

const defaults = {
  loading: ["Laden…", "De gegevens worden opgehaald."],
  empty: ["Nog geen gegevens", "Er is hier op dit moment niets om te tonen."],
  error: ["Laden mislukt", "Probeer het over een moment opnieuw."],
  config: ["Configuratie volgt", "De nieuwe databaseverbinding wordt voorbereid."],
} as const;

export function PageState({ type, title, children }: PageStateProps) {
  const [defaultTitle, defaultBody] = defaults[type];

  return (
    <div className={`${type}-state`} role={type === "error" ? "alert" : "status"}>
      <div className="state-content">
        {type === "loading" ? <div className="spinner" aria-hidden="true" /> : null}
        {type === "empty" ? <Inbox aria-hidden="true" /> : null}
        {type === "error" ? <AlertTriangle aria-hidden="true" /> : null}
        {type === "config" ? <Database aria-hidden="true" /> : null}
        <h2>{title ?? defaultTitle}</h2>
        <p>{children ?? defaultBody}</p>
      </div>
    </div>
  );
}
