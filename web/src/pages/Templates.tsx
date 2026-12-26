import { useState, type FormEvent } from "react";
import { api, useLoad, type Me, type Template } from "../api";
import { Page, State, useAction } from "../ui";

const BLANK = { _id: "", name: "", subject: "", body: "" };
const SAMPLE: Record<string, string> = { company: "Northwind Labs", city: "Tunis", position: "Java developer" };

export default function Templates() {
  const templates = useLoad<Template[]>("/templates");
  const me = useLoad<Me>("/me");
  const [draft, setDraft] = useState<Template>();
  const { run, message } = useAction();
  const current = draft ?? templates.data?.[0] ?? BLANK;
  const edit = (field: keyof Template, value: string) => setDraft({ ...current, [field]: value });
  const preview = (text: string) =>
    text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => (key === "sender" ? me.data?.senderName || me.data?.email || match : SAMPLE[key] ?? match));

  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const saved = await api<Template>(current._id ? "PUT" : "POST", current._id ? `/templates/${current._id}` : "/templates", current);
      setDraft(saved);
      await templates.reload();
      return "Template saved. Campaigns already created keep the old text.";
    });
  };

  return (
    <Page title="Templates" hint="Use {{company}}, {{city}}, {{position}} and {{sender}}." actions={<button onClick={() => setDraft(BLANK)}>New template</button>}>
      <State loading={!templates.data} error={templates.error}>
        {templates.data && templates.data.length > 0 && (
          <div className="row tabs">
            {templates.data.map((t) => (
              <button key={t._id} aria-pressed={current._id === t._id} onClick={() => setDraft(t)}>{t.name}</button>
            ))}
          </div>
        )}
        <div className="split">
          <form onSubmit={save} className="card">
            <label>Template name<input value={current.name} onChange={(e) => edit("name", e.target.value)} required maxLength={80} /></label>
            <label>Subject<input value={current.subject} onChange={(e) => edit("subject", e.target.value)} required maxLength={160} /></label>
            <label>Message<textarea rows={12} value={current.body} onChange={(e) => edit("body", e.target.value)} required maxLength={10000} /></label>
            {message}
            <button className="primary">Save template</button>
          </form>
          <section className="card preview" aria-label="Preview">
            <h2>Preview</h2>
            <p><strong>{preview(current.subject) || "No subject yet"}</strong></p>
            <p className="letter">{preview(current.body) || "Start typing to see the message."}</p>
            <p className="muted">A do-not-contact link is added to every message.{me.data?.resume ? ` Attached: ${me.data.resume}` : " No resume attached yet."}</p>
          </section>
        </div>
      </State>
    </Page>
  );
}
