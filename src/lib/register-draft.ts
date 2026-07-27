export interface RegisterFormDraft {
  fullName?: string;
  password?: string;
  confirmPassword?: string;
}

const REGISTER_FORM_DRAFT_KEY = "stockify:register-form-draft";

/**
 * Safely reads the temporary register form draft from sessionStorage.
 * Handles storage errors and invalid/malformed data gracefully.
 */
export function readRegisterFormDraft(): RegisterFormDraft {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return {};
    const raw = sessionStorage.getItem(REGISTER_FORM_DRAFT_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== "object" || parsed === null) return {};

    return {
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : undefined,
      password: typeof parsed.password === "string" ? parsed.password : undefined,
      confirmPassword:
        typeof parsed.confirmPassword === "string" ? parsed.confirmPassword : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Safely saves the register form draft into sessionStorage.
 * Does NOT save email to ensure old email is cleared.
 */
export function saveRegisterFormDraft(draft: RegisterFormDraft): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    sessionStorage.setItem(REGISTER_FORM_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore browser storage access errors
  }
}

/**
 * Clears the register form draft from sessionStorage once restored.
 */
export function clearRegisterFormDraft(): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    sessionStorage.removeItem(REGISTER_FORM_DRAFT_KEY);
  } catch {
    // Ignore browser storage access errors
  }
}
