import { WebXRCapabilities, XREnvironmentMode } from './xrTypes';

export interface XRLaunchParams {
  launchXRDirectly: boolean;
  preferredEnv: XREnvironmentMode;
  autoGuestMode: boolean;
}

export function detectHeadsetHint(): {
  likelyHeadsetBrowser: boolean;
  headsetPlatformHint: string | null;
} {
  if (typeof navigator === 'undefined') {
    return { likelyHeadsetBrowser: false, headsetPlatformHint: null };
  }
  const ua = navigator.userAgent || '';
  if (/OculusBrowser|Quest/i.test(ua)) {
    const model = /Quest 3S/i.test(ua)
      ? 'Meta Quest 3S'
      : /Quest 3/i.test(ua)
      ? 'Meta Quest 3'
      : /Quest Pro/i.test(ua)
      ? 'Meta Quest Pro'
      : /Quest 2/i.test(ua)
      ? 'Meta Quest 2'
      : 'Meta Quest Headset';
    return { likelyHeadsetBrowser: true, headsetPlatformHint: model };
  }
  if (/Pico/i.test(ua)) {
    return { likelyHeadsetBrowser: true, headsetPlatformHint: 'Pico VR Headset' };
  }
  if (/Apple Vision|visionOS/i.test(ua)) {
    return { likelyHeadsetBrowser: true, headsetPlatformHint: 'Apple Vision Pro' };
  }
  // iPadOS/Safari on Vision Pro often presents as Macintosh with AppleWebKit
  if (typeof window !== 'undefined' && 'xr' in navigator && /Macintosh/i.test(ua) && navigator.maxTouchPoints === 0) {
    return { likelyHeadsetBrowser: false, headsetPlatformHint: null };
  }
  return { likelyHeadsetBrowser: false, headsetPlatformHint: null };
}

export async function probeWebXRCapabilities(): Promise<WebXRCapabilities> {
  const { likelyHeadsetBrowser, headsetPlatformHint } = detectHeadsetHint();
  if (typeof navigator === 'undefined' || !('xr' in navigator) || !navigator.xr) {
    return {
      checked: true,
      hasNavigatorXR: false,
      supportsImmersiveVR: false,
      supportsImmersiveAR: false,
      likelyHeadsetBrowser,
      headsetPlatformHint,
    };
  }

  let supportsImmersiveVR = false;
  let supportsImmersiveAR = false;

  try {
    supportsImmersiveVR = await navigator.xr.isSessionSupported('immersive-vr');
  } catch {
    supportsImmersiveVR = false;
  }

  try {
    supportsImmersiveAR = await navigator.xr.isSessionSupported('immersive-ar');
  } catch {
    supportsImmersiveAR = false;
  }

  return {
    checked: true,
    hasNavigatorXR: true,
    supportsImmersiveVR,
    supportsImmersiveAR,
    likelyHeadsetBrowser: likelyHeadsetBrowser || supportsImmersiveVR || supportsImmersiveAR,
    headsetPlatformHint:
      headsetPlatformHint ||
      (supportsImmersiveAR
        ? 'WebXR Mixed Reality Headset'
        : supportsImmersiveVR
        ? 'WebXR VR Headset'
        : null),
  };
}

export function parseXRLaunchParams(): XRLaunchParams {
  if (typeof window === 'undefined') {
    return {
      launchXRDirectly: false,
      preferredEnv: 'vr_chamber',
      autoGuestMode: false,
    };
  }

  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const xrParam = (params.get('xr') || '').toLowerCase();
  const envParam = (params.get('env') || '').toLowerCase();

  const launchXRDirectly =
    xrParam === '1' ||
    xrParam === 'true' ||
    xrParam === 'vr' ||
    xrParam === 'ar' ||
    path === '/xr' ||
    path.startsWith('/xr/') ||
    hash === '#xr' ||
    hash === '#/xr';

  let preferredEnv: XREnvironmentMode = 'vr_chamber';
  if (xrParam === 'ar' || envParam === 'passthrough' || envParam === 'ar') {
    preferredEnv = 'vr_passthrough';
  } else if (envParam === '2d') {
    preferredEnv = '2d_simulation';
  }

  return {
    launchXRDirectly,
    preferredEnv,
    autoGuestMode: launchXRDirectly,
  };
}

export function buildShareableVRLink(env: XREnvironmentMode = 'vr_chamber'): string {
  if (typeof window === 'undefined') return 'https://neuralplan.vercel.app/?xr=1';
  const url = new URL(window.location.href);
  url.searchParams.set('xr', env === 'vr_passthrough' ? 'ar' : '1');
  if (env !== 'vr_chamber') {
    url.searchParams.set('env', env === 'vr_passthrough' ? 'passthrough' : '2d');
  } else {
    url.searchParams.delete('env');
  }
  url.hash = '';
  return url.toString();
}
