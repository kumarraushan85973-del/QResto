import { KeyRound, ShieldCheck, X } from 'lucide-react';
import React, { useState } from 'react';
import { useAuth } from '../context/useAuth';
import { api, getErrorMessage } from '../lib/api';
import { PasswordInput } from './PasswordInput';

interface PasswordReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function PasswordReviewModal({ isOpen, onClose, onToast }: PasswordReviewModalProps) {
  const { user, property } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match. Review and retype.');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      onToast('Password successfully updated and verified!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update password.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl ring-1 ring-slate-200">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Password &amp; Security Review
            </h2>
            <p className="text-xs text-slate-500">
              Review current credentials &amp; update your account password
            </p>
          </div>
        </div>

        {/* Current Account Summary */}
        <div className="my-4 rounded-2xl bg-slate-50 p-3.5 text-xs ring-1 ring-slate-200 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Account Role:</span>
            <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-bold text-indigo-800">
              {user.role}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">User Name:</span>
            <span className="font-bold text-slate-900">{user.name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Email:</span>
            <span className="text-slate-800 font-mono text-[11px]">{user.email}</span>
          </div>
          {user.loginId && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Login ID:</span>
              <span className="font-mono font-bold text-indigo-700">{user.loginId}</span>
            </div>
          )}
          {property && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Assigned Site:</span>
              <span className="font-semibold text-slate-800">
                {property.name} ({property.type})
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="mb-3 rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200">
            {error}
          </div>
        )}

        {/* Password Update Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <PasswordInput
            label="Current Password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter current password"
          />

          <PasswordInput
            label="New Password"
            required
            minLength={6}
            showStrengthMeter
            generatorPrefix={user.role === 'CHEF' ? 'Chef' : user.role === 'MANAGER' ? 'Mgr' : 'Dev'}
            onGenerateSuggested={(suggested) => {
              setNewPassword(suggested);
              setConfirmPassword(suggested);
            }}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 6 characters"
          />

          <PasswordInput
            label="Confirm New Password"
            required
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Retype new password"
            helperText={
              confirmPassword && newPassword === confirmPassword
                ? '✓ Passwords match!'
                : undefined
            }
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {loading ? 'Verifying...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
