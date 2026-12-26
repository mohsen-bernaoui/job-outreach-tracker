import { useState, type FormEvent } from "react";
import { api } from "./api";
import { useAction } from "./ui";

export default function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [creating, setCreating] = useState(false);
  const { run, message } = useAction();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await api("POST", creating ? "/auth/register" : "/auth/login", values);
      onSignedIn();
    });
  };

  return (
    <main className="signin">
      <section>
        <h1>Outreach tracker</h1>
        <p>Send job applications at a steady pace, and know which companies opened them or asked you to stop.</p>
      </section>
      <form onSubmit={submit} className="card">
        <h2>{creating ? "Create your account" : "Sign in"}</h2>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" minLength={creating ? 10 : undefined} autoComplete={creating ? "new-password" : "current-password"} required />
        </label>
        {message}
        <button className="primary">{creating ? "Create account" : "Sign in"}</button>
        <button type="button" onClick={() => run(async () => { await api("POST", "/auth/demo"); onSignedIn(); })}>
          Try the demo
        </button>
        <button type="button" className="link" onClick={() => setCreating(!creating)}>
          {creating ? "I already have an account" : "Create an account"}
        </button>
      </form>
    </main>
  );
}
