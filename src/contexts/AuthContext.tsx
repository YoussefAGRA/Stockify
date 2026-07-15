import React, { createContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  signInWithEmail,
  signUp as signUpFn,
  signOut as signOutFn,
  getSession,
  getCurrentUser,
  onAuthStateChange,
} from "../lib/supabase/auth";

export type AuthContextType = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<any>;
  signUp: (email: string, password: string) => Promise<any>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  // default placeholders to catch misuse before provider mounts
  signInWithEmail: async () => Promise.reject(new Error("AuthProvider not mounted")),
  signUp: async () => Promise.reject(new Error("AuthProvider not mounted")),
  signOut: async () => Promise.reject(new Error("AuthProvider not mounted")),
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;

    async function init() {
      setLoading(true);
      try {
        const sessionData = await getSession();
        // `getSession()` in our helper returns the raw `data` object from Supabase SDK
        const currentSession = (sessionData as any)?.session ?? null;
        if (!mounted) return;
        setSession(currentSession as Session | null);

        const currentUser = await getCurrentUser();
        if (!mounted) return;
        setUser(currentUser as User | null);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("AuthProvider initialization error:", err);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    init();

    // subscribe to auth changes
    let unsubscribe = () => {};
    try {
      const unsub = onAuthStateChange((event, payload) => {
        // payload may be the session object or { session }
        const sess = (payload as any)?.session ?? (payload as any) ?? null;
        setSession(sess as Session | null);
        setUser((sess as any)?.user ?? null);
      });
      unsubscribe = unsub ?? (() => {});
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to subscribe to auth state changes:", err);
    }

    return () => {
      mounted = false;
      try {
        unsubscribe();
      } catch (_) {
        // ignore
      }
    };
  }, []);

  const handleSignInWithEmail = (email: string, password: string) =>
    signInWithEmail(email, password);

  const handleSignUp = (email: string, password: string) => signUpFn(email, password);

  const handleSignOut = async () => {
    await signOutFn();
    // local cleanup (Supabase listener will also update state)
    setUser(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        signInWithEmail: handleSignInWithEmail,
        signUp: handleSignUp,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export default AuthContext;
