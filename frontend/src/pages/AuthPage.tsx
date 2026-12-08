/**
 * 頁面 6：會員登入 / 註冊頁（/auth）
 * 串接：POST /api/login、POST /api/register
 * 規範：
 * - 登入成功後由 AuthContext 同時寫入 token 與 user 至 localStorage
 * - 註冊成功後不回傳 token，自動切換至登入頁籤引導登入
 * - 程式碼絕不寫死真實密碼或有效 Token
 */

import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD_HINT,
  loginMember,
  registerMember,
} from '../api';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../types';

type AuthMode = 'login' | 'register';

interface AuthLocationState {
  from?: string;
  bookingDraft?: unknown;
  expiredMessage?: string;
  infoMessage?: string;
}

export function AuthPage() {
  const { setAuthSession, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as AuthLocationState | null) ?? null;

  const [mode, setMode] = useState<AuthMode>('login');

  // 登入欄位
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // 註冊欄位
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setErrorCode(null);
    setSuccessMsg(null);

    try {
      const res = await loginMember({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      setAuthSession(res.token, res.user);

      // 若是從受保護頁面（例如訂票確認頁或我的訂單）轉入，登入後自動帶回原目標頁
      const destination = state?.from || '/';
      navigate(destination, {
        replace: true,
        state: state?.bookingDraft ?? undefined,
      });
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setErrorMsg(apiErr?.message ?? '登入失敗，請檢查電子郵件與密碼。');
      setErrorCode(apiErr?.code ?? null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedName = regName.trim();
    const trimmedEmail = regEmail.trim();

    // 依手冊第 4.6 節進行前端防呆檢核
    if (!trimmedName || trimmedName.length > 50) {
      setErrorMsg('姓名為必填欄位且最長 50 字元。');
      return;
    }
    if (!trimmedEmail || trimmedEmail.length > 100) {
      setErrorMsg('電子郵件為必填欄位且最長 100 字元。');
      return;
    }
    if (regPassword.length < 8 || regPassword.length > 128) {
      setErrorMsg('密碼長度須介於 8 至 128 字元之間。');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setErrorCode(null);
    setSuccessMsg(null);

    try {
      const created = await registerMember({
        name: trimmedName,
        email: trimmedEmail,
        password: regPassword,
      });
      setSuccessMsg(
        `註冊成功（會員 ${created.UserName} / ${created.Email}），請使用剛註冊的信箱與密碼登入。`
      );
      setLoginEmail(created.Email);
      setLoginPassword('');
      setRegPassword('');
      setMode('login');
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setErrorMsg(apiErr?.message ?? '註冊失敗，請稍後再試。');
      setErrorCode(apiErr?.code ?? null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5">
      {/* 401 過期或受保護路由導轉提示 */}
      {state?.expiredMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <span>{state.expiredMessage}</span>
        </div>
      )}

      {state?.infoMessage && !state?.expiredMessage && (
        <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
          <span>{state.infoMessage}</span>
        </div>
      )}

      {isAuthenticated && user && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          目前您已以 <strong>{user.UserName}</strong>（{user.Email}）身分登入。
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        {/* 登入／註冊切換頁籤 */}
        <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
              setErrorCode(null);
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LogIn className="h-4 w-4" />
            會員登入
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
              setErrorCode(null);
              setSuccessMsg(null);
            }}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            註冊新帳號
          </button>
        </div>

        {/* 成功或錯誤訊息 */}
        {successMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">{errorMsg}</p>
              {errorCode && (
                <p className="mt-0.5 font-mono text-xs text-red-600">
                  代碼：{errorCode}
                </p>
              )}
            </div>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                電子郵件
              </label>
              <input
                id="login-email"
                type="email"
                required
                maxLength={100}
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="例如：test@example.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                密碼
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="請輸入密碼"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  登入驗證中...
                </>
              ) : (
                '登入系統'
              )}
            </button>

            <div className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
              <p className="font-semibold text-slate-700">課堂測試帳號說明：</p>
              <p className="mt-1">
                課堂公開示範密碼：{' '}
                <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-slate-800">
                  {DEMO_PASSWORD_HINT}
                </code>
                （僅限課堂測試，勿作真實帳號使用）。
              </p>
              <ul className="mt-2 space-y-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <li
                    key={acc.email}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200"
                  >
                    <span className="break-all font-mono text-slate-800">
                      {acc.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginEmail(acc.email);
                        setErrorMsg(null);
                        setErrorCode(null);
                      }}
                      className="cursor-pointer rounded-lg bg-hsr-orange px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-hsr-orange-dark"
                    >
                      一鍵帶入信箱
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2">也可切換上方頁籤註冊新測試帳號。</p>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="reg-name"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                會員姓名（最長 50 字元）
              </label>
              <input
                id="reg-name"
                type="text"
                required
                maxLength={50}
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="請輸入姓名"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                電子郵件（ASCII，最長 100 字元）
              </label>
              <input
                id="reg-email"
                type="email"
                required
                maxLength={100}
                autoComplete="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="student@example.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                密碼（8–128 字元）
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="至少 8 個字元"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-hsr-orange focus:ring-2 focus:ring-hsr-orange/20 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-hsr-orange py-2.5 text-sm font-semibold text-white transition hover:bg-hsr-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  註冊送出中...
                </>
              ) : (
                '建立測試會員帳號'
              )}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
