import { useQuery } from '@tanstack/react-query';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Building2,
  Camera,
  Check,
  ChefHat,
  Clock,
  Copy,
  Download,
  Globe,
  KeyRound,
  Maximize2,
  QrCode,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { api } from '../lib/api';
import type { QrCodeItem, QrNetworkInfo, Restaurant } from '../types';

export function LandingPage() {
  const navigate = useNavigate();
  const { platformSettings, developerSetupRequired } = useAuth();
  const [selectedRestId, setSelectedRestId] = useState('REST001');
  const [qrInput, setQrInput] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanningCam, setScanningCam] = useState(false);
  const [enlargedQr, setEnlargedQr] = useState<QrCodeItem | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanActiveRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: restaurants = [] } = useQuery<Restaurant[]>({
    queryKey: ['restaurants'],
    enabled: platformSettings.allowPublicDirectory,
    queryFn: async () => {
      const res = await api.get('/restaurants');
      return res.data.restaurants;
    },
  });

  const { data: qrBundle } = useQuery<{ qrCodes: QrCodeItem[]; networkInfo?: QrNetworkInfo }>({
    queryKey: ['qr-codes', selectedRestId],
    enabled: platformSettings.allowPublicDirectory,
    refetchInterval: (q) => (q.state.data?.networkInfo?.tunnel?.status === 'starting' ? 2500 : false),
    queryFn: async () => {
      const res = await api.get(`/qr/restaurant/${selectedRestId}`);
      return { qrCodes: res.data.qrCodes || [], networkInfo: res.data.networkInfo };
    },
  });

  const qrCodes = qrBundle?.qrCodes || [];
  const networkInfo = qrBundle?.networkInfo;

  function stopCameraScan() {
    scanActiveRef.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setScanningCam(false);
  }

  useEffect(() => {
    return () => {
      scanActiveRef.current = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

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
      if (/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(trimmed)) {
        navigate(`/menu/${trimmed.toUpperCase()}`);
        return;
      }
      setScanError('Enter a valid QR menu path like /menu/REST001/TABLE05 or HOTEL001/H1_SUITE101.');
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
      setScanError('Camera access requires HTTPS or localhost. Try uploading a QR image or pasting the link.');
      return;
    }

    try {
      setScanningCam(true);
      scanActiveRef.current = true;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const poll = () => {
        if (!scanActiveRef.current || !videoRef.current) return;
        const vid = videoRef.current;
        try {
          if (vid.readyState >= vid.HAVE_ENOUGH_DATA && vid.videoWidth > 0 && ctx) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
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
      {platformSettings.maintenanceMode && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-center text-xs font-bold text-amber-900">
          <AlertTriangle className="mr-1.5 inline h-4 w-4 text-amber-600" />
          {platformSettings.maintenanceMessage}
        </div>
      )}

      {developerSetupRequired && (
        <div className="bg-indigo-600 px-4 py-2.5 text-center text-xs font-bold text-white">
          First-time setup ready:{' '}
          <Link to="/developer/login" className="underline">
            Click here to activate your Platform Developer ID
          </Link>{' '}
          and unlock all Manager portals.
        </div>
      )}

      {/* Hero */}
      <section className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-orange-100 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-orange-700">
              <Sparkles className="h-3.5 w-3.5" />
              Hotel · Hostel · Restaurant QR Ordering
            </div>

            <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Scan Table or Room QR.{' '}
              <span className="bg-gradient-to-r from-orange-600 to-rose-600 bg-clip-text text-transparent">
                Order Instantly.
              </span>{' '}
              Control Every Site.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {platformSettings.siteBrandName} gives the Platform Developer complete control over all sites and Manager ID provisioning, while each Property Manager controls strictly their own hotel, hostel, or restaurant.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/menu/REST001/TABLE05"
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-600/25 transition hover:bg-orange-700"
              >
                <QrCode className="h-4 w-4" />
                Open Live QR Menu
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/manager"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-5 py-3 text-sm font-bold text-emerald-900 transition hover:bg-emerald-100"
              >
                <Building2 className="h-4 w-4 text-emerald-700" />
                Manager Portal
              </Link>
              <Link
                to="/developer"
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                <Terminal className="h-4 w-4 text-indigo-300" />
                Developer Console
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4">
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <Terminal className="h-5 w-5 text-indigo-600" />
                <p className="mt-2 text-sm font-bold text-slate-900">Developer Axis</p>
                <p className="text-xs text-slate-500">All sites, global flags &amp; Manager IDs</p>
              </div>
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <Building2 className="h-5 w-5 text-emerald-600" />
                <p className="mt-2 text-sm font-bold text-slate-900">Own-Site Manager</p>
                <p className="text-xs text-slate-500">Isolated per Hotel, Hostel or Bistro</p>
              </div>
              <div className="rounded-xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
                <Zap className="h-5 w-5 text-orange-500" />
                <p className="mt-2 text-sm font-bold text-slate-900">Live Kitchen Sync</p>
                <p className="text-xs text-slate-500">Socket.IO real-time order tracking</p>
              </div>
            </div>
          </div>

          {/* Interactive QR Launcher & jsQR Camera/Image Scanner */}
          <div className="rounded-3xl bg-white p-6 shadow-xl ring-1 ring-slate-200/90 space-y-4">
            {platformSettings.allowPublicDirectory ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Interactive QR Launcher &amp; Scanner
                    </h2>
                    <p className="text-xs text-slate-500">
                      Scan with your camera, upload a QR image, or click any table/room QR card
                    </p>
                  </div>
                  <select
                    value={selectedRestId}
                    onChange={(e) => setSelectedRestId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {restaurants.map((r) => (
                      <option key={r.restaurantId} value={r.restaurantId}>
                        [{r.type}] {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                {networkInfo && (
                  <div
                    className={`flex items-start gap-2.5 rounded-2xl p-3 text-xs ring-1 ${
                      networkInfo.isPublicInternetReachable
                        ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                        : 'bg-slate-50 text-slate-700 ring-slate-200'
                    }`}
                  >
                    <Globe className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">
                        {networkInfo.isPublicInternetReachable
                          ? 'Worldwide 4G/5G QR Link Active'
                          : networkInfo.tunnel?.status === 'starting'
                          ? 'Starting Public QR Tunnel...'
                          : 'QR Base URL'}
                      </p>
                      <p className="truncate font-mono text-[11px]">{networkInfo.recommendedBaseUrl}</p>
                    </div>
                  </div>
                )}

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
                    placeholder="Paste QR link or code (e.g. HOTEL001/H1_SUITE101)"
                    className="flex-1 min-w-[160px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-orange-500 focus:bg-white"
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
                    {scanningCam ? 'Stop' : 'Camera'}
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
                    Image
                  </button>
                </form>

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
                        title="Click to enlarge QR code"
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
              </>
            ) : (
              <div className="py-12 text-center space-y-2">
                <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" />
                <p className="font-display text-base font-bold text-slate-800">
                  Public Directory Hidden
                </p>
                <p className="text-xs text-slate-500">
                  Scan a direct property QR code or sign in through the Manager or Developer portal.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4 Dedicated Role Portals */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <Utensils className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Guest QR Ordering
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Auto-detects Hotel suite, Hostel room, or Bistro table. Browse live menus, pay via GPay/UPI/Razorpay or cash, and track kitchen prep.
            </p>
            <Link
              to="/menu/HOTEL001/H1_SUITE101"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-orange-600 hover:text-orange-700"
            >
              Try Hotel Suite QR <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ChefHat className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Chef Kitchen Portal
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Dedicated live ticket board for kitchen staff. Log in with the email and password provided by your Property Manager, or request Chef access.
            </p>
            <Link
              to="/chef"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-bold text-amber-700 hover:text-amber-800"
            >
              Open Chef Kitchen <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-emerald-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Building2 className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
              Manager Dashboard
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Separate portal for Hotel, Hostel, and Restaurant managers. Log in with your Manager ID or Activation Key to control ONLY your own property.
            </p>
            <div className="mt-3 rounded-xl bg-emerald-50 p-2.5 text-[11px] text-emerald-900">
              <KeyRound className="mr-1 inline h-3 w-3" />
              IDs: <code>MGR-HOTEL01</code> · <code>MGR-HOST01</code> · <code>MGR-REST01</code>
            </div>
            <Link
              to="/manager"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 hover:text-emerald-800"
            >
              Open Manager Portal <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="rounded-2xl bg-slate-900 p-6 text-white shadow-md">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30">
              <Terminal className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-display text-lg font-bold text-white">
              Developer Control Center
            </h3>
            <p className="mt-1.5 text-sm text-slate-300">
              Master control across every site axis. Issue Property Activation Keys, provision Manager IDs, toggle global flags, and inspect any site.
            </p>
            <div className="mt-3 rounded-xl bg-white/10 p-2.5 text-[11px] text-indigo-200">
              <Clock className="mr-1 inline h-3 w-3" />
              Root ID: <code>DEV-MASTER</code>
            </div>
            <Link
              to="/developer"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-indigo-300 hover:text-indigo-200"
            >
              Open Developer Console <ArrowRight className="h-4 w-4" />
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
                    await navigator.clipboard?.writeText(link);
                    setCopiedUrl(true);
                    setTimeout(() => setCopiedUrl(false), 1800);
                  } catch {
                    // ignore clipboard refusal on HTTP LAN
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
