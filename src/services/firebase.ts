import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export interface AuthSession {
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  isDemo: boolean;
  driveAccessToken: string | null;
}

const RUNTIME_CONFIG_KEY = 'mediation_space_firebase_config';
const DRIVE_TOKEN_KEY = 'mediation_space_drive_oauth_token';
const DEMO_USER_KEY = 'mediation_space_demo_user';

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;

function readEnvConfig(): FirebaseConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId:
      import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId,
  };
}

export function getRuntimeFirebaseConfig(): FirebaseConfig | null {
  try {
    const raw = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FirebaseConfig>;
      if (parsed.apiKey && parsed.authDomain && parsed.projectId && parsed.appId) {
        return parsed as FirebaseConfig;
      }
    }
  } catch {
    // Ignore malformed localStorage config
  }
  return readEnvConfig();
}

export function isFirebaseConfigured(): boolean {
  return getRuntimeFirebaseConfig() !== null;
}

export function isDemoMode(): boolean {
  return !isFirebaseConfigured();
}

export function configureFirebaseRuntime(config: FirebaseConfig | null): void {
  if (config === null) {
    localStorage.removeItem(RUNTIME_CONFIG_KEY);
  } else {
    localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(config));
  }
  firebaseApp = null;
  firebaseAuth = null;
  firestoreDb = null;
}

function ensureFirebaseInitialized(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} | null {
  const config = getRuntimeFirebaseConfig();
  if (!config) {
    return null;
  }

  if (!firebaseApp) {
    firebaseApp = getApps().length > 0 ? getApp() : initializeApp(config);
  }

  if (!firebaseAuth) {
    if (Capacitor.isNativePlatform()) {
      try {
        firebaseAuth = initializeAuth(firebaseApp, {
          persistence: indexedDBLocalPersistence,
        });
      } catch {
        firebaseAuth = getAuth(firebaseApp);
      }
    } else {
      firebaseAuth = getAuth(firebaseApp);
    }
  }

  if (!firestoreDb) {
    try {
      firestoreDb = initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      // Already initialized (e.g. HMR or multi-call)
      firestoreDb = getFirestore(firebaseApp);
    }
  }

  return { app: firebaseApp, auth: firebaseAuth, db: firestoreDb };
}

export function getFirebaseAuth(): Auth | null {
  return ensureFirebaseInitialized()?.auth ?? null;
}

export function getFirestoreDb(): Firestore | null {
  return ensureFirebaseInitialized()?.db ?? null;
}

export function getStoredDriveAccessToken(): string | null {
  try {
    return localStorage.getItem(DRIVE_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredDriveAccessToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(DRIVE_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(DRIVE_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function mapFirebaseUser(user: User | null): AuthSession['user'] {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  };
}

export function getDemoUser(): AuthSession['user'] {
  try {
    const raw = localStorage.getItem(DEMO_USER_KEY);
    if (raw) {
      return JSON.parse(raw) as AuthSession['user'];
    }
  } catch {
    // Ignore
  }
  return {
    uid: 'demo-local-user',
    displayName: 'Mindful Guest',
    email: 'guest@mediationspace.local',
    photoURL: null,
  };
}

export async function signInWithGoogle(): Promise<AuthSession> {
  const services = ensureFirebaseInitialized();
  if (!services) {
    const demoUser = getDemoUser();
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoUser));
    return {
      user: demoUser,
      isDemo: true,
      driveAccessToken: getStoredDriveAccessToken(),
    };
  }

  if (Capacitor.isNativePlatform()) {
    const nativeResult = await FirebaseAuthentication.signInWithGoogle({
      scopes: ['https://www.googleapis.com/auth/drive.readonly'],
      skipNativeAuth: true,
    });
    const idToken = nativeResult.credential?.idToken;
    if (!idToken) {
      throw new Error(
        'Native Google Sign-In did not return an ID token. Check Firebase Android SHA-1 and google-services.json configuration.',
      );
    }
    const credential = GoogleAuthProvider.credential(idToken);
    const result = await signInWithCredential(services.auth, credential);
    const accessToken = nativeResult.credential?.accessToken ?? null;

    if (accessToken) {
      setStoredDriveAccessToken(accessToken);
    }

    return {
      user: mapFirebaseUser(result.user),
      isDemo: false,
      driveAccessToken: accessToken ?? getStoredDriveAccessToken(),
    };
  }

  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/drive.readonly');
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(services.auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;

  if (accessToken) {
    setStoredDriveAccessToken(accessToken);
  }

  return {
    user: mapFirebaseUser(result.user),
    isDemo: false,
    driveAccessToken: accessToken ?? getStoredDriveAccessToken(),
  };
}

export async function signOutUser(): Promise<void> {
  setStoredDriveAccessToken(null);
  if (Capacitor.isNativePlatform()) {
    try {
      await FirebaseAuthentication.signOut();
    } catch {
      // Continue signing out Firebase JS session even if native sign-out was already cleared
    }
  }
  const auth = getFirebaseAuth();
  if (auth) {
    await signOut(auth);
  } else {
    localStorage.removeItem(DEMO_USER_KEY);
  }
}

export function subscribeToAuthChanges(
  callback: (session: AuthSession) => void,
): () => void {
  const auth = getFirebaseAuth();
  if (!auth) {
    callback({
      user: getDemoUser(),
      isDemo: true,
      driveAccessToken: getStoredDriveAccessToken(),
    });
    return () => {};
  }

  return onAuthStateChanged(auth, (user) => {
    callback({
      user: mapFirebaseUser(user),
      isDemo: false,
      driveAccessToken: getStoredDriveAccessToken(),
    });
  });
}
