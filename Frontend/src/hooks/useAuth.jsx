import React, { createContext, useContext, useState } from 'react';
import { authService } from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => authService.getCurrentUser());

  const login = (email, password) => {
    const loggedIn = authService.login(email, password);
    setUser(loggedIn);
    return loggedIn;
  };

  const switchRole = (role) => {
    const updated = authService.switchRole(role);
    setUser(updated);
    return updated;
  };

  const register = (payload) => {
    const created = authService.register(payload);
    setUser(created);
    return created;
  };

  const logout = () => {
    authService.logout();
    setUser(null);
  };

  const updateProfile = (partial) => {
    const updated = authService.updateProfile(partial);
    setUser(updated);
    return updated;
  };

  return (
    <AuthContext.Provider value={{ user, login, switchRole, register, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
