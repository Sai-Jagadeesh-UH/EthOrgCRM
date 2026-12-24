import { useRef, useState, type FormEvent } from 'react';
import { api } from './api';
export default function ManageClients() {
  const lock = useRef(false); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return; lock.current = true;
    const form = event.currentTarget; const email = String(new FormData(form).get('email') || '');
    setBusy(true); setMessage(''); setError('');
    try { await api.admin.clients.$post({ json: { email } }); setMessage('Client email registered. They can now sign up.'); form.reset(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to register this email. Please try again.'); }
    finally { setBusy(false); lock.current = false; }
  }
  return <section className="manage"><h2>Manage clients</h2><form onSubmit={register} aria-busy={busy}><label>Email address<input name="email" type="email" required autoComplete="email" disabled={busy} /></label>{message && <p role="status" className="notice">{message}</p>}{error && <p role="alert" className="notice error">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Registering…' : 'Register client'}</button></form></section>;
}
