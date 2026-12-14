import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredBusinessId, getStoredToken } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [businesses, setBusinesses] = useState([]);
  const [activeBusinessId, setActiveBusinessId] = useState(() => getStoredBusinessId());
  const [authMode, setAuthMode] = useState(() => localStorage.getItem('finpilot_auth_mode') || 'local');
  const [loading, setLoading] = useState(true);

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) || businesses[0] || null;

  const persistSession = useCallback((authResp) => {
    localStorage.setItem('finpilot_token', authResp.access_token);
    localStorage.setItem('finpilot_auth_mode', authResp.auth_mode || 'local');
    setUser(authResp.user);
    setAuthMode(authResp.auth_mode || 'local');
    const bizList = authResp.businesses || [];
    setBusinesses(bizList);
    if (bizList.length > 0) {
      const stored = getStoredBusinessId();
      const valid = bizList.find((b) => b.id === stored) ? stored : bizList[0].id;
      localStorage.setItem('finpilot_business_id', valid);
      setActiveBusinessId(valid);
    } else {
      localStorage.removeItem('finpilot_business_id');
      setActiveBusinessId(null);
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('finpilot_token');
    localStorage.removeItem('finpilot_business_id');
    localStorage.removeItem('finpilot_auth_mode');
    setUser(null);
    setBusinesses([]);
    setActiveBusinessId(null);
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const [me, bizList] = await Promise.all([
        api.get('/auth/me', { skipBusinessHeader: true }),
        api.get('/businesses', { skipBusinessHeader: true }),
      ]);
      setUser(me);
      setBusinesses(bizList);
      if (bizList.length > 0) {
        const stored = getStoredBusinessId();
        const valid = bizList.find((b) => b.id === stored) ? stored : bizList[0].id;
        localStorage.setItem('finpilot_business_id', valid);
        setActiveBusinessId(valid);
      } else {
        setActiveBusinessId(null);
      }
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (email, password) => {
    const resp = await api.post('/auth/login', { email, password }, { skipBusinessHeader: true });
    persistSession(resp);
    return resp;
  };

  const register = async (payload) => {
    const resp = await api.post('/auth/register', payload, { skipBusinessHeader: true });
    persistSession(resp);
    return resp;
  };

  const enterDemoMode = async () => {
    const resp = await api.post('/auth/demo', {}, { skipBusinessHeader: true });
    persistSession(resp);
    return resp;
  };

  const switchBusiness = (businessId) => {
    localStorage.setItem('finpilot_business_id', businessId);
    setActiveBusinessId(businessId);
  };

  const addCreatedBusiness = (biz) => {
    setBusinesses((prev) => [...prev, biz]);
    localStorage.setItem('finpilot_business_id', biz.id);
    setActiveBusinessId(biz.id);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        businesses,
        activeBusiness,
        authMode,
        loading,
        login,
        register,
        enterDemoMode,
        logout,
        refreshSession,
        switchBusiness,
        addCreatedBusiness,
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
