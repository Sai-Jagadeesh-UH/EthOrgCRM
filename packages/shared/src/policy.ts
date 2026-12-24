export const PASSWORD_MESSAGE = 'Use 12–64 characters and no more than 72 UTF-8 bytes for your password.';

export const MOBILE_MESSAGE = 'Enter 7–15 digits. You can include a leading +, spaces, parentheses and hyphens.';

export function validMobile(value: string) {
  const phone = value.trim();
  const digits = phone.replace(/\D/g, '').length;
  return phone.length <= 24 && digits >= 7 && digits <= 15 &&
    /^\+?(?:\d+|\(\d+\))(?:[ -]?(?:\d+|\(\d+\)))*$/.test(phone);
}
