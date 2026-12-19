/**
 * New-password rules, mirrored from the backend passwordSchema
 * (apps/api common/validation/zod-helpers.ts): 8–128 characters,
 * at least one letter and one number. Used by the staff-invite
 * set-password form; the backend re-checks and its field errors
 * are shown verbatim if anything slips past.
 */
export function passwordError(password: string, label = "Password"): string | undefined {
  if (!password) return `Enter a ${label.toLowerCase()}.`;
  if (password.length < 8)
    return `${label} is ${password.length} character${password.length === 1 ? "" : "s"} — use at least 8 characters.`;
  if (password.length > 128) return `${label} must be at most 128 characters.`;
  if (!/[a-zA-Z]/.test(password)) return `${label} must contain a letter.`;
  if (!/[0-9]/.test(password)) return `${label} must contain a number.`;
  return undefined;
}

export function confirmPasswordError(
  password: string,
  confirm: string,
): string | undefined {
  if (!confirm) return "Re-enter the password to confirm it.";
  if (password && confirm !== password)
    return "Passwords do not match — re-enter the same password in both fields.";
  return undefined;
}
