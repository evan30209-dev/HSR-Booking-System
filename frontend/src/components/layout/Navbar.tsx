/**
 * 全站頂部導覽列（Navbar）
 * 包含主要功能頁面切換、目前資料模式（模擬／本機後端）標示與會員登入狀態。
 */

import {
  Info,
  LogIn,
  LogOut,
  Search,
  Sparkles,
  Ticket,
  TrainFront,
  User,
} from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { USE_MOCK } from '../../api';
import { useAuth } from '../../context/AuthContext';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-hsr-orange text-white shadow-xs'
        : 'text-slate-200 hover:bg-slate-800 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-hsr-slate text-white shadow-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* 系統標題與專題識別 */}
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-hsr-orange text-white shadow-xs">
            <TrainFront className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-wide text-white">
                高鐵訂票模擬系統
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  USE_MOCK
                    ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                    : 'bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-400/40'
                }`}
              >
                {USE_MOCK ? '假資料模式' : '本機後端模式'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              資工系資料庫系統概論期末專題
            </p>
          </div>
        </Link>

        {/* 主導覽連結 */}
        <nav
          aria-label="主要導覽"
          className="flex flex-wrap items-center gap-1 sm:gap-1.5"
        >
          <NavLink to="/" end className={navLinkClass}>
            <Search className="h-4 w-4" />
            查詢班次
          </NavLink>
          <NavLink to="/ai-recommend" className={navLinkClass}>
            <Sparkles className="h-4 w-4" />
            AI 智慧推薦
          </NavLink>
          <NavLink to="/bookings" className={navLinkClass}>
            <Ticket className="h-4 w-4" />
            我的訂單
          </NavLink>
          <NavLink to="/about" className={navLinkClass}>
            <Info className="h-4 w-4" />
            專題說明
          </NavLink>
        </nav>

        {/* 會員登入狀態區 */}
        <div className="flex items-center gap-2">
          {isAuthenticated && user ? (
            <>
              <div className="hidden items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 sm:flex">
                <User className="h-3.5 w-3.5 text-hsr-orange" />
                <span className="font-medium">{user.UserName}</span>
                <span className="text-slate-400">({user.Email})</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                登出
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-white/20"
            >
              <LogIn className="h-4 w-4" />
              登入 / 註冊
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
