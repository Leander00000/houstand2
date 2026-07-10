import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Shield } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { role, verifyAdmin } = useAuth();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (role === "admin") navigate("/admin", { replace: true });
  }, [navigate, role]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await verifyAdmin(pin.trim());
      navigate("/admin", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Inloggen mislukt.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <Link className="button button--ghost" style={{ position: "fixed", top: 18, left: 18 }} to="/"><ArrowLeft size={16} /> Terug</Link>
      <section className="glass-card auth-card">
        <header className="auth-heading">
          <span className="brand-mark" aria-hidden="true"><Shield size={26} /></span>
          <h1>Admin</h1>
          <p>Voer je admin-pincode in</p>
        </header>
        <form onSubmit={submit}>
          <label className="label" htmlFor="admin-pin">Pincode</label>
          <input id="admin-pin" className="input mono" type="password" inputMode="numeric" autoComplete="current-password" autoFocus value={pin} onChange={(event) => setPin(event.target.value)} required />
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <Button type="submit" style={{ width: "100%", marginTop: 18 }} disabled={submitting || !pin.trim()}>{submitting ? "Controleren…" : "Inloggen"}</Button>
        </form>
      </section>
    </main>
  );
}
