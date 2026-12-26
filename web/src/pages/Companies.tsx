import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, upload, useLoad, STATUS_LABEL, type Company, type Template } from "../api";
import { Badge, Page, State, useAction } from "../ui";

export default function Companies() {
  const companies = useLoad<Company[]>("/companies", 10000);
  const templates = useLoad<Template[]>("/templates");
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const { run, message } = useAction();
  const navigate = useNavigate();

  const list = companies.data ?? [];
  const shown = list.filter((c) => `${c.name} ${c.city} ${c.email} ${STATUS_LABEL[c.status]}`.toLowerCase().includes(filter.toLowerCase()));
  const open = shown.filter((c) => c.status === "new");
  const chosen = selected.filter((id) => list.some((c) => c._id === id && c.status === "new"));

  const importFile = (file: File) =>
    run(async () => {
      const result = await api<{ added: number; duplicates: number; rejected: number[] }>("POST", "/companies/import", upload(file));
      await companies.reload();
      const bad = result.rejected.length ? ` Check line${result.rejected.length > 1 ? "s" : ""} ${result.rejected.slice(0, 10).join(", ")}.` : "";
      return `Added ${result.added}, skipped ${result.duplicates} already listed.${bad}`;
    });

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void run(async () => {
      await api("POST", "/companies", Object.fromEntries(new FormData(form)));
      form.reset();
      await companies.reload();
      return "Company added.";
    });
  };

  const createCampaign = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await api("POST", "/campaigns", { ...values, companyIds: chosen });
      navigate("/campaigns");
    });
  };

  const mark = (company: Company, status: "replied" | "opted_out") =>
    run(async () => {
      if (status === "opted_out" && !window.confirm(`Never contact ${company.name} again? This cannot be undone.`)) return;
      await api("PATCH", `/companies/${company._id}`, { status });
      await companies.reload();
    });

  return (
    <Page
      title="Companies"
      hint="Each company gets one first message. Select the ones to contact."
      actions={
        <div className="row">
          <label className="button">
            Import CSV
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
          </label>
          <button className="primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>Add company</button>
        </div>
      }
    >
      {message}
      {adding && (
        <form onSubmit={add} className="card inline">
          <label>Name<input name="name" required maxLength={120} /></label>
          <label>Email<input name="email" type="email" required /></label>
          <label>City<input name="city" maxLength={80} /></label>
          <label>Position<input name="position" maxLength={120} /></label>
          <button className="primary">Save</button>
        </form>
      )}
      <input className="search" type="search" placeholder="Filter by name, city or status" aria-label="Filter companies" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {chosen.length > 0 && (
        <form onSubmit={createCampaign} className="card inline selection">
          <strong>{chosen.length} selected</strong>
          <label>Campaign name<input name="name" required maxLength={80} /></label>
          <label>
            Template
            <select name="templateId" required>
              {templates.data?.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          </label>
          <button className="primary" disabled={!templates.data?.length}>Create campaign</button>
          {templates.data?.length === 0 && <span className="muted">Write a template first.</span>}
        </form>
      )}
      <State
        loading={!companies.data}
        error={companies.error}
        empty={shown.length ? undefined : <p className="muted">{list.length ? "No company matches." : "No companies yet. Add one, or import a CSV with the columns name, email, city, position."}</p>}
      >
        <div className="scroll" tabIndex={0} role="region" aria-label="Companies">
          <table>
            <thead>
              <tr>
                <th>
                  <input type="checkbox" aria-label="Select all not contacted" disabled={!open.length}
                    checked={open.length > 0 && open.every((c) => chosen.includes(c._id))}
                    onChange={(e) => setSelected(e.target.checked ? open.map((c) => c._id) : [])} />
                </th>
                <th>Company</th><th>City</th><th>Position</th><th>Status</th><th><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c._id}>
                  <td>
                    {c.status === "new" && (
                      <input type="checkbox" aria-label={`Select ${c.name}`} checked={chosen.includes(c._id)}
                        onChange={(e) => setSelected(e.target.checked ? [...chosen, c._id] : chosen.filter((id) => id !== c._id))} />
                    )}
                  </td>
                  <td><strong>{c.name}</strong><br /><span className="muted">{c.email}</span></td>
                  <td>{c.city || "—"}</td>
                  <td>{c.position || "—"}</td>
                  <td><Badge status={c.status} /></td>
                  <td className="actions">
                    {(c.status === "sent" || c.status === "opened") && <button onClick={() => mark(c, "replied")}>They replied</button>}
                    {c.status !== "opted_out" && <button className="link" onClick={() => mark(c, "opted_out")}>Do not contact</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </State>
    </Page>
  );
}
