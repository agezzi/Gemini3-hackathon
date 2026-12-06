import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
];

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-neuralplanbehavi-b2f269e0-fb04-4ced-83dd-3d578185450e';

export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
GMAIL_SCOPES.forEach((scope) => googleProvider.addScope(scope));
googleProvider.setCustomParameters({
  prompt: 'select_account consent',
  include_granted_scopes: 'true',
});

const AUTH_REDIRECT_PENDING_KEY = 'neuralplan_auth_redirect_pending_v1';
const AUTH_REDIRECT_TTL_MS = 5 * 60 * 1000;

// In-memory only OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;
let isSigningIn = false;

onAuthStateChanged(auth, (user) => {
  if (user) {
    clearPendingAuthRedirect();
  } else if (!isSigningIn) {
    cachedGmailAccessToken = null;
  }
});

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedGmailAccessToken = null;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isInAppWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /(FBAN|FBAV|Instagram|WhatsApp|Snapchat|Line\/|MicroMessenger|BytedanceWebview|TikTok|Musical_ly|Twitter|LinkedInApp|; wv\))/i.test(
    ua
  );
}

export function markPendingAuthRedirect(): void {
  const payload = String(Date.now());
  try {
    sessionStorage.setItem(AUTH_REDIRECT_PENDING_KEY, payload);
  } catch {
    // Ignore storage errors
  }
  try {
    localStorage.setItem(AUTH_REDIRECT_PENDING_KEY, payload);
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingAuthRedirect(): void {
  try {
    sessionStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    localStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function hasPendingAuthRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw =
      sessionStorage.getItem(AUTH_REDIRECT_PENDING_KEY) ||
      localStorage.getItem(AUTH_REDIRECT_PENDING_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (Number.isNaN(ts) || Date.now() - ts > AUTH_REDIRECT_TTL_MS) {
      clearPendingAuthRedirect();
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface NeuralAuthNotice {
  code: string;
  message: string;
  canTryRedirect?: boolean;
  isInAppBrowser?: boolean;
  isUnauthorizedDomain?: boolean;
}

export class NeuralAuthError extends Error {
  code: string;
  userMessage: string;
  canTryRedirect: boolean;
  isInAppBrowser: boolean;
  isUnauthorizedDomain: boolean;

  constructor(params: {
    code: string;
    userMessage: string;
    canTryRedirect?: boolean;
    isInAppBrowser?: boolean;
    isUnauthorizedDomain?: boolean;
  }) {
    super(params.userMessage);
    this.name = 'NeuralAuthError';
    this.code = params.code;
    this.userMessage = params.userMessage;
    this.canTryRedirect = Boolean(params.canTryRedirect);
    this.isInAppBrowser = Boolean(params.isInAppBrowser);
    this.isUnauthorizedDomain = Boolean(params.isUnauthorizedDomain);
  }
}

export function formatFirebaseAuthError(err: unknown): NeuralAuthError {
  if (err instanceof NeuralAuthError) return err;
  const anyErr = err as { code?: string; message?: string } | null;
  const code = anyErr?.code || 'auth/unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  if (code === 'auth/unauthorized-domain') {
    return new NeuralAuthError({
      code,
      isUnauthorizedDomain: true,
      userMessage: `Google Sign-In isn't authorized for "${host}" yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`,
    });
  }

  if (code === 'auth/popup-blocked') {
    return new NeuralAuthError({
      code,
      canTryRedirect: !isEmbeddedIframe(),
      userMessage: isIOSDevice()
        ? 'Safari blocked the Google Sign-In window. Tap "Use Full-Page Sign-In" below, or disable Block Pop-ups in iPhone Settings → Safari.'
        : 'Your browser blocked the Google Sign-In popup. Tap "Use Full-Page Sign-In" below or allow pop-ups for this site.',
    });
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new NeuralAuthError({
      code,
      canTryRedirect: !isEmbeddedIframe(),
      userMessage: isMobileBrowser()
        ? 'The Google Sign-In window closed before finishing. Tap "Use Full-Page Sign-In" below to sign in without a popup.'
        : 'Sign-in window was closed before completing. Tap Sign in with Google to try again.',
    });
  }

  if (code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
    return new NeuralAuthError({
      code,
      canTryRedirect: !isEmbeddedIframe(),
      userMessage:
        'This mobile browser restricts sign-in popups or cookies. Open NeuralPlan in Chrome or Safari (with cookies enabled) and try again.',
    });
  }

  if (code === 'auth/network-request-failed') {
    return new NeuralAuthError({
      code,
      canTryRedirect: false,
      userMessage: 'Network interruption during Google Sign-In. Check your connection and try again.',
    });
  }

  return new NeuralAuthError({
    code,
    canTryRedirect: !isEmbeddedIframe(),
    userMessage: 'Google Sign-In could not be completed. Try opening in Chrome or Safari and signing in again.',
  });
}

export type RedirectConsumeOutcome =
  | { status: 'none' }
  | { status: 'signed_in'; user: User; accessToken: string | null }
  | { status: 'redirect_blocked'; notice: NeuralAuthNotice }
  | { status: 'error'; notice: NeuralAuthNotice };

let redirectPromise: Promise<RedirectConsumeOutcome> | null = null;

export function consumeAuthRedirectResult(): Promise<RedirectConsumeOutcome> {
  if (redirectPromise) return redirectPromise;

  redirectPromise = (async (): Promise<RedirectConsumeOutcome> => {
    const wasPending = hasPendingAuthRedirect();
    try {
      const result = await getRedirectResult(auth);
      if (result && result.user) {
        clearPendingAuthRedirect();
        const credential = GoogleAuthProvider.credentialFromResult(result);
        const accessToken = credential?.accessToken || null;
        if (accessToken) {
          cachedGmailAccessToken = accessToken;
        }
        return { status: 'signed_in', user: result.user, accessToken };
      }

      if (wasPending) {
        clearPendingAuthRedirect();
        if (!auth.currentUser) {
          return {
            status: 'redirect_blocked',
            notice: {
              code: 'auth/redirect-storage-blocked',
              canTryRedirect: false,
              message: isIOSDevice()
                ? 'iPhone Safari blocked the sign-in return cookie. Go to iPhone Settings → Safari and turn off "Block Pop-ups" (or "Prevent Cross-Site Tracking"), then tap Retry Sign-In.'
                : 'Your mobile browser blocked the sign-in return state. Enable cookies/pop-ups or open in standard Chrome/Safari and tap Retry Sign-In.',
            },
          };
        }
      }

      return { status: 'none' };
    } catch (err) {
      clearPendingAuthRedirect();
      const formatted = formatFirebaseAuthError(err);
      return {
        status: 'error',
        notice: {
          code: formatted.code,
          message: formatted.userMessage,
          canTryRedirect: formatted.canTryRedirect,
          isUnauthorizedDomain: formatted.isUnauthorizedDomain,
        },
      };
    }
  })();

  return redirectPromise;
}

export async function signInWithGoogleAndGmail(options?: {
  preferRedirect?: boolean;
}): Promise<{
  user: User | null;
  accessToken: string | null;
  redirected?: boolean;
}> {
  if (isInAppWebView()) {
    throw new NeuralAuthError({
      code: 'auth/in-app-browser',
      isInAppBrowser: true,
      canTryRedirect: false,
      userMessage:
        'Google blocks sign-in inside in-app browsers (WhatsApp, Instagram, Messages, etc.). Tap the menu (⋯ or Share) and select "Open in Safari" or "Open in Chrome".',
    });
  }

  const canRedirect = !isEmbeddedIframe();

  if (options?.preferRedirect && canRedirect) {
    isSigningIn = true;
    markPendingAuthRedirect();
    await signInWithRedirect(auth, googleProvider);
    return { user: null, accessToken: null, redirected: true };
  }

  isSigningIn = true;
  const startedAt = Date.now();
  try {
    // Call signInWithPopup synchronously with user click so mobile Safari/Chrome preserves gesture activation
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || null;
    if (accessToken) {
      cachedGmailAccessToken = accessToken;
    }
    clearPendingAuthRedirect();
    return { user: result.user, accessToken, redirected: false };
  } catch (err: unknown) {
    const anyErr = err as { code?: string } | null;
    const code = anyErr?.code || '';
    const elapsedMs = Date.now() - startedAt;

    const popupFailedImmediatelyOnMobile =
      isMobileBrowser() &&
      elapsedMs < 2000 &&
      (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request');

    const shouldAutoRedirect =
      canRedirect &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported' ||
        popupFailedImmediatelyOnMobile);

    if (shouldAutoRedirect) {
      markPendingAuthRedirect();
      await signInWithRedirect(auth, googleProvider);
      return { user: null, accessToken: null, redirected: true };
    }

    throw formatFirebaseAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogle(): Promise<void> {
  cachedGmailAccessToken = null;
  clearPendingAuthRedirect();
  await signOut(auth);
}

// Firestore error standard specification
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connection verification
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn("Firestore client is offline or initializing.");
    }
  }
}

testConnection();
