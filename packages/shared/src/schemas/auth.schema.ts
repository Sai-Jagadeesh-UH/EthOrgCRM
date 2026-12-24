import { z } from 'zod'

const email = z.string().trim().toLowerCase().email('Invalid email address')
const otpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be exactly 6 digits')

export const LoginSchema = z.object({
  email,
})
export type LoginInput = z.infer<typeof LoginSchema>

export const OtpVerifySchema = z.object({
  email,
  code: otpCode,
})
export type OtpVerifyInput = z.infer<typeof OtpVerifySchema>

/**
 * Two-step onboarding (per README): /verify-otp consumes the code and
 * returns a short-lived grant token; /onboarding redeems the grant along
 * with the profile fields. `code` never travels past step 1.
 */
export const OnboardingSchema = z.object({
  email,
  grant: z.string().min(1),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Only letters, numbers, and _ . - allowed'),
  phone: z
    .string()
    .trim()
    .min(7, 'Enter a valid phone number')
    .max(20, 'Enter a valid phone number')
    .regex(/^\+?[0-9\s-]+$/, 'Enter a valid phone number'),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128, 'Password is too long'),
})
export type OnboardingInput = z.infer<typeof OnboardingSchema>

export const ForgotPasswordSchema = z.object({
  email,
})
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>

export const ResetPasswordSchema = z.object({
  email,
  code: otpCode,
  newPassword: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128, 'Password is too long'),
})
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>
