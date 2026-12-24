import { useId, useState, type InputHTMLAttributes } from 'react';
export default function PasswordField({ label, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string }) {
  const id = useId(); const [visible, setVisible] = useState(false);
  return <div className="password-field"><label htmlFor={id}>{label}</label><div className="password-input"><input {...props} id={id} name={label} required type={visible ? 'text' : 'password'} /><button type="button" className="password-toggle" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} aria-controls={id} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button></div></div>;
}
