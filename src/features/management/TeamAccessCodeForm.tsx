import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { requireSupabase } from "@/lib/supabase";

interface TeamAccessCodeFormProps {
  teamId: string;
  disabled?: boolean;
  requireCurrent?: boolean;
  compact?: boolean;
  onSaved?: () => void;
}

export function TeamAccessCodeForm({
  teamId,
  disabled = false,
  requireCurrent = true,
  compact = false,
  onSaved,
}: TeamAccessCodeFormProps) {
  const [currentCode, setCurrentCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const updateCode = useMutation({
    mutationFn: async () => {
      const trimmed = newCode.trim();
      if (trimmed.length < 4) throw new Error("De nieuwe teamcode moet minstens vier tekens hebben.");
      if (requireCurrent && !currentCode.trim()) throw new Error("Vul de huidige teamcode in.");
      const { data, error } = await requireSupabase().functions.invoke("verify-team-code", {
        body: {
          action: "update",
          teamId,
          team_id: teamId,
          code: currentCode.trim() || undefined,
          newCode: trimmed,
        },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error ?? "De teamcode kon niet worden bijgewerkt.");
    },
    onSuccess: () => {
      toast.success("Teamcode bijgewerkt.");
      setCurrentCode("");
      setNewCode("");
      onSaved?.();
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateCode.mutate();
  };

  const content = (
    <form onSubmit={submit} className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", alignItems: "end" }}>
      {requireCurrent ? (
        <label htmlFor={`current-team-code-${teamId}`}>
          <span className="label">Huidige teamcode</span>
          <input
            id={`current-team-code-${teamId}`}
            className="input"
            type="password"
            autoComplete="current-password"
            disabled={disabled || updateCode.isPending}
            value={currentCode}
            onChange={(event) => setCurrentCode(event.target.value)}
          />
        </label>
      ) : null}
      <label htmlFor={`new-team-code-${teamId}`}>
        <span className="label">Nieuwe teamcode</span>
        <input
          id={`new-team-code-${teamId}`}
          className="input"
          type="password"
          autoComplete="new-password"
          minLength={4}
          required
          disabled={disabled || updateCode.isPending}
          value={newCode}
          onChange={(event) => setNewCode(event.target.value)}
          placeholder="Minstens 4 tekens"
        />
      </label>
      <Button type="submit" disabled={disabled || updateCode.isPending || newCode.trim().length < 4 || (requireCurrent && !currentCode.trim())}>
        <KeyRound size={17} aria-hidden="true" />
        {updateCode.isPending ? "Opslaan…" : requireCurrent ? "Code wijzigen" : "Nieuwe code instellen"}
      </Button>
    </form>
  );

  if (compact) return content;

  return (
    <Card>
      <CardHeader description="De code wordt veilig opgeslagen en is nergens terug te lezen.">
        Teamcode wijzigen
      </CardHeader>
      {content}
    </Card>
  );
}
