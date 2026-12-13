import { useQuery } from '@tanstack/react-query';
import jsQR from 'jsqr';
import {
  ArrowRight,
  BedDouble,
  Camera,
  Check,
  ChefHat,
  Clock,
  Copy,
  Download,
  LayoutDashboard,
  Maximize2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Store,
  Upload,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { QrCodeItem, QrNetworkInfo, Restaurant } from '../types';

export function LandingPage() {
  const navigate = useNavigate();
  const [selectedRestId, setSelectedRestId] = useState('REST001');
  const [qrInput, setQrInput] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanningCam, setScanningCam] = useState(false);
  const [enlargedQr, setEnlargedQr] = useState<QrCodeItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanActiveRef = useRef(false);

  const stopCameraScan = useCallback(() => {
    scanActiveRef.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanningCam(false);
  }, []);

  useEffect(() => stopCameraScan, [stopCameraScan]);

  const { data: restaurants = [] } = useQuery<Restaurant[]>({
    queryKey: ['restaurants'],
    queryFn: async () => {
      const res = await api.get('/restaurants');
      return res.data.restaurants;
    },
  });

  const { data: qrBundle } = useQuery<{ qrCodes: QrCodeItem[]; networkInfo?: QrNetworkInfo }>({
    queryKey: ['qr-codes', selectedRestId],
    refetchInterval: (query) => {
      const st = query.state.data?.networkInfo?.tunnel?.status;
      return st === 'starting' ? 3000 : false;
    },
    queryFn: async () => {
      const res = await api.get(`/qr/restaurant/${selectedRestId}`);
      return res.data;
    },
  });
  const qrCodes = qrBundle?.qrCodes || [];
  const networkInfo = qrBundle?.networkInfo;

  function navigateFromQrValue(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const parsed = new URL(trimmed);
        if (parsed.pathname.startsWith('/menu/')) {
          navigate(parsed.pathname);
          return;
        }
      }
      if (trimmed.startsWith('/menu/')) {
        navigate(trimmed);
        return;
      }
      // Support shorthand like REST001/TABLE05
      if (/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(trimmed)) {
        navigate(`/menu/${trimmed.toUpperCase()}`);
        return;
      }
      setScanError('Enter a valid QR menu path like /menu/REST001/TABLE05 or REST001/TABLE05.');
    } catch {
      setScanError('Could not parse QR URL. Example: /menu/REST001/TABLE05');
    }
  }

  async function handleStartCameraScan() {
    setScanError('');
    if (scanningCam) {
      stopCameraScan();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(
        'Camera access requires HTTPS or localhost. You can also upload a QR photo or paste a /menu/REST001/TABLE05 link below.'
      );
      return;
    }

    try {
      setScanningCam(true);
      scanActiveRef.current = true;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const BarcodeDetectorCtor = (window as any).BarcodeDetector;
      const detector = BarcodeDetectorCtor
        ? new BarcodeDetectorCtor({ formats: ['qr_code'] })
        : null;

      const poll = async () => {
        if (!scanActiveRef.current || !videoRef.current) return;
        const video = videoRef.current;
        try {
          if (detector && video.readyState >= 2) {
            const codes = await detector.detect(video);
            if (codes.length > 0 && codes[0].rawValue) {
              stopCameraScan();
              navigateFromQrValue(codes[0].rawValue);
              return;
            }
          }
          if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
            if (!canvasRef.current) {
              canvasRef.current = document.createElement('canvas');
            }
            const canvas = canvasRef.current;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data) {
                stopCameraScan();
                navigateFromQrValue(decoded.data);
                return;
              }
            }
          }
        } catch {
          // ignore per-frame decoding error
        }
        if (scanActiveRef.current) requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    } catch {
      stopCameraScan();
      setScanError('Camera access was denied or unavailable on this browser.');
    }
  }

  async function handleQrImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not read image'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        setScanError('No valid QR code found in the selected image.');
        return;
      }
      navigateFromQrValue(decoded.data);
    } catch {
      setScanError('Could not decode QR code from image.');
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-orange-50/60 via-white to-slate-50">
      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-orange-100 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-700">
              <Sparkles className="h-3.5 w-3.5" />
              Zero-Wait QR Dining & Hostel Ordering
            </div>
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Scan Table QR.{' '}
              <span className="bg-gradient-to-r from-orange-600 to-rose-600 bg-clip-text text-transparent">
                Order Instantly.
              </span>{' '}
              Track Live.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              SmartServe AI connects diners and hostel residents directly with the kitchen.
              Real-time menu availability, live preparation tracking, Razorpay & cash payments,
              and multi-restaurant SaaS dashboards.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/menu/REST001/TABLE05"
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-600/25 transition hover:bg-orange-700"
              >
                <QrCode className="h-4 w-4" />
                Open Table 05 Live Menu
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/chef"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
              >
                <ChefHat className="h-4 w-4 text-amber-600" />
                Chef Dashboard
              </Link>
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-50"
              >
                <LayoutDashboard className="h-4 w-4 text-indigo-600" />
                Owner Admin
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4">
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <Zap className="h-5 w-5 text-orange-500" />
                <p className="mt-2 text-sm font-bold text-slate-900">Real-Time Sync</p>
                <p className="text-xs text-slate-500">Chef updates reflect instantly via Socket.IO</p>
              </div>
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <Clock className="h-5 w-5 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-slate-900">Live ETA</p>
                <p className="text-xs text-slate-500">Calculated from dish prep + kitchen load</p>
              </div>
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <ShieldCheck className="h-5 w-5 text-indigo-500" />
                <p className="mt-2 text-sm font-bold text-slate-900">Multi-Tenant</p>
                <p className="text-xs text-slate-500">Hotels, restaurants, hostels & cafeterias</p>
              </div>
            </div>
          </div>

          {/* Interactive QR Code Scanner / Simulator Card */}
          <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-200/90 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Interactive QR Launcher & Scanner
                </h2>
                <p className="text-xs text-slate-500">
                  Scan with your camera, enter a QR path, or click any table/room QR card
                </p>
              </div>
              <select
                value={selectedRestId}
                onChange={(e) => setSelectedRestId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                {restaurants.map((r) => (
                  <option key={r.restaurantId} value={r.restaurantId}>
                    {r.name} ({r.restaurantId})
                  </option>
                ))}
              </select>
            </div>

            {/* Quick QR Path / Camera Scanner */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setScanError('');
                navigateFromQrValue(qrInput);
              }}
              className="flex flex-wrap gap-2"
            >
              <input
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste QR link or code (e.g. REST001/TABLE05)"
                className="flex-1 min-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-orange-500 focus:bg-white"
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                Open QR
              </button>
              <button
                type="button"
                onClick={handleStartCameraScan}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-2 text-xs font-bold text-orange-700 ring-1 ring-orange-200 hover:bg-orange-100"
              >
                <Camera className="h-3.5 w-3.5" />
                {scanningCam ? 'Stop Camera' : 'Scan Camera'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleQrImageUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <Upload className="h-3.5 w-3.5" />
                QR Photo
              </button>
            </form>
            {networkInfo?.isPublicInternetReachable ? (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                Worldwide Internet QR active on <span className="font-mono font-bold">{networkInfo.recommendedBaseUrl}</span> — customers on mobile 4G/5G or any Wi-Fi can scan &amp; order from anywhere.
              </p>
            ) : networkInfo?.tunnel?.status === 'starting' ? (
              <p className="rounded-xl bg-indigo-50 px-3 py-2 text-[11px] font-medium text-indigo-800 ring-1 ring-indigo-200">
                Connecting public internet QR tunnel so customers on 4G/5G (without same Wi-Fi) can scan...
              </p>
            ) : networkInfo?.hasLanAccess ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                Currently using local Wi-Fi URL (<span className="font-mono font-bold">{networkInfo.recommendedBaseUrl}</span>). For customers without same Wi-Fi (4G/5G), sign in as Admin &rarr; QR Tab &rarr; Go Live on Any Network.
              </p>
            ) : null}

            {scanningCam && (
              <div className="overflow-hidden rounded-2xl border border-orange-200 bg-slate-900">
                <video ref={videoRef} className="h-44 w-full object-cover" muted playsInline />
              </div>
            )}

            {scanError && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
                {scanError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {qrCodes.map((qr) => (
                <div
                  key={qr.qrId}
                  className="group flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-center transition hover:border-orange-300 hover:bg-orange-50/40 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => setEnlargedQr(qr)}
                    className="relative rounded-xl focus:outline-none"
                    title="Enlarge QR so another phone can scan it"
                  >
                    <img
                      src={qr.qrDataUrl}
                      alt={`QR for ${qr.targetLabel}`}
                      className="h-24 w-24 rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200/60 transition group-hover:scale-105"
                    />
                    <span className="absolute right-1 bottom-1 rounded-md bg-slate-900/80 p-1 text-white opacity-0 transition group-hover:opacity-100">
                      <Maximize2 className="h-3 w-3" />
                    </span>
                  </button>
                  <div className="mt-2.5 flex items-center gap-1 text-xs font-bold text-slate-900">
                    {qr.targetType === 'ROOM' ? (
                      <BedDouble className="h-3.5 w-3.5 text-indigo-500" />
                    ) : (
                      <Utensils className="h-3.5 w-3.5 text-orange-500" />
                    )}
                    {qr.targetLabel}
                  </div>
                  <div className="mt-2 flex w-full gap-1.5">
                    <Link
                      to={qr.targetUrl}
                      className="flex-1 rounded-lg bg-orange-600 py-1 text-[10px] font-bold text-white hover:bg-orange-700"
                    >
                      Open
                    </Link>
                    <button
                      type="button"
                      onClick={() => setEnlargedQr(qr)}
                      className="flex-1 rounded-lg bg-white py-1 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      Scan QR
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Role Portals & Quick Demo Accounts */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <Utensils className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Customer QR Ordering
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Auto-detects restaurant & table/room. Browse categories, check live stock, pay via
              Razorpay or Cash, rate dishes, call staff, and track cooking live.
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <strong>Customer Account (optional):</strong>
              <br />
              <code>customer@smartserve.ai</code> / <code>customer123</code>
            </div>
            <Link
              to="/menu/REST001/TABLE05"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-orange-600 hover:text-orange-700"
            >
              Try Table 05 Menu <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ChefHat className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Chef Kitchen Dashboard
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Receive instant order alerts, update order preparation statuses, edit dish codes &
              prices, manage stock, upload photos, and toggle availability in real time.
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <strong>Chef Demo Login:</strong>
              <br />
              <code>chef@smartserve.ai</code> / <code>chef123</code>
            </div>
            <Link
              to="/chef"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-amber-700 hover:text-amber-800"
            >
              Open Chef Portal <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Store className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Owner / Admin SaaS Console
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Create restaurants, manage chef & customer roles, generate downloadable QR codes,
              manage payments & refunds, and analyze revenue with Recharts.
            </p>
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <strong>Admin Demo Login:</strong>
              <br />
              <code>admin@smartserve.ai</code> / <code>admin123</code>
            </div>
            <Link
              to="/admin"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-indigo-700 hover:text-indigo-800"
            >
              Open Admin Console <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {enlargedQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Scan From Any Phone
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {enlargedQr.targetLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEnlargedQr(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close QR modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="inline-block rounded-2xl border border-slate-200 bg-white p-3 shadow-inner">
              <img
                src={enlargedQr.qrDataUrl}
                alt={`Large QR for ${enlargedQr.targetLabel}`}
                className="mx-auto h-64 w-64"
              />
            </div>

            <p className="break-all rounded-xl bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200">
              {enlargedQr.fullUrl || enlargedQr.targetUrl}
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const link = enlargedQr.fullUrl || `${window.location.origin}${enlargedQr.targetUrl}`;
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1800);
                  } catch {
                    // ignore clipboard rejection on HTTP LAN
                  }
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedUrl ? 'Copied' : 'Copy URL'}
              </button>
              <a
                href={enlargedQr.qrDataUrl}
                download={`${enlargedQr.restaurantId}-${enlargedQr.targetId}-QR.png`}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white hover:bg-orange-700"
              >
                <Download className="h-3.5 w-3.5" /> Save PNG
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
