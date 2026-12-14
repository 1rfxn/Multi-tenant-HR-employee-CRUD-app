import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axiosInstance, {
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../api/axiosInstance';

const AuthContext = createContext(null);

const readStoredSession = () => {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    const rawUser = localStorage.getItem(USER_STORAGE_KEY);

    if (!token || !rawUser) {
      return { token: null, user: null };
    }

    return {
      token,
      user: JSON.parse(rawUser),
    };
  } catch {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    return { token: null, user: null };
  }
};

export const AuthProvider = ({ children }) => {
  const initialSession = readStoredSession();

  const [token, setToken] = useState(initialSession.token);
  const [user, setUser] = useState(initialSession.user);
  const [authLoading, setAuthLoading] = useState(Boolean(initialSession.token));

  const persistSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Verify persisted token against /api/auth/me on initial mount
  useEffect(() => {
    let isMounted = true;

    const verifyExistingSession = async () => {
      if (!token) {
        if (isMounted) setAuthLoading(false);
        return;
      }

      try {
        const { data } = await axiosInstance.get('/auth/me');
        if (isMounted && data?.user) {
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
          setUser(data.user);
        }
      } catch {
        if (isMounted) {
          clearSession();
        }
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    };

    verifyExistingSession();

    return () => {
      isMounted = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync logout when axios interceptor detects an expired or invalid token
  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, [clearSession]);

  const register = useCallback(
    async ({ name, email, password, companyName }) => {
      const { data } = await axiosInstance.post('/auth/register', {
        name,
        email,
        password,
        companyName,
      });

      persistSession(data.token, data.user);
      return data;
    },
    [persistSession]
  );

  const login = useCallback(
    async ({ email, password }) => {
      const { data } = await axiosInstance.post('/auth/login', {
        email,
        password,
      });

      persistSession(data.token, data.user);
      return data;
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      token,
      authLoading,
      isAuthenticated: Boolean(token && user),
      register,
      login,
      logout,
    }),
    [user, token, authLoading, register, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
