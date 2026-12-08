/**
 * 會員登入狀態管理（AuthContext）
 * 遵守 docs/RULES.md 規範：
 * - 後端無 /api/me，登入成功後同時將 token 與 user 存入 localStorage
 * - 任一受保護 API 回傳 401 時，立即清除登入狀態並導回 /auth 登入頁
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AUTH_STORAGE_KEYS, registerUnauthorizedHandler } from '../api';
import type { UserInfo } from '../types';

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  isAuthenticated: boolean;
  /** 登入成功後寫入 token 與 user 至 localStorage 與狀態 */
  setAuthSession: (token: string, user: UserInfo) => void;
  /** 登出並清除 localStorage */
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** 從 localStorage 安全還原登入狀態 */
function loadInitialSession(): { token: string | null; user: UserInfo | null } {
  try {
    const token = localStorage.getItem(AUTH_STORAGE_KEYS.TOKEN);
    const rawUser = localStorage.getItem(AUTH_STORAGE_KEYS.USER);
    if (!token || !rawUser) {
      return { token: null, user: null };
    }
    const parsedUser = JSON.parse(rawUser) as UserInfo;
    if (!parsedUser || typeof parsedUser.UserID !== 'number') {
      return { token: null, user: null };
    }
    return { token, user: parsedUser };
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEYS.TOKEN);
    localStorage.removeItem(AUTH_STORAGE_KEYS.USER);
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(() => loadInitialSession(), []);
  const [token, setToken] = useState<string | null>(initial.token);
  const [user, setUser] = useState<UserInfo | null>(initial.user);

  const navigate = useNavigate();
  const location = useLocation();

  const setAuthSession = useCallback((newToken: string, newUser: UserInfo) => {
    localStorage.setItem(AUTH_STORAGE_KEYS.TOKEN, newToken);
    localStorage.setItem(AUTH_STORAGE_KEYS.USER, JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEYS.TOKEN);
    localStorage.removeItem(AUTH_STORAGE_KEYS.USER);
    setToken(null);
    setUser(null);
  }, []);

  // 註冊全域 401 攔截處理：一旦後端回傳 401 立即清除登入狀態並導回登入頁
  useEffect(() => {
    registerUnauthorizedHandler((reasonMessage) => {
      setToken(null);
      setUser(null);
      if (location.pathname !== '/auth') {
        navigate('/auth', {
          replace: true,
          state: {
            from: location.pathname + location.search,
            expiredMessage:
              reasonMessage || '登入狀態已失效或過期，請重新登入後繼續操作。',
          },
        });
      }
    });

    return () => {
      registerUnauthorizedHandler(null);
    };
  }, [location.pathname, location.search, navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      setAuthSession,
      logout,
    }),
    [user, token, setAuthSession, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth 必須在 AuthProvider 內部使用');
  }
  return ctx;
}
