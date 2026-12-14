import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  ChefHat,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Terminal,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { api, getErrorMessage } from '../lib/api';
import type { Restaurant, UserRole } from '../types';

export function LoginPage({ defaultRole }: { defaultRole?: UserRole }) {
  const {
    login,
    register,
    activateProperty,
    setupDeveloper,
    developerSetupRequired,
    platformSettings,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [mode, setMode] = useState<'login' | 'activate' | 'chef-request' | 'register'>('login');
  const [role, setRole] = useState<UserRole>(defaultRole || 'MANAGER');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedPropertyId, setSelectedPropertyId] = useState('');
  const [activationPropertyId, setActivationPropertyId] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // First-run Developer setup fields
  const [setupName, setSetupName] = useState('Platform Developer');
  const [setupEmail, setSetupEmail] = useState('developer@qresto.app');
  const [setupLoginId, setSetupLoginId] = useState('DEV-MASTER');
  const [setupPassword, setSetupPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [initSampleStaff, setInitSampleStaff] = useState(true);

  const [prevDefaultRole, setPrevDefaultRole] = useState<UserRole | undefined>(defaultRole);
  if (prevDefaultRole !== defaultRole) {
    setPrevDefaultRole(defaultRole);
    if (defaultRole) {
      setRole(defaultRole);
      if (defaultRole === 'CHEF' && mode !== 'login' && mode !== 'chef-request') {
        setMode('login');
      }
    }
  }

  const { data: properties = [] } = useQuery<Restaurant[]>({
    queryKey: ['login-properties'],
    enabled: mode === 'chef-request',
    queryFn: async () => {
      const res = await api.get('/restaurants');
      return res.data.restaurants || [];
    },
  });

  const effectivePropertyId = selectedPropertyId || properties[0]?.restaurantId || '';

  const redirect = searchParams.get('redirect');

  function redirectByRole(userRole: UserRole) {
    if (redirect) {
      navigate(redirect);
    } else if (userRole === 'DEVELOPER') {
      navigate('/developer');
    } else if (userRole === 'MANAGER') {
      navigate('/manager');
    } else if (userRole === 'CHEF') {
      navigate('/chef');
    } else {
      navigate('/menu/REST001/TABLE05');
    }
  }

  async function handleFirstRunSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const dev = await setupDeveloper({
        name: setupName.trim(),
        email: setupEmail.trim(),
        loginId: setupLoginId.trim() || 'DEV-MASTER',
        password: setupPassword,
        initializeDemoStaff: initSampleStaff,
      });
      redirectByRole(dev.role);
    } catch (err) {
      setError(getErrorMessage(err, 'Setup failed.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const loggedUser = await login(identifier.trim(), password, role);
        redirectByRole(loggedUser.role);
      } else if (mode === 'activate') {
        const managerUser = await activateProperty({
          restaurantId: activationPropertyId.trim().toUpperCase(),
          accessCode: activationCode.trim().toUpperCase(),
          name: name.trim(),
          email: identifier.trim(),
          password,
          phone: phone.trim(),
        });
        redirectByRole(managerUser.role);
      } else if (mode === 'chef-request') {
        if (!selectedPropertyId) {
          setError('Please select a hotel, hostel, or restaurant.');
          setLoading(false);
          return;
        }
        const res = await api.post('/auth/chef-request', {
          name: name.trim(),
          email: identifier.trim(),
          password,
          phone: phone.trim(),
          restaurantId: effectivePropertyId,
        });
        setSuccessMsg(
          res.data.message ||
            'Chef access request sent to the Property Manager. Once accepted, sign in with your email and password.'
        );
        setName('');
        setIdentifier('');
        setPassword('');
        setPhone('');
      } else {
        const created = await register({
          name: name.trim(),
          email: identifier.trim(),
          password,
          phone: phone.trim(),
        });
        redirectByRole(created.role);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  }

  if (developerSetupRequired && role === 'DEVELOPER') {
    return (
      <div className="flex min-h-[82vh] items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg rounded-3xl bg-white p-7 shadow-xl ring-1 ring-slate-200 space-y-5">
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-indigo-300 shadow-lg">
              <Terminal className="h-6 w-6" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
              Initialize {platformSettings.siteBrandName} Developer Console
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Set your Platform Developer password once to unlock all site controls and provision Manager IDs for Hotels, Hostels, and Restaurants.
            </p>
          </div>

          <form onSubmit={handleFirstRunSetup} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Developer Name</label>
                <input
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Developer Login ID</label>
                <input
                  required
                  value={setupLoginId}
                  onChange={(e) => setSetupLoginId(e.target.value.toUpperCase())}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm uppercase outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-slate-700">Developer Email</label>
              <input
                type="email"
                required
                value={setupEmail}
                onChange={(e) => setSetupEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-slate-700">
                  Choose Master Password (min 6 chars)
                </label>
                <button
                  type="button"
                  onClick={() => setShowSetupPassword(!showSetupPassword)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                >
                  {showSetupPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showSetupPassword ? 'Hide' : 'Review Password'}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showSetupPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Enter a strong password"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowSetupPassword(!showSetupPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title={showSetupPassword ? 'Hide password' : 'Review password'}
                >
                  {showSetupPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-2xl bg-indigo-50 p-3.5 text-xs text-indigo-900 ring-1 ring-indigo-200 cursor-pointer">
              <input
                type="checkbox"
                checked={initSampleStaff}
                onChange={(e) => setInitSampleStaff(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-indigo-600"
              />
              <span>
                <strong>Also activate sample Manager &amp; Chef accounts</strong> (
                <code>MGR-REST01</code>, <code>MGR-HOST01</code>, <code>MGR-HOTEL01</code>, and property Chefs) using this setup password so you can immediately test each portal.
              </span>
            </label>

            {error && (
              <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md hover:bg-slate-800 disabled:opacity-60"
            >
              {loading ? 'Initializing Platform...' : 'Activate Developer Console & Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isChefDedicated = defaultRole === 'CHEF';

  return (
    <div className="flex min-h-[82vh] items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl ring-1 ring-slate-200">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 text-white shadow-lg shadow-orange-500/25">
            {isChefDedicated || role === 'CHEF' ? (
              <ChefHat className="h-6 w-6" />
            ) : (
              <UtensilsCrossed className="h-6 w-6" />
            )}
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
            {mode === 'activate'
              ? 'Activate Your Property'
              : mode === 'chef-request'
              ? 'Request Chef Kitchen Access'
              : mode === 'register'
              ? 'Customer Registration'
              : isChefDedicated
              ? 'Chef Kitchen Sign In'
              : `Sign in to ${platformSettings.siteBrandName}`}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'activate'
              ? 'Enter the Property ID & Activation Key issued by the Platform Developer'
              : mode === 'chef-request'
              ? 'Submit your details to your Property Manager for approval'
              : mode === 'register'
              ? 'Create a customer account to track your orders across properties'
              : isChefDedicated
              ? 'Sign in with the email and password given by your Property Manager'
              : 'Separate portals for Property Managers, Platform Developer, Chefs & Guests'}
          </p>
        </div>

        {/* Mode tabs */}
        {isChefDedicated ? (
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setRole('CHEF');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Chef Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('chef-request');
                setRole('CHEF');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                mode === 'chef-request' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Request Chef Access
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-4 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-[11px] font-bold transition ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('activate');
                setRole('MANAGER');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-[11px] font-bold transition ${
                mode === 'activate' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Activate Key
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('chef-request');
                setRole('CHEF');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-[11px] font-bold transition ${
                mode === 'chef-request' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Chef Req
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setRole('CUSTOMER');
                setError('');
                setSuccessMsg('');
              }}
              className={`rounded-lg py-2 text-[11px] font-bold transition ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Guest Reg
            </button>
          </div>
        )}

        {mode === 'login' && !isChefDedicated && (
          <div className="mt-4 space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Select Portal Role
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'MANAGER', label: 'Manager', icon: Building2 },
                  { id: 'DEVELOPER', label: 'Developer', icon: Terminal },
                  { id: 'CHEF', label: 'Chef', icon: ChefHat },
                  { id: 'CUSTOMER', label: 'Guest', icon: UserCheck },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = role === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRole(item.id);
                      setError('');
                      setSuccessMsg('');
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-bold transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>

            {role === 'MANAGER' && (
              <div className="rounded-xl bg-emerald-50 p-3 text-[11px] text-emerald-900 ring-1 ring-emerald-200">
                <p className="font-bold flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5" /> Manager IDs (Single-Site Access)
                </p>
                <p className="mt-1 text-emerald-800">
                  Use the Manager Login ID issued by the Developer (e.g.{' '}
                  <button
                    type="button"
                    onClick={() => setIdentifier('MGR-HOTEL01')}
                    className="font-mono font-bold underline"
                  >
                    MGR-HOTEL01
                  </button>
                  ,{' '}
                  <button
                    type="button"
                    onClick={() => setIdentifier('MGR-HOST01')}
                    className="font-mono font-bold underline"
                  >
                    MGR-HOST01
                  </button>
                  , or{' '}
                  <button
                    type="button"
                    onClick={() => setIdentifier('MGR-REST01')}
                    className="font-mono font-bold underline"
                  >
                    MGR-REST01
                  </button>
                  ), or use <strong>Activate Key</strong> to claim a new Property ID.
                </p>
              </div>
            )}

            {role === 'DEVELOPER' && (
              <div className="rounded-xl bg-indigo-50 p-3 text-[11px] text-indigo-900 ring-1 ring-indigo-200">
                <p className="font-bold flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> Developer Root Control
                </p>
                <p className="mt-1 text-indigo-800">
                  Sign in with{' '}
                  <button
                    type="button"
                    onClick={() => setIdentifier('DEV-MASTER')}
                    className="font-mono font-bold underline"
                  >
                    DEV-MASTER
                  </button>{' '}
                  or your Developer email to access all sites and create Manager IDs.
                </p>
              </div>
            )}
          </div>
        )}

        {mode === 'login' && role === 'CHEF' && (
          <div className="mt-4 rounded-xl bg-amber-50 p-3 text-[11px] text-amber-900 ring-1 ring-amber-200">
            <p className="font-bold flex items-center gap-1">
              <ChefHat className="h-3.5 w-3.5" /> Kitchen Chef Credentials
            </p>
            <p className="mt-1 text-amber-800">
              Enter the <strong>Email and Password</strong> created for you by your Property Manager, or switch to <strong>Request Chef Access</strong> if you need approval.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'activate' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Property ID
                </label>
                <input
                  required
                  value={activationPropertyId}
                  onChange={(e) => setActivationPropertyId(e.target.value.toUpperCase())}
                  placeholder="e.g. HOTEL01"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm uppercase outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Activation Key
                </label>
                <input
                  required
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                  placeholder="KEY-XXXXXX"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm uppercase outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          )}

          {(mode === 'register' || mode === 'chef-request' || mode === 'activate') && (
            <>
              {mode === 'register' && !platformSettings.allowCustomerRegistration && (
                <div className="rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                  Customer self-registration is currently disabled by the Platform Developer. You can still order as a guest via any QR menu.
                </div>
              )}

              {mode === 'chef-request' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Select Property (Hotel / Hostel / Restaurant)
                  </label>
                  <select
                    required
                    value={effectivePropertyId}
                    onChange={(e) => setSelectedPropertyId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-amber-500"
                  >
                    {properties.length === 0 ? (
                      <option value="">Loading properties...</option>
                    ) : (
                      properties.map((p) => (
                        <option key={p.restaurantId} value={p.restaurantId}>
                          {p.name} ({p.type})
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Phone (optional)
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              {mode === 'login'
                ? role === 'CHEF'
                  ? 'Chef Email'
                  : 'Login ID or Email'
                : 'Email'}
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
              <input
                type={mode !== 'login' || role === 'CHEF' ? 'email' : 'text'}
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  mode === 'login'
                    ? role === 'MANAGER'
                      ? 'MGR-HOTEL01 or manager@hotel.com'
                      : role === 'DEVELOPER'
                      ? 'DEV-MASTER or developer@qresto.app'
                      : role === 'CHEF'
                      ? 'chef@property.com'
                      : 'Email address'
                    : role === 'CHEF'
                    ? 'chef@property.com'
                    : 'you@example.com'
                }
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-3.5 pl-10 text-sm outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Password</label>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900"
              >
                {showPassword ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {showPassword ? 'Hide' : 'Review Password'}
              </button>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-slate-400" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-10 text-sm outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title={showPassword ? 'Hide password' : 'Review password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (mode === 'register' && !platformSettings.allowCustomerRegistration)}
            className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'activate'
              ? 'Activate Property & Sign In'
              : mode === 'chef-request'
              ? 'Send Request to Property Manager'
              : mode === 'login'
              ? role === 'CHEF'
                ? 'Sign In to Chef Kitchen'
                : `Sign In to ${role} Portal`
              : 'Create Customer Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
