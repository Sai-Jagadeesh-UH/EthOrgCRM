import { Portal } from "./portal/main";
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, data, clearToken, type Identity } from './api';

import { useSubmission } from './App';
export function Dashboard({ role, ...props }: Omit<React.ComponentProps<typeof Portal>, 'logout' | 'identity'>) {
  const [identity, setIdentity] = useState<Identity | null>(); const submission = useSubmission(); const navigate = useNavigate();
  useEffect(() => { let active = true; data(api.auth.me.$get()).then(result => { if (active) setIdentity(result.email && (result.role === 'admin' || result.role === 'client') ? { role: result.role, email: result.email, name: result.name || result.email } : null); }).catch(() => { if (active) setIdentity(null); }); return () => { active = false; }; }, []);
  if (identity === undefined) return <p role="status">Checking account access…</p>;
  if (!identity) return <Navigate to="/login" replace />;
  if (identity.role !== role) return <Navigate to={`/${identity.role}`} replace />;
  return <Portal key={identity.email} identity={identity} role={role} {...props} logout={<>{submission.error && <p role="alert">{submission.error}</p>}<button className="primary" disabled={submission.busy} onClick={() => void submission.run(async () => { await api.auth.logout.$post({ json: {} }); clearToken(); navigate('/login', { replace: true }); })}>Log out</button></>} />;
}
