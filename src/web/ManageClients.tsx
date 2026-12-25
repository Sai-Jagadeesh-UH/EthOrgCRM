import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, data } from './api';

type Client = { email: string; name: string | null; state: 'pending' | 'active'; registeredBy: string | null; registeredAt: number | null; inviteStatus: 'queued' | 'failed' | null };
const failure = (e: unknown, fallback: string) => e instanceof Error ? e.message : fallback;

export default function ManageClients() {
  const lock = useRef(false); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  const [clients, setClients] = useState<Client[]>(); const [unsent, setUnsent] = useState('');
  const load = useCallback(async () => {
    try { setClients((await data(api.admin.clients.$get())).clients); }
    catch (e) { setError(failure(e, 'Unable to load clients. Please try again.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function run(task: () => Promise<void>) {
    if (lock.current) return; lock.current = true;
    setBusy(true); setMessage(''); setError(''); setUnsent('');
    try { await task(); await load(); }
    catch (e) { setError(failure(e, 'Unable to register this email. Please try again.')); }
    finally { setBusy(false); lock.current = false; }
  }
  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const email = String(new FormData(form).get('email') || '').trim().toLowerCase();
    void run(async () => {
      const { invited } = await data(api.admin.clients.$post({ json: { email } }));
      form.reset();
      if (invited) setMessage('Client registered. An invitation email is on its way.'); else setUnsent(email);
    });
  }
  const resend = (email: string) => run(async () => {
    const { invited } = await data(api.admin.clients.resend.$post({ json: { email } }));
    if (invited) setMessage(`Invitation sent to ${email}.`); else setUnsent(email);
  });
  return <section className="manage"><h2>Manage clients</h2>
    <form onSubmit={register} aria-busy={busy}><label>Email address<input name="email" type="email" required autoComplete="email" disabled={busy} /></label>{message && <p role="status" className="notice">{message}</p>}{error && <p role="alert" className="notice error">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Please wait…' : 'Register client'}</button></form>
    <h2>Registered clients</h2>
    {!clients ? <p>Loading clients…</p> : !clients.length ? <p>No clients registered yet.</p> :
      <div className="table-scroll"><table><thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Registered</th><th>Invitation</th></tr></thead>
        <tbody>{clients.map(client => <tr key={client.email}>
          <td>{client.email}</td><td>{client.name ?? '—'}</td>
          <td>{client.state === 'active' ? 'Signed up' : 'Awaiting sign-up'}</td>
          <td>{client.registeredAt ? <>{new Date(client.registeredAt * 1000).toLocaleDateString()}<small> by {client.registeredBy}</small></> : '—'}</td>
          <td>{client.inviteStatus === 'failed' ? 'Not sent' : client.inviteStatus === 'queued' ? 'Queued' : '—'}
            {client.state === 'pending' && <button type="button" className="link" disabled={busy} onClick={() => void resend(client.email)}>Resend invitation</button>}</td>
        </tr>)}</tbody></table></div>}
    {unsent && <dialog aria-labelledby="unsent-title" ref={element => { if (element && !element.open) element.showModal(); }} onClose={() => setUnsent('')}>
      <h2 id="unsent-title">Invitation not sent</h2>
      <p>{unsent} is registered, but the invitation email could not be queued.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void resend(unsent)}>Try again</button>
      <button type="button" className="link" onClick={() => setUnsent('')}>Close</button>
    </dialog>}
  </section>;
}
