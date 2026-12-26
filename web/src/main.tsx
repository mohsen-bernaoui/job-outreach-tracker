import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";
import { api, type Me } from "./api";
import SignIn from "./SignIn";
import Overview from "./pages/Overview";
import Companies from "./pages/Companies";
import Templates from "./pages/Templates";
import Campaigns from "./pages/Campaigns";
import Settings from "./pages/Settings";
import "./styles.css";

const PAGES = [
  ["/", "Overview", Overview],
  ["/companies", "Companies", Companies],
  ["/templates", "Templates", Templates],
  ["/campaigns", "Campaigns", Campaigns],
  ["/settings", "Settings", Settings],
] as const;

function App() {
  const [me, setMe] = useState<Me | null>();
  const load = () => fetch("/api/me").then(async (r) => setMe(r.ok ? await r.json() : null), () => setMe(null));
  useEffect(() => void load(), []);

  if (me === undefined) return null;
  if (!me) return <SignIn onSignedIn={load} />;
  return (
    <div className="shell">
      <a href="#main" className="skip">Skip to content</a>
      <aside>
        <p className="brand">Outreach tracker</p>
        <nav aria-label="Main">
          {PAGES.map(([path, label]) => <NavLink key={path} to={path} end>{label}</NavLink>)}
        </nav>
        <div className="who">
          <span title={me.email}>{me.email}</span>
          <button className="link" onClick={async () => { await api("POST", "/auth/logout"); setMe(null); }}>Sign out</button>
        </div>
      </aside>
      <main id="main">
        <Routes>
          {PAGES.map(([path, , Component]) => <Route key={path} path={path} element={<Component />} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
