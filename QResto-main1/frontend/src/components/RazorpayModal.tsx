import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { api, getErrorMessage } from '../lib/api';
import type { Order, PaymentMethod, RazorpaySessionPayload } from '../types';

interface RazorpayModalProps {
  order: Order;
  razorpay: RazorpaySessionPayload;
  onSuccess: (updatedOrder: Order) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const APP_META: Record<
  string,
  { label: string; short: string; accent: string; desc: string }
> = {
  GPAY: {
    label: 'Google Pay (GPay)',
    short: 'GPay',
    accent: 'from-blue-600 to-emerald-600',
    desc: 'Scan the UPI QR in Google Pay or tap Open in GPay on your phone.',
  },
  PAYTM: {
    label: 'Paytm UPI / Wallet',
    short: 'Paytm',
    accent: 'from-sky-600 to-indigo-700',
    desc: 'Scan the QR in Paytm App or tap Open in Paytm to complete payment.',
  },
  PHONEPE: {
    label: 'PhonePe UPI',
    short: 'PhonePe',
    accent: 'from-purple-700 to-indigo-800',
    desc: 'Scan the QR in PhonePe or launch PhonePe UPI directly on mobile.',
  },
  UPI: {
    label: 'BHIM / Any UPI App',
    short: 'UPI QR',
    accent: 'from-emerald-700 to-teal-800',
    desc: 'Works with GPay, Paytm, PhonePe, BHIM, Amazon Pay, or any bank UPI app.',
  },
  CARD: {
    label: 'Card / NetBanking',
    short: 'Card',
    accent: 'from-slate-800 to-indigo-950',
    desc: 'Visa, Mastercard, RuPay Debit/Credit cards & major Indian NetBanking.',
  },
  RAZORPAY: {
    label: 'Razorpay Checkout',
    short: 'Razorpay',
    accent: 'from-indigo-900 to-slate-950',
    desc: 'Pay seamlessly via UPI apps, Debit/Credit Card, or NetBanking.',
  },
};

export function RazorpayModal({ order, razorpay, onSuccess, onClose }: RazorpayModalProps) {
  const initialMethod: PaymentMethod = razorpay.paymentMethod || order.paymentMethod || 'UPI';
  const [selectedApp, setSelectedApp] = useState<PaymentMethod>(
    initialMethod === 'CASH' ? 'UPI' : initialMethod
  );
  const [session, setSession] = useState<RazorpaySessionPayload>(razorpay);
  const [utrRef, setUtrRef] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [switchingMethod, setSwitchingMethod] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const meta = APP_META[selectedApp] || APP_META.UPI;
  const isUpiMode = ['GPAY', 'PAYTM', 'PHONEPE', 'UPI'].includes(selectedApp);

  async function handleSwitchMethod(nextMethod: PaymentMethod) {
    setSelectedApp(nextMethod);
    setError('');
    setSwitchingMethod(true);
    try {
      const res = await api.post(`/orders/${order.orderId}/payment-session`, {
        restaurantId: order.restaurantId,
        tableOrRoomId: order.tableOrRoomId,
        paymentMethod: nextMethod,
      });
      if (res.data.razorpay) {
        setSession(res.data.razorpay);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not switch payment mode.'));
    } finally {
      setSwitchingMethod(false);
    }
  }

  async function handleCopyUpi() {
    if (!session.upiId) return;
    try {
      await navigator.clipboard.writeText(session.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard may be blocked in insecure HTTP context on LAN
    }
  }

  async function handlePayNow() {
    setProcessing(true);
    setError('');
    try {
      if (session.mode === 'live' && !isUpiMode) {
        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          throw new Error('Could not load Razorpay Checkout SDK. Please check your internet connection.');
        }

        const rzp = new window.Razorpay({
          key: session.keyId,
          amount: session.amountPaise,
          currency: session.currency,
          name: 'SmartServe AI',
          description: `Order ${order.orderId} (${order.locationLabel})`,
          order_id: session.razorpayOrderId,
          prefill: {
            name: order.customerName,
            contact: order.customerPhone || undefined,
          },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const res = await api.post(`/orders/${order.orderId}/verify-payment`, {
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              });
              onSuccess(res.data.order);
            } catch (err) {
              setError(getErrorMessage(err, 'Live payment signature verification failed.'));
              setProcessing(false);
            }
          },
          modal: {
            ondismiss: () => setProcessing(false),
          },
        });
        rzp.open();
        return;
      }

      const cleanedUtr = utrRef.trim().replace(/[^A-Za-z0-9_-]/g, '');
      const paymentId = cleanedUtr
        ? `upi_${selectedApp.toLowerCase()}_${cleanedUtr}`
        : `pay_${selectedApp.toLowerCase()}_${Date.now()}`;

      const res = await api.post(`/orders/${order.orderId}/verify-payment`, {
        razorpayOrderId: session.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: 'DEMO_VERIFIED_SIGNATURE',
      });
      onSuccess(res.data.order);
    } catch (err) {
      setError(getErrorMessage(err, 'Payment verification failed.'));
      setProcessing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className={`flex items-center justify-between bg-gradient-to-r ${meta.accent} px-5 py-4 text-white`}>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/85">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              {meta.label} · {session.mode === 'demo' ? 'Test / UPI QR' : 'Live'}
            </div>
            <h3 className="mt-0.5 text-lg font-bold">
              Order {order.orderId} · {order.locationLabel}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Close payment modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
            <span className="text-sm font-medium text-slate-600">Total Payable</span>
            <span className="text-2xl font-extrabold text-slate-900">
              ₹{order.totalAmount.toFixed(2)}
            </span>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Choose Payment App / Mode
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'GPAY', label: 'GPay', icon: Smartphone },
                  { id: 'PAYTM', label: 'Paytm', icon: Smartphone },
                  { id: 'PHONEPE', label: 'PhonePe', icon: Smartphone },
                  { id: 'UPI', label: 'Any UPI QR', icon: QrCode },
                  { id: 'CARD', label: 'Card', icon: CreditCard },
                  { id: 'RAZORPAY', label: 'Razorpay', icon: ShieldCheck },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = selectedApp === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={switchingMethod || processing}
                    onClick={() => handleSwitchMethod(opt.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-xs font-bold transition ${
                      active
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isUpiMode && session.upiQrDataUrl ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center space-y-3">
              <p className="text-xs font-semibold text-slate-700">{meta.desc}</p>
              <div className="inline-block rounded-2xl bg-white p-2.5 shadow-sm ring-1 ring-slate-200">
                <img
                  src={session.upiQrDataUrl}
                  alt="UPI Payment QR Code"
                  className="mx-auto h-44 w-44"
                />
              </div>

              {session.upiId && (
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="rounded-lg bg-white px-2.5 py-1 font-mono font-semibold text-slate-700 ring-1 ring-slate-200">
                    UPI ID: {session.upiId}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    {copiedUpi ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedUpi ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {session.upiIntentUrl && (
                <a
                  href={session.upiIntentUrl}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in {meta.short} / UPI App
                </a>
              )}

              <div className="text-left">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  UPI Reference / UTR Number (optional)
                </label>
                <input
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  placeholder="e.g. 412890123456"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-900">
              {meta.desc}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={processing || switchingMethod}
            onClick={handlePayNow}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {processing
              ? 'Verifying Payment...'
              : isUpiMode
                ? `I Have Paid ₹${order.totalAmount.toFixed(2)} via ${meta.short}`
                : `Pay ₹${order.totalAmount.toFixed(2)} Now`}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Pay Later / Complete from Orders Drawer
          </button>
        </div>
      </div>
    </div>
  );
}
