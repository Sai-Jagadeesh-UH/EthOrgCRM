import type { InferEnv } from 'cf/config';
import type config from '../../cloudflare.config';
import { validEmail } from './security';
export interface RecoveryMailer { sendCode(email: string, code: string, purpose?: 'password_reset' | 'admin_signup' | 'client_signup'): Promise<void>; }
export type EmailBindings = Partial<Pick<InferEnv<ReturnType<typeof config>['worker']>, 'EMAIL' | 'MAIL_QUEUE'>> & { EMAIL_FROM?: string };
export const RECOVERY_CODE_SECONDS = 10 * 60;
export function cloudflareMailer(env: EmailBindings): RecoveryMailer | null {
  const binding = env.EMAIL; const from = env.EMAIL_FROM?.trim();
  if (!binding || !from || !validEmail(from)) return null;
  return {
    async sendCode(email, code, purpose = 'password_reset') {
      const signup = purpose !== 'password_reset';
      if (!/^\d{6}$/.test(code) || !validEmail(email)) throw new Error('INVALID_RECOVERY_EMAIL');
      await binding.send({
        from: { email: from, name: 'EthOrg' },
        to: email,
        subject: signup ? 'Verify your EthOrg email' : 'Your EthOrg password reset code',
        text: `Your EthOrg ${signup ? 'signup' : 'password reset'} code is ${code}.\n\nThis code expires in ${RECOVERY_CODE_SECONDS / 60} minutes and can be used once.\nIf you did not request this code, you can ignore this email.`,
        html: `<h1>${signup ? 'Verify your EthOrg email' : 'Reset your EthOrg password'}</h1><p>Your verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>This code expires in ${RECOVERY_CODE_SECONDS / 60} minutes and can be used once.</p><p>If you did not request this code, you can ignore this email.</p>`,
      });
    },
  };
}
