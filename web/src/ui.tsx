import { useState, type ReactNode } from "react";
import { STATUS_LABEL, type Status } from "./api";

export function Page({ title, hint, actions, children }: { title: string; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {hint && <p>{hint}</p>}
        </div>
        {actions}
      </header>
      {children}
    </>
  );
}

/** Runs an action and says what happened, in one live region. */
export function useAction() {
  const [notice, setNotice] = useState<{ text: string; failed?: boolean }>();
  async function run(action: () => Promise<string | void>) {
    setNotice(undefined);
    try {
      const text = await action();
      if (text) setNotice({ text });
    } catch (error) {
      setNotice({ text: (error as Error).message, failed: true });
    }
  }
  const message = (
    <div role="status" className={notice ? (notice.failed ? "notice failed" : "notice") : "sr-only"}>
      {notice?.text}
    </div>
  );
  return { run, message };
}

export function State({ loading, error, empty, children }: { loading: boolean; error: string; empty?: ReactNode; children?: ReactNode }) {
  if (error) return <p className="notice failed">{error}</p>;
  if (loading) return <p className="muted">Loading…</p>;
  return <>{empty ?? children}</>;
}

export const Badge = ({ status }: { status: Status }) => <span className={`badge ${status}`}>{STATUS_LABEL[status]}</span>;
