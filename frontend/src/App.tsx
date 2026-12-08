/**
 * 應用程式主路由骨架（6 大核心頁面 + 專題說明頁 /about）
 */

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { MainLayout } from './components/layout/MainLayout';
import { AuthProvider } from './context/AuthContext';
import { AboutPage } from './pages/AboutPage';
import { AiRecommendPage } from './pages/AiRecommendPage';
import { AuthPage } from './pages/AuthPage';
import { BookingConfirmPage } from './pages/BookingConfirmPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { SearchTripsPage } from './pages/SearchTripsPage';
import { SeatSelectionPage } from './pages/SeatSelectionPage';

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<MainLayout />}>
            {/* 1. 查詢班次頁 */}
            <Route path="/" element={<SearchTripsPage />} />

            {/* 2. AI 智慧班次推薦頁 */}
            <Route path="/ai-recommend" element={<AiRecommendPage />} />

            {/* 3. 車廂選位頁 */}
            <Route
              path="/trips/:tripId/seats"
              element={<SeatSelectionPage />}
            />

            {/* 4. 訂票確認頁（需登入） */}
            <Route
              path="/booking/confirm"
              element={
                <ProtectedRoute>
                  <BookingConfirmPage />
                </ProtectedRoute>
              }
            />

            {/* 5. 我的訂單頁（需登入） */}
            <Route
              path="/bookings"
              element={
                <ProtectedRoute>
                  <MyBookingsPage />
                </ProtectedRoute>
              }
            />

            {/* 6. 登入 / 註冊頁 */}
            <Route path="/auth" element={<AuthPage />} />

            {/* 7. 專題說明與系統健康檢查頁 */}
            <Route path="/about" element={<AboutPage />} />

            {/* 未知路徑導回首頁 */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
