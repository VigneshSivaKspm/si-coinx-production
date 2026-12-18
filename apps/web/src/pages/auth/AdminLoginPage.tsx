import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { SiLogo } from '../../components/common/SiLogo';
import { AlertCircle, ShieldCheck, LogIn, FlaskConical } from 'lucide-react';

/**
 * TESTING ONLY: the platform is still under development, so the admin sign-in form
 * is pre-filled with the seeded Super Admin account (see INITIAL_ADMIN_* in .env).
 * Set ADMIN_LOGIN_PREFILL to false (or delete these constants) before going live.
 */
const ADMIN_LOGIN_PREFILL = true;
const DEFAULT_ADMIN_EMAIL = 'admin123@gmail.com';
const DEFAULT_ADMIN_PASSWORD = 'admin@123';

export const AdminLoginPage: React.FC = () => {
  const [email, setEmail] = useState(ADMIN_LOGIN_PREFILL ? DEFAULT_ADMIN_EMAIL : '');
  const [password, setPassword] = useState(ADMIN_LOGIN_PREFILL ? DEFAULT_ADMIN_PASSWORD : '');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login, logout, user, isStaff } = useAuth();
  const navigate = useNavigate();

  // Standalone /admin/login URL while already signed in as staff: go to the portal.
  if (user && isStaff) return <Navigate to="/admin" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);
    try {
      const res = await login({ email, password });
      if (res.redirectTo !== '/admin') {
        await logout();
        setErrorMsg('This account is not an administrative staff account.');
        setIsLoading(false);
        return;
      }
      // At /admin the layout swaps to the portal by itself; /admin/login needs the redirect.
      if (window.location.pathname !== '/admin') navigate('/admin', { replace: true });
    } catch (err: any) {
      setErrorMsg(err.message || 'Login failed. Please verify your credentials.');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center py-12 px-4 bg-[#F7FAFF] relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-[#175CFF]/10 rounded-full blur-3xl -z-0 pointer-events-none" />

      <div className="w-full max-w-md space-y-6 relative z-10">
        <div className="text-center space-y-2">
          <SiLogo size="md" className="justify-center" />
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider bg-[#EDF4FF] text-[#123B9A] px-2.5 py-1 rounded-full border border-[#DFE8F5]">
            <ShieldCheck className="w-3 h-3" /> Admin Portal
          </div>
          <h1 className="text-2xl font-bold text-[#10213A] pt-1">Administrator sign in</h1>
          <p className="text-xs text-[#64748B]">For SI Coin staff only</p>
        </div>

        <div className="bg-white p-8 rounded-3xl border border-[#DFE8F5] shadow-card space-y-5">
          {ADMIN_LOGIN_PREFILL && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
              <FlaskConical className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>Testing mode: default admin credentials are pre-filled. Just press Sign In.</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#10213A] mb-1.5">Admin Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-[#DFE8F5] bg-[#F7FAFF] focus:bg-white focus:border-[#175CFF] focus:ring-2 focus:ring-[#175CFF]/15 transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#10213A] mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-[#DFE8F5] bg-[#F7FAFF] focus:bg-white focus:border-[#175CFF] focus:ring-2 focus:ring-[#175CFF]/15 transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-[#175CFF] hover:bg-[#123B9A] text-white text-xs font-semibold shadow-elevated transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>{isLoading ? 'Signing in...' : 'Sign In to Admin'}</span>
            </button>
          </form>

          <div className="pt-1 text-center text-xs text-[#64748B]">
            Not staff?{' '}
            <Link to="/login" className="font-semibold text-[#175CFF] hover:underline">
              Go to user sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
