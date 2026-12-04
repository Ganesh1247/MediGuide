import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  UserProfile,
  TOKEN_STORAGE_KEY,
  fetchCurrentUser,
  loginUser,
  signupUser,
} from "../services/dashboardService";

interface SignupPayload {
  userId: string;
  password: string;
  fullName: string;
  age: number;
  gender: string;
  bloodGroup: string;
  illnesses: string;
  allergies: string;
  emergencyContact: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  login: (userId: string, password: string) => Promise<void>;
  signup: (payload: SignupPayload) => Promise<void>;
  logout: () => void;
  setUser: (user: UserProfile | null) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async () => {
    try {
      const current = await fetchCurrentUser();
      setUser(current);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (userId: string, password: string) => {
    const res = await loginUser(userId, password);
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setUser(res.user);
  };

  const signup = async (payload: SignupPayload) => {
    const res = await signupUser(payload);
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setUser(res.user);
  };

  const logout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, authLoading, login, signup, logout, setUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
