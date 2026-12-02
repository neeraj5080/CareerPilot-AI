import React, { createContext, useContext } from 'react';

interface LocalUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: null;
}

interface AuthContextValue {
  user: LocalUser | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const user: LocalUser = {
    uid: 'local-user',
    email: 'local@localhost',
    displayName: 'Local User',
    photoURL: null,
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading: false,
        authError: null,
        signInWithGoogle: async () => {},
        logout: async () => {},
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
