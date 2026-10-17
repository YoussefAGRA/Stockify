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
  signUp: (email: string, password: string, fullName?: string) => ReturnType<typeof signUpFn>;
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

    // Resolve initial session explicitly and handle potential storage/refresh errors
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          console.error("Failed to restore auth session", error);
          setSession(null);
          setUser(null);
          setLoading(false);
          return;
        }
        setSession(data.session ?? null);
        setUser(data.session?.user ?? null);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        console.error("Unexpected error restoring auth session", err);
        setSession(null);
        setUser(null);
        setLoading(false);
      });

    // Subscribe to auth state changes — keeps session/user synchronized across sign-in, refresh, and sign-out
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

  const handleSignUp = (email: string, password: string, fullName?: string) =>
    signUpFn(email, password, fullName);

  const handleSignOut = async () => {
    try {
      await signOutFn();
    } finally {
      // Always clear local session state even if network/server signOut fails
      setUser(null);
      setSession(null);
      setLoading(false);
    }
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

