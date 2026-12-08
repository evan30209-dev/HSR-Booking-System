/**
 * 受保護路由守衛（ProtectedRoute）
 * 用於「訂票確認頁」與「我的訂單頁」等需登入頁面；未登入時自動導向 /auth 並記住來源路徑。
 */

import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/auth"
        replace
        state={{
          from: location.pathname + location.search,
          bookingDraft: location.state,
          infoMessage: '請先登入會員，即可繼續訂票或查詢個人訂單。',
        }}
      />
    );
  }

  return <>{children}</>;
}
