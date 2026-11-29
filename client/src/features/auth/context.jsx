import React, { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { ErrorMessage, Loading } from '../../components/common.jsx';
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(null);
  useEffect(() => { api('/auth/me').then(data => setUser(data.user)).catch(setError).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener('auth:expired', expired);
    return () => window.removeEventListener('auth:expired', expired);
  }, []);
  return <AuthContext.Provider value={{ user, setUser, loading, error }}>{children}</AuthContext.Provider>;
}
export function Protected({ admin = false, children }) {
  const { user, loading, error } = useAuth(); const location = useLocation();
  if (loading) return <Loading />;
  if (error) return <ErrorMessage error={error} />;
  if (!user) return <Navigate to="/giris" state={{ from: location.pathname }} replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}
