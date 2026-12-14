import {
  Building2,
  ChefHat,
  KeyRound,
  LogOut,
  QrCode,
  Terminal,
  UtensilsCrossed,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { PasswordReviewModal } from './PasswordReviewModal';

export function Navbar() {
  const { user, logout, platformSettings } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [showPasswordReview, setShowPasswordReview] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function handleToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 4000);
  }

  // Keep customer QR menu mobile-first
  if (location.pathname.startsWith('/menu/')) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl">
          {toast}
        </div>
      )}
      <PasswordReviewModal
        isOpen={showPasswordReview}
        onClose={() => setShowPasswordReview(false)}
        onToast={handleToast}
      />
      {platformSettings.supportBanner && (
        <div className="bg-slate-900 px-4 py-1.5 text-center text-[11px] font-semibold text-slate-100">
          {platformSettings.supportBanner}
        </div>
      )}
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-md shadow-orange-500/25">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              {platformSettings.siteBrandName}
            </span>
            <p className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Hotel · Hostel · Restaurant QR Platform
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2.5">
          <Link
            to="/menu/REST001/TABLE05"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-orange-50 hover:text-orange-600 transition"
          >
            <QrCode className="h-4 w-4" />
            <span className="hidden sm:inline">Menu Demo</span>
            <span className="sm:hidden">Menu</span>
          </Link>

          <Link
            to="/chef"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold transition ${
              location.pathname.startsWith('/chef')
                ? 'bg-amber-100 text-amber-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ChefHat className="h-4 w-4" />
            Chef
          </Link>

          <Link
            to="/manager"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold transition ${
              location.pathname.startsWith('/manager')
                ? 'bg-emerald-100 text-emerald-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Building2 className="h-4 w-4" />
            Manager
          </Link>

          <Link
            to="/developer"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold transition ${
              location.pathname.startsWith('/developer')
                ? 'bg-indigo-100 text-indigo-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Terminal className="h-4 w-4" />
            Developer
          </Link>

          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2 border-l border-slate-200 pl-2 sm:pl-3">
              <span className="hidden md:inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {user.role === 'DEVELOPER'
                  ? `${user.loginId || user.name} (Developer)`
                  : `${user.name} (${
                      user.role === 'MANAGER'
                        ? 'Manager'
                        : user.role === 'CHEF'
                        ? 'Chef'
                        : 'Guest'
                    })`}
              </span>
              <button
                type="button"
                onClick={() => setShowPasswordReview(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
                title="Review & Change Password"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Password Review</span>
              </button>
              <button
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              Sign In
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
