import { startTunnel, type Tunnel } from 'untun';
import { env } from '../config/env.js';
import { isPublicInternetUrl } from '../utils/helpers.js';

export type TunnelStatus = 'stopped' | 'starting' | 'active' | 'error';

export interface PublicTunnelState {
  status: TunnelStatus;
  publicUrl: string | null;
  targetUrl: string | null;
  error: string | null;
  startedAt: string | null;
}

let activeTunnel: Tunnel | null = null;
let startPromise: Promise<PublicTunnelState> | null = null;

const state: PublicTunnelState = {
  status: 'stopped',
  publicUrl: null,
  targetUrl: null,
  error: null,
  startedAt: null,
};

function getFrontendPort(): number {
  try {
    const parsed = new URL(env.FRONTEND_URL);
    if (parsed.port) return Number(parsed.port);
  } catch {
    // ignore
  }
  return 5173;
}

async function isLocalHttpReachable(port: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(`http://127.0.0.1:${port}`, { signal: controller.signal });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveTunnelTargetUrl(explicitTargetUrl?: string): Promise<string> {
  if (explicitTargetUrl) return explicitTargetUrl;

  const frontendPort = getFrontendPort();
  // Wait briefly for Vite dev server on 5173 if both servers are booting together
  for (let i = 0; i < 12; i++) {
    if (await isLocalHttpReachable(frontendPort)) {
      return `http://127.0.0.1:${frontendPort}`;
    }
    if (i < 11) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  // Fallback to backend port (serves built frontend/dist in single-port mode)
  return `http://127.0.0.1:${env.PORT}`;
}

export function getTunnelState(): PublicTunnelState {
  return { ...state };
}

export async function startPublicTunnel(explicitTargetUrl?: string): Promise<PublicTunnelState> {
  if (state.status === 'active' && state.publicUrl) {
    return getTunnelState();
  }
  if (startPromise) {
    return startPromise;
  }

  startPromise = (async () => {
    state.status = 'starting';
    state.error = null;

    try {
      if (activeTunnel) {
        await activeTunnel.close().catch(() => undefined);
        activeTunnel = null;
      }

      const targetUrl = await resolveTunnelTargetUrl(explicitTargetUrl);
      state.targetUrl = targetUrl;

      const tunnel = await startTunnel({
        url: targetUrl,
        acceptCloudflareNotice: true,
      });

      if (!tunnel) {
        throw new Error('Could not initialize Cloudflare Quick Tunnel.');
      }

      activeTunnel = tunnel;
      const publicUrl = (await tunnel.getURL()).replace(/\/$/, '');
      state.status = 'active';
      state.publicUrl = publicUrl;
      state.error = null;
      state.startedAt = new Date().toISOString();

      console.log(`Public Cross-Network QR URL (4G/5G & Any Wi-Fi): ${publicUrl}`);
      return getTunnelState();
    } catch (err) {
      state.status = 'error';
      state.publicUrl = null;
      state.error = err instanceof Error ? err.message : 'Failed to start public tunnel.';
      console.warn(`Public tunnel unavailable (using local/LAN URL): ${state.error}`);
      return getTunnelState();
    } finally {
      startPromise = null;
    }
  })();

  return startPromise;
}

export async function stopPublicTunnel(): Promise<PublicTunnelState> {
  if (activeTunnel) {
    await activeTunnel.close().catch(() => undefined);
    activeTunnel = null;
  }
  state.status = 'stopped';
  state.publicUrl = null;
  state.targetUrl = null;
  state.error = null;
  state.startedAt = null;
  return getTunnelState();
}

export function autoStartPublicTunnelIfEnabled(): void {
  if (process.env.VITEST === 'true' || env.NODE_ENV === 'test') return;
  if (!env.PUBLIC_TUNNEL) return;
  if (isPublicInternetUrl(env.FRONTEND_URL)) return;
  void startPublicTunnel();
}
