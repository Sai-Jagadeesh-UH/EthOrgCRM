export interface Identity { name: string; email: string; role: 'admin' | 'client'; }
export interface AuthResponse {
  name?: string;
  email?: string;
  outcome?: 'eligible' | 'not_registered' | 'already_active' | 'admin_verification_required';
  role?: Identity['role'];
  token?: string;
  challengeId?: string;
  resetToken?: string;
  signupToken?: string;
}
const tokenKey = 'ethorg_token';
export const saveToken = (token: string) => sessionStorage.setItem(tokenKey, token);
export const clearToken = () => sessionStorage.removeItem(tokenKey);
export async function request(path: string, body?: object): Promise<AuthResponse> {
  const protectedCall = path === 'auth/me' || path === 'auth/logout' || path.startsWith('admin/');
  const token = protectedCall ? sessionStorage.getItem(tokenKey) : null;
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: body ? 'POST' : 'GET', credentials: 'same-origin',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('Unable to connect. Please try again.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && protectedCall && sessionStorage.getItem(tokenKey) === token) { clearToken(); window.dispatchEvent(new Event('ethorg:session-ended')); }
  if (!response.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}
