// Accounts allowed to run privileged API routes (auto-assign, backups, swaps...).
// Set SUPER_ADMIN_EMAILS in the server environment as a comma-separated list
// to change or add administrators without editing code.
const DEFAULT_SUPER_ADMIN_EMAILS = 'melkhodary@horus.edu.eg';

export const SUPER_ADMIN_EMAILS: string[] = (process.env.SUPER_ADMIN_EMAILS || DEFAULT_SUPER_ADMIN_EMAILS)
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function isSuperAdminEmail(email?: string | null): boolean {
  return !!email && SUPER_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}
