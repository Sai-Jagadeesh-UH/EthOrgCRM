import { useEffect } from 'react';
export function RedirectToAccess() {
  useEffect(() => window.location.replace('/login'), []);
  return null;
}
