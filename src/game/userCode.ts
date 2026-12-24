export const USER_CODE_KEY = 'escale_user_code_v1';

export function getOrCreateUserCode(): string {
  try {
    const existing = window.localStorage.getItem(USER_CODE_KEY);
    if (existing && /^EA-\d{4,6}$/.test(existing)) return existing;
    const digits = Math.floor(1000 + Math.random() * 9000);
    const code = `EA-${digits}`;
    window.localStorage.setItem(USER_CODE_KEY, code);
    return code;
  } catch {
    return 'EA-2408';
  }
}
