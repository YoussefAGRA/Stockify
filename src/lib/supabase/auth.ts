import { supabase } from "./client";

/**
 * Authenticate a user using Supabase email/password auth.
 */
export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

/**
 * Sign out the current user.
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/**
 * Get the currently authenticated user session.
 */
export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data;
}

/**
 * Register a new user using email and password, optionally storing full_name in user metadata.
 * When provided, verificationTokenHash is consumed by the signup trigger to create the
 * cross-browser verification tracking row; it is not persisted in user metadata.
 */
export async function signUp(
  email: string,
  password: string,
  fullName?: string,
  verificationTokenHash?: string,
) {
  const trimmedName = fullName?.trim();
  const metadata: Record<string, string> = {};
  if (trimmedName) metadata.full_name = trimmedName;
  if (verificationTokenHash) metadata.verification_token_hash = verificationTokenHash;

  const { data, error } = await supabase.auth.signUp(
    Object.keys(metadata).length > 0
      ? { email, password, options: { data: metadata } }
      : { email, password },
  );
  if (error) throw error;
  return data;
}

/**
 * Get the current authenticated user (if any).
 */
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user ?? null;
}

/**
 * Subscribe to auth state changes. Returns an unsubscribe function.
 * @deprecated Prefer calling supabase.auth.onAuthStateChange() directly
 * using the canonical client from "@/lib/supabase/client".
 */
export function onAuthStateChange(
  callback: (event: string, session: import("@supabase/supabase-js").Session | null) => void
) {
  const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
    try {
      callback(event, session);
    } catch (err) {
      // swallow callback errors to avoid breaking the subscription
      // but surface to console for debugging
      console.error("onAuthStateChange callback error:", err);
    }
  });

  return () => {
    try {
      listener?.subscription.unsubscribe();
    } catch (_err) {
      // ignore unsubscribe errors
    }
  };
}
