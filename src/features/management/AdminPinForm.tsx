import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { requireSupabase } from "@/lib/supabase";

export function AdminPinForm() {
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const mutation = useMutation({
    mutationFn: async () => {
      if (!currentPin.trim()) throw new Error("Vul de huidige pincode in.");
      if (newPin.trim().length < 4) throw new Error("De nieuwe pincode moet minstens vier tekens hebben.");
      if (newPin !== confirmation) throw new Error("De nieuwe pincodes zijn niet gelijk.");
      const { data, error } = await requireSupabase().functions.invoke("verify-admin-code", {
        body: {
          action: "update",
          pin: currentPin.trim(),
          code: currentPin.trim(),
          newPin: newPin.trim(),
          newCode: newPin.trim(),
        },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error ?? "De pincode kon niet worden bijgewerkt.");
    },
    onSuccess: () => {
      toast.success("Admin-pincode bijgewerkt.");
      setCurrentPin("");
      setNewPin("");
      setConfirmation("");
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    mutation.mutate();
  };

  return (
    <Card style={{ maxWidth: 620 }}>
      <CardHeader description="De pincode wordt gehasht opgeslagen en is nergens terug te lezen.">
        Admin-pincode wijzigen
      </CardHeader>
      <form className="section-stack" onSubmit={submit}>
        <label htmlFor="admin-current-pin">
          <span className="label">Huidige pincode</span>
          <input id="admin-current-pin" className="input" type="password" autoComplete="current-password" value={currentPin} onChange={(event) => setCurrentPin(event.target.value)} />
        </label>
        <label htmlFor="admin-new-pin">
          <span className="label">Nieuwe pincode</span>
          <input id="admin-new-pin" className="input" type="password" autoComplete="new-password" minLength={4} value={newPin} onChange={(event) => setNewPin(event.target.value)} placeholder="Minstens 4 tekens" />
        </label>
        <label htmlFor="admin-confirm-pin">
          <span className="label">Nieuwe pincode herhalen</span>
          <input id="admin-confirm-pin" className="input" type="password" autoComplete="new-password" minLength={4} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        </label>
        <Button type="submit" disabled={mutation.isPending || !currentPin.trim() || newPin.trim().length < 4 || newPin !== confirmation}>
          <KeyRound size={17} aria-hidden="true" /> {mutation.isPending ? "Opslaan…" : "Pincode bijwerken"}
        </Button>
      </form>
    </Card>
  );
}
