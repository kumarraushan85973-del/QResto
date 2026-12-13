import { ChefHat, LayoutDashboard, LogOut, QrCode, UtensilsCrossed } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  // On customer QR menu routes, keep header ultra-clean mobile-first
  if (location.pathname.startsWith('/menu/')) {
    return null;
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-md shadow-orange-500/25">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              SmartServe <span className="text-orange-600">AI</span>
            </span>
            <p className="hidden text-[11px] font-medium text-slate-500 sm:block">
              QR Restaurant & Hostel Ordering
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/menu/REST001/TABLE05"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-orange-50 hover:text-orange-600 transition"
          >
            <QrCode className="h-4 w-4" />
            <span className="hidden sm:inline">Live Menu Demo</span>
            <span className="sm:hidden">Menu</span>
          </Link>

          <Link
            to="/chef"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold transition ${
              location.pathname.startsWith('/chef')
                ? 'bg-amber-100 text-amber-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ChefHat className="h-4 w-4" />
            Chef
          </Link>

          <Link
            to="/admin"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold transition ${
              location.pathname.startsWith('/admin')
                ? 'bg-indigo-100 text-indigo-800'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            {user?.isDeveloper ? 'Developer SaaS' : 'Admin'}
          </Link>

          {user ? (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3">
              <span className="hidden md:inline-block rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {user.name} ({user.isDeveloper ? 'Developer' : user.role === 'ADMIN' ? 'Manager' : user.role})
              </span>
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
