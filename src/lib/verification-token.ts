/**
 * Utilities for generating, hashing, and storing cross-browser email verification tokens.
 */

const TOKEN_STORAGE_KEY = "stockify:verify-token";

/**
 * Generates a random 64-character hex string to be used as a token.
 */
export function generateVerificationToken(): string {
  if (typeof window === "undefined" || !window.crypto) {
    return "";
  }
  
  // Use crypto.randomUUID for entropy, combined with crypto.getRandomValues for extra length if needed
  const uuid = crypto.randomUUID().replace(/-/g, "");
  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  const randomHex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
    
  return uuid + randomHex;
}

/**
 * Hashes a token using SHA-256 and returns a hex string.
 * This ensures the raw token is never sent to the server.
 */
export async function hashVerificationToken(token: string): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Crypto API is not available");
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  return hashHex;
}

/**
 * Saves the raw verification token to sessionStorage.
 */
export function saveVerificationToken(token: string): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Retrieves the raw verification token from sessionStorage.
 */
export function getVerificationToken(): string | null {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      return sessionStorage.getItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

/**
 * Clears the verification token from sessionStorage.
 */
export function clearVerificationToken(): void {
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
