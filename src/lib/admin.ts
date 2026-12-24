export const ADMIN_EMAIL = 'oppeningblague@gmail.com';

export function isAdminAccount(params: {
  email?: string | null;
  emailConfirmedAt?: string | null;
  isAdminFlag?: boolean | null;
}): boolean {
  if (params.isAdminFlag === true) {
    return true;
  }
  const normalizedEmail = (params.email ?? '').trim().toLowerCase();
  return Boolean(normalizedEmail && normalizedEmail === ADMIN_EMAIL && params.emailConfirmedAt);
}
