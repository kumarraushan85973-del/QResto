import { Check, Eye, EyeOff, Sparkles } from 'lucide-react';
import React, { useState } from 'react';

function calculatePasswordStrength(pass: string): {
  score: number;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  color: string;
} {
  if (!pass) return { score: 0, label: 'Weak', color: 'bg-slate-200 text-slate-500' };
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 10) score += 1;
  if (/[0-9]/.test(pass)) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/[^A-Za-z0-9]/.test(pass)) score += 1;

  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500 text-rose-700' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500 text-amber-700' };
  if (score === 3 || score === 4) return { score: 3, label: 'Good', color: 'bg-indigo-500 text-indigo-700' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500 text-emerald-700' };
}

function generateSuggestedPassword(prefix = 'Pass'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}#${rand}!${Math.floor(10 + Math.random() * 90)}`;
}

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  helperText?: string;
  showStrengthMeter?: boolean;
  onGenerateSuggested?: (suggested: string) => void;
  generatorPrefix?: string;
}

export function PasswordInput({
  label,
  helperText,
  showStrengthMeter = false,
  onGenerateSuggested,
  generatorPrefix,
  value,
  className = '',
  placeholder = '••••••••',
  ...props
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const passStr = String(value || '');
  const strength = calculatePasswordStrength(passStr);

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex items-center justify-between text-xs">
        {label && <label className="block font-bold text-slate-700">{label}</label>}
        {onGenerateSuggested && (
          <button
            type="button"
            onClick={() => onGenerateSuggested(generateSuggestedPassword(generatorPrefix))}
            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <Sparkles className="h-3 w-3" />
            Suggest Strong Password
          </button>
        )}
      </div>

      <div className="relative">
        <input
          {...props}
          type={showPassword ? 'text' : 'password'}
          value={value}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 pr-20 text-xs text-slate-900 transition focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            title={showPassword ? 'Hide password' : 'Review / show password'}
            aria-label={showPassword ? 'Hide password' : 'Review password'}
          >
            {showPassword ? (
              <>
                <EyeOff className="h-3.5 w-3.5 text-indigo-600" />
                <span className="text-[10px] text-slate-500">Hide</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 text-slate-500" />
                <span className="text-[10px] text-slate-500">Review</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showStrengthMeter && passStr.length > 0 && (
        <div className="space-y-1 pt-1 text-[10px]">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Password Review:</span>
            <span className="font-bold">
              {strength.label} ({passStr.length} chars)
            </span>
          </div>
          <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full bg-slate-100">
            {[1, 2, 3, 4].map((step) => (
              <div
                key={step}
                className={`flex-1 rounded-full transition-colors ${
                  step <= strength.score ? strength.color.split(' ')[0] : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-2 text-[10px] text-slate-500 pt-0.5">
            <span className={`inline-flex items-center gap-0.5 ${passStr.length >= 6 ? 'text-emerald-700 font-bold' : ''}`}>
              <Check className="h-2.5 w-2.5" /> 6+ chars
            </span>
            <span className={`inline-flex items-center gap-0.5 ${/[0-9]/.test(passStr) ? 'text-emerald-700 font-bold' : ''}`}>
              <Check className="h-2.5 w-2.5" /> number
            </span>
            <span className={`inline-flex items-center gap-0.5 ${/[A-Z]/.test(passStr) ? 'text-emerald-700 font-bold' : ''}`}>
              <Check className="h-2.5 w-2.5" /> capital
            </span>
          </div>
        </div>
      )}

      {helperText && <p className="text-[11px] text-slate-500">{helperText}</p>}
    </div>
  );
}
