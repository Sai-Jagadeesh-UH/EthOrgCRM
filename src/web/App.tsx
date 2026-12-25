import PasswordField from './PasswordField';
import { PASSWORD_MESSAGE, MOBILE_MESSAGE, validMobile } from '../../packages/shared/src/policy';
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, data as read, saveToken, type Identity } from './api';

function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label>{label}<input name={label} required {...props} /></label>;
}
export function useSubmission() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); }
    finally { locked.current = false; setBusy(false); }
  }
  return { busy, error, run };
}
function Form({ title, children, onSubmit, busy, error, action, footer, notice }: { title: string; children: ReactNode; onSubmit: (data: FormData) => Promise<void>; busy: boolean; error: string; action: string; footer?: ReactNode; notice?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [title]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void onSubmit(new FormData(event.currentTarget)); }
  return <><h1 ref={heading} tabIndex={-1}>{title}</h1>{notice && <p className="notice" role="status">{notice}</p>}<form onSubmit={submit} aria-busy={busy}><fieldset disabled={busy}>{children}{error && <p className="notice error" role="alert">{error}</p>}<button className="primary" type="submit">{busy ? 'Please wait…' : action}</button></fieldset></form>{footer && <div className="footer">{footer}</div>}</>;
}
const value = (data: FormData, key: string) => String(data.get(key) || '');
function Login() {
  const submission = useSubmission(); const navigate = useNavigate(); const location = useLocation();
  return <Form title="Log in" {...submission} notice={location.state?.notice} action="Log in" footer={<Link to="/signup">Sign up</Link>} onSubmit={data => submission.run(async () => {
    const email = value(data, 'Email address');
    let result;
    try { result = await read(api.login.$post({ json: { email, password: value(data, 'Password') } })); }
    catch (e) {
      if (!(e as { signup?: boolean }).signup) throw e;
      navigate('/signup', { state: { email, notice: (e as Error).message } });
      return;
    }
    if (!result.token) throw new Error('Unable to confirm account access. Please try again.');
    if (result.role !== 'admin' && result.role !== 'client') throw new Error('Unable to confirm account access. Please try again.');
    saveToken(result.token);
    navigate(`/${result.role}`, { replace: true });
  })}><Field label="Email address" type="email" autoComplete="username" /><PasswordField label="Password" autoComplete="current-password" /><div className="forgot"><Link to="/forgot-password">Forgot password?</Link></div></Form>;
}
function MobileField() {
  const [phone, setPhone] = useState('');
  return <Field label="Mobile number" type="tel" inputMode="tel" autoComplete="tel"
    placeholder="+1 (555) 555-0123" maxLength={24} value={phone}
    onChange={event => {
      const input = event.currentTarget;
      const next = input.value.replace(/[^0-9+ ()-]/g, '').replace(/(?!^)\+/g, '');
      input.setCustomValidity(!next || validMobile(next) ? '' : MOBILE_MESSAGE);
      setPhone(next);
    }} />;
}
function Signup() {
  const submission = useSubmission(); const navigate = useNavigate(); const location = useLocation();
  const [eligible,setEligible]=useState(false),[email,setEmail]=useState<string>(location.state?.email ?? ''),[challengeId,setChallengeId]=useState(''),[signupToken,setSignupToken]=useState('');
  const name=useRef<HTMLInputElement>(null);useEffect(()=>{if(eligible)name.current?.focus();},[eligible]);
  async function sendSignupCode(){const result=await read(api.auth.signup.email.start.$post({json:{email}}));if(!result.challengeId)throw new Error('Unable to send verification code. Please try again.');setChallengeId(result.challengeId);}
  return <Form title="Sign up" {...submission} notice={!challengeId?location.state?.notice:!eligible?'Enter the code sent to your email.':undefined} action={eligible?'Create account':challengeId?'Verify email':'Continue'} footer={<>{challengeId&&!eligible&&<><button className="link" type="button" disabled={submission.busy} onClick={()=>void submission.run(sendSignupCode)}>Resend code</button> · <button className="link" type="button" disabled={submission.busy} onClick={()=>{setChallengeId('');setSignupToken('');}}>Change email</button><br/><br/></>}<Link to="/login">Log in</Link></>} onSubmit={data=>submission.run(async()=>{
    if(!eligible&&challengeId){const result=await read(api.auth.signup.email.verify.$post({json:{challengeId,code:value(data,'Verification code')}}));if(!result.signupToken)throw new Error('Incorrect or expired code. Try again or request a new code.');setSignupToken(result.signupToken);setEligible(true);return;}
    if(!eligible){
      const result=await read(api.auth.signup.check.$post({json:{email}}));
      if(result.outcome==='not_registered')throw new Error('This email isn’t registered. Please contact the admin team to register before signing up.');
      if(result.outcome==='already_active')throw new Error('You already have an account. Please log in.');
      if(result.outcome!=='admin_verification_required' && result.outcome!=='eligible')throw new Error('Unable to check this email. Please try again.');
      await sendSignupCode();return;
    }
    if(!validMobile(value(data,'Mobile number')))throw new Error(MOBILE_MESSAGE);
    if(value(data,'Password')!==value(data,'Confirm password'))throw new Error('Passwords don’t match. Please try again.');
    await api.auth.signup.$post({json:{email,fullName:value(data,'Full name'),mobile:value(data,'Mobile number'),password:value(data,'Password'),...(signupToken?{signupToken}:{})}});
    navigate('/login',{replace:true,state:{notice:'Account setup complete. Please log in.'}});
  })}><Field label="Email address" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} readOnly={eligible||!!challengeId}/>{challengeId&&!eligible&&<Field label="Verification code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} onChange={e=>{e.currentTarget.value=e.currentTarget.value.replace(/\D/g, "")}} autoFocus/>}{eligible&&<><label>Full name<input ref={name} name="Full name" required maxLength={120} pattern=".*\S.*" autoComplete="name"/></label><MobileField /><PasswordField label="Password" autoComplete="new-password" minLength={12} maxLength={64} aria-describedby="password-policy"/><p className="hint" id="password-policy">{PASSWORD_MESSAGE}</p><PasswordField label="Confirm password" autoComplete="new-password"/></>}</Form>;
}
interface Recovery { email: string; challengeId: string; resetToken?: string; }
function Forgot({ onChallenge }: { onChallenge: (value: Recovery) => void }) {
  const submission = useSubmission(); const navigate = useNavigate();
  return <Form title="Forgot password?" {...submission} action="Send verification code" footer={<Link to="/login">Back to login</Link>} onSubmit={data => submission.run(async () => {
    const email = value(data, 'Email address'); const result = await read(api.auth.password.forgot.$post({ json: { email } }));
    if (!result.challengeId) throw new Error('Unable to start recovery. Please try again.');
    onChallenge({ email, challengeId: result.challengeId }); navigate('/verify-code');
  })}><Field label="Email address" type="email" autoComplete="email" /></Form>;
}
function Verify({ recovery, onChallenge }: { recovery: Recovery; onChallenge: (value: Recovery) => void }) {
  const submission = useSubmission(); const navigate = useNavigate(); const [notice, setNotice] = useState('');
  return <Form title="Enter verification code" {...submission} notice={notice} action="Verify code" footer={<><button type="button" className="link" disabled={submission.busy} onClick={() => void submission.run(async () => {
    setNotice(''); const result = await read(api.auth.password.forgot.$post({ json: { email: recovery.email } }));
    if (!result.challengeId) throw new Error('Unable to resend code. Please try again.');
    onChallenge({ email: recovery.email, challengeId: result.challengeId }); setNotice('A new code has been sent.');
  })}>Resend code</button><span aria-hidden="true"> · </span><Link to="/forgot-password">Change email</Link></>} onSubmit={data => submission.run(async () => {
    const result = await read(api.auth.password.verify.$post({ json: { challengeId: recovery.challengeId, code: value(data, 'Verification code') } }));
    if (!result.resetToken) throw new Error('Incorrect or expired code. Try again or request a new code.');
    onChallenge({ ...recovery, resetToken: result.resetToken }); navigate('/reset-password');
  })}><Field label="Verification code" autoComplete="one-time-code" inputMode="numeric" /></Form>;
}
function Reset({ recovery }: { recovery: Recovery }) {
  const submission = useSubmission(); const navigate = useNavigate();
  return <Form title="Set a new password" {...submission} action="Reset password" onSubmit={data => submission.run(async () => {
    if (value(data, 'New password') !== value(data, 'Confirm password')) throw new Error('Passwords don’t match. Please try again.');
    await api.auth.password.reset.$post({ json: { resetToken: recovery.resetToken!, password: value(data, 'New password') } });
    navigate('/login', { replace: true, state: { notice: 'Password reset successfully. Please log in.' } });
  })}><PasswordField label="New password" autoComplete="new-password" minLength={12} maxLength={64} aria-describedby="password-policy" /><p className="hint" id="password-policy">{PASSWORD_MESSAGE}</p><PasswordField label="Confirm password" autoComplete="new-password" /></Form>;
}
type DashboardProps = { role: Identity['role'] };
function Redirect({role}: DashboardProps) {
  useEffect(() => window.location.replace('/' + role), [role]);
  return null;
}
export default function App({Dashboard = Redirect}: {Dashboard?: React.ComponentType<DashboardProps>}) {
  const [recovery, setRecovery] = useState<Recovery | null>(null); const location = useLocation(); const navigate = useNavigate();
  useEffect(() => { const ended = () => navigate('/login', { replace: true, state: { notice: 'Your session has ended. Please log in again.' } }); window.addEventListener('ethorg:session-ended', ended); return () => window.removeEventListener('ethorg:session-ended', ended); }, [navigate]);
  useEffect(() => { if (!['/verify-code', '/reset-password'].includes(location.pathname)) setRecovery(null); }, [location.pathname]);
  if (location.pathname === "/admin") return <Dashboard role="admin" />;
  if (location.pathname === "/client") return <Dashboard role="client" />;
  return <div className="access-root shell"><header><Link to="/login" className="brand" aria-label="EthOrg login"><span className="brandmark" aria-hidden="true">E</span>EthOrg</Link></header><main><div className="access"><Routes>
    <Route path="/" element={<Login />} /><Route path="/login" element={<Login />} /><Route path="/signup" element={<Signup />} />
    <Route path="/forgot-password" element={<Forgot onChallenge={setRecovery} />} />
    <Route path="/verify-code" element={recovery ? <Verify recovery={recovery} onChallenge={setRecovery} /> : <Navigate to="/login" replace />} />
    <Route path="/reset-password" element={recovery?.resetToken ? <Reset recovery={recovery} /> : <Navigate to="/login" replace />} />

    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes></div></main></div>;
}
