import { useEffect, useRef, useState } from "react";
import { Activity, LogOut, Menu, X } from "lucide-react";
import { NavLink, Outlet, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useTeam } from "@/data/queries";
import { useAuth } from "@/hooks/useAuth";
import { useSeason } from "@/hooks/useSeason";

const links = [
  ["dashboard", "Dashboard"],
  ["stand", "Stand"],
  ["wedstrijden", "Wedstrijden"],
  ["statistieken", "Statistieken"],
  ["tegenstanders", "Tegenstanders"],
  ["voorspeller", "Voorspeller"],
  ["spelers", "Spelers"],
  ["aanwezigheid", "Aanwezigheid"],
  ["experiment", "Lab"],
  ["beheer", "Beheer"],
] as const;

export function AppShell() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!mobileOpen || !mobileMenuRef.current) return;
    const menu = mobileMenuRef.current;
    const menuButton = menuButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusable = () => [...menu.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )];
    focusable()[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = focusable();
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      menuButton?.focus();
    };
  }, [mobileOpen]);

  useEffect(() => {
    const desktopViewport = window.matchMedia("(min-width: 1081px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    desktopViewport.addEventListener("change", closeOnDesktop);
    return () => desktopViewport.removeEventListener("change", closeOnDesktop);
  }, []);

  const switchTeam = async () => {
    await logout();
    navigate("/");
  };

  const navItems = links.map(([path, label]) => (
    <NavLink
      key={path}
      to={`/team/${teamId}/${path}`}
      className="nav-link"
      onClick={() => setMobileOpen(false)}
    >
      {label}
    </NavLink>
  ));

  return (
    <>
      <header className="app-nav">
        <div className="container app-nav__inner">
          <NavLink to={`/team/${teamId}/dashboard`} className="brand" aria-label="Naar dashboard">
            <span className="brand-mark" aria-hidden="true"><Activity size={20} /></span>
            <span className="brand-name">{teamQuery.data?.name ?? "Hou Stand"}</span>
          </NavLink>

          <nav className="desktop-nav" aria-label="Teamnavigatie">
            {navItems}
          </nav>

          <div className="desktop-nav">
            <Button variant="ghost" size="small" onClick={switchTeam}>
              <LogOut size={16} aria-hidden="true" /> Wissel team
            </Button>
          </div>

          <Button
            ref={menuButtonRef}
            variant="ghost"
            size="icon"
            className="mobile-menu-button"
            aria-label={mobileOpen ? "Sluit menu" : "Open menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-team-menu"
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </Button>
        </div>
      </header>

      {mobileOpen ? (
        <nav ref={mobileMenuRef} id="mobile-team-menu" className="mobile-menu" aria-label="Mobiele teamnavigatie">
          <div className="mobile-menu__links">{navItems}</div>
          <div className="mobile-menu__footer">
            <Button variant="ghost" onClick={switchTeam}>
              <LogOut size={18} aria-hidden="true" /> Wissel team
            </Button>
          </div>
        </nav>
      ) : null}

      <div inert={mobileOpen ? true : undefined} aria-hidden={mobileOpen ? true : undefined}>
        <Outlet />
      </div>
    </>
  );
}
