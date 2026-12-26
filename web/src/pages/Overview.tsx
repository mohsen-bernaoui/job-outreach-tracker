import { Link } from "react-router-dom";
import { useLoad, STATUS_LABEL, type Overview as Data, type Status } from "../api";
import { Page, State } from "../ui";

const ORDER: Status[] = ["new", "queued", "sent", "opened", "replied", "opted_out"];

export default function Overview() {
  const { data, error } = useLoad<Data>("/overview", 5000);
  return (
    <Page title="Overview" hint="Where your applications stand.">
      <State loading={!data} error={error}>
        {data && (
          <>
            <section className="card quota">
              <h2>Today</h2>
              <p>
                <strong>{data.today}</strong> of {data.dailyLimit} messages used
              </p>
              <progress value={data.today} max={data.dailyLimit} aria-label="Messages used today" />
              <p className="muted">
                {data.running ? `${data.running} campaign${data.running > 1 ? "s" : ""} sending` : "Nothing is sending"} ·{" "}
                <Link to="/campaigns">Campaigns</Link>
              </p>
            </section>
            <dl className="tiles">
              {ORDER.map((status) => (
                <div key={status} className="card">
                  <dt>{STATUS_LABEL[status]}</dt>
                  <dd>{data.counts[status]}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </State>
    </Page>
  );
}
