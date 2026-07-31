import React, { createContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase/client";
import {
  signInWithEmail,
  signUp as signUpFn,
  signOut as signOutFn,
} from "../lib/supabase/auth";

export type AuthContextType = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => ReturnType<typeof signInWithEmail>;
  signUp: (email: string, password: string) => ReturnType<typeof signUpFn>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  // default placeholders to catch misuse before provider mounts
  signInWithEmail: () => Promise.reject(new Error("AuthProvider not mounted")),
  signUp: () => Promise.reject(new Error("AuthProvider not mounted")),
  signOut: () => Promise.reject(new Error("AuthProvider not mounted")),
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;

    // Subscribe to auth state changes — this is the single source of truth.
    // onAuthStateChange fires immediately with the current session on mount,
    // so no separate getSession() call is needed for initialization.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (!mounted) return;
      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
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
