import { Link } from "react-router-dom";
import { api, useLoad, type Campaign } from "../api";
import { Page, State, useAction } from "../ui";

export default function Campaigns() {
  const { data, error, reload } = useLoad<Campaign[]>("/campaigns", 3000);
  const { run, message } = useAction();
  const toggle = (c: Campaign) =>
    run(async () => {
      await api("POST", `/campaigns/${c._id}/${c.status === "running" ? "pause" : "start"}`);
      await reload();
    });

  return (
    <Page title="Campaigns" hint="A running campaign sends one message at a time, up to your daily limit.">
      {message}
      <State loading={!data} error={error} empty={data?.length ? undefined : <p className="muted">No campaigns yet. Select companies on the <Link to="/companies">Companies</Link> page.</p>}>
        <ul className="stack">
          {data?.map((c) => (
            <li key={c._id} className="card">
              <div className="page-head">
                <div>
                  <h2>{c.name}</h2>
                  <p className="muted">
                    {c.sent} of {c.total} sent · {c.opened} opened{c.failed ? ` · ${c.failed} failed` : ""}
                  </p>
                </div>
                <div className="row">
                  <span className={`badge ${c.status}`}>{{ running: "Sending", paused: "Paused", done: "Finished" }[c.status]}</span>
                  {c.status !== "done" && <button onClick={() => toggle(c)}>{c.status === "running" ? "Pause" : "Start"}</button>}
                </div>
              </div>
              <progress value={c.sent} max={c.total || 1} aria-label={`${c.name}: sent`} />
            </li>
          ))}
        </ul>
      </State>
    </Page>
  );
}
