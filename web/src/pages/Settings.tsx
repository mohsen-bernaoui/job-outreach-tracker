import type { FormEvent } from "react";
import { api, upload, useLoad, type Me } from "../api";
import { Page, State, useAction } from "../ui";

export default function Settings() {
  const { data, error, reload } = useLoad<Me>("/me");
  const { run, message } = useAction();
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await api("PATCH", "/me", values);
      await reload();
      return "Settings saved.";
    });
  };
  const attach = (file: File) =>
    run(async () => {
      await api("PUT", "/me/resume", upload(file));
      await reload();
      return "Resume attached.";
    });

  return (
    <Page title="Settings" hint={data ? `Messages are sent as ${data.email}.` : undefined}>
      {message}
      <State loading={!data} error={error}>
        {data && (
          <div className="split">
            <form onSubmit={save} className="card">
              <h2>Sending</h2>
              <label>Your name<input name="senderName" defaultValue={data.senderName} maxLength={80} /></label>
              <label>Messages per day<input name="dailyLimit" type="number" min={1} max={100} defaultValue={data.dailyLimit} required /></label>
              <button className="primary">Save settings</button>
            </form>
            <section className="card">
              <h2>Resume</h2>
              <p>{data.resume ?? "No file attached."}</p>
              <label className="button">
                {data.resume ? "Replace PDF" : "Attach PDF"}
                <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void attach(f); e.target.value = ""; }} />
              </label>
              <p className="muted">PDF, 2 MB at most. It is attached to every message.</p>
            </section>
          </div>
        )}
      </State>
    </Page>
  );
}
