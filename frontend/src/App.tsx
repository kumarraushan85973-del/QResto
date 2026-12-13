import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';

const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const ChefDashboardPage = lazy(() =>
  import('./pages/ChefDashboardPage').then((m) => ({ default: m.ChefDashboardPage }))
);
const CustomerMenuPage = lazy(() =>
  import('./pages/CustomerMenuPage').then((m) => ({ default: m.CustomerMenuPage }))
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: (failureCount, error: any) => {
        const status = error?.response?.status;
        if (status && status >= 400 && status < 500) return false;
        return failureCount < 3;
      },
      retryDelay: (attemptIndex) => Math.min(1000 * (attemptIndex + 1), 3000),
    },
  },
});

function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6 text-sm font-medium text-slate-500">
      Loading SmartServe AI...
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Navbar />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/menu/:restaurantId/:tableId" element={<CustomerMenuPage />} />
              <Route path="/menu/:restaurantId" element={<CustomerMenuPage />} />
              <Route path="/chef" element={<ChefDashboardPage />} />
              <Route path="/chef/login" element={<LoginPage defaultRole="CHEF" />} />
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/login" element={<LoginPage defaultRole="ADMIN" />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
