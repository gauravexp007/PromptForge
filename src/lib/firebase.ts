import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported, type Analytics } from 'firebase/analytics';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyB7zIckN3S3k95gaKbxBzpPmFPFlLcysxo',
  authDomain: 'promptforge-486ef.firebaseapp.com',
  projectId: 'promptforge-486ef',
  storageBucket: 'promptforge-486ef.firebasestorage.app',
  messagingSenderId: '570578293125',
  appId: '1:570578293125:web:1257c111eb2164db4234ec',
  measurementId: 'G-1F1WQCYE28',
};

export const firebaseApp: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);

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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

let analyticsPromise: Promise<Analytics | null> | null = null;

export function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (analyticsPromise) return analyticsPromise;
  if (typeof window === 'undefined') {
    analyticsPromise = Promise.resolve(null);
    return analyticsPromise;
  }

  analyticsPromise = isAnalyticsSupported()
    .then((supported) => (supported ? getAnalytics(firebaseApp) : null))
    .catch(() => null);

  return analyticsPromise;
}

if (typeof window !== 'undefined') {
  void initFirebaseAnalytics();
  void testFirestoreConnection();
}

export interface PromptForgeUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  providerIds: string[];
}

export function serializeFirebaseUser(user: User | null): PromptForgeUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
    providerIds: user.providerData.map((p) => p.providerId).filter(Boolean),
  };
}

export function subscribeToFirebaseAuth(
  callback: (user: PromptForgeUser | null) => void
): () => void {
  return onAuthStateChanged(auth, (rawUser) => {
    callback(serializeFirebaseUser(rawUser));
  });
}

export async function getFirebaseIdToken(): Promise<string | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    return await current.getIdToken();
  } catch {
    return null;
  }
}

export async function signUpWithEmail(params: {
  displayName: string;
  email: string;
  password: string;
}): Promise<PromptForgeUser> {
  const cleanName = params.displayName.trim();
  const cleanEmail = params.email.trim();
  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
    await credential.user.reload().catch(() => undefined);
  }
  const serialized = serializeFirebaseUser(auth.currentUser ?? credential.user);
  if (!serialized) {
    throw new Error('Account created, but user session could not be read.');
  }
  return serialized;
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
}): Promise<PromptForgeUser> {
  const credential = await signInWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password
  );
  const serialized = serializeFirebaseUser(credential.user);
  if (!serialized) {
    throw new Error('Sign in succeeded, but user session could not be read.');
  }
  return serialized;
}

export async function signInWithGoogle(): Promise<PromptForgeUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const credential = await signInWithPopup(auth, provider);
  const serialized = serializeFirebaseUser(credential.user);
  if (!serialized) {
    throw new Error('Google sign in succeeded, but user session could not be read.');
  }
  return serialized;
}

export async function updateAccountDisplayName(displayName: string): Promise<PromptForgeUser> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('You must be signed in to update your profile.');
  }
  const cleanName = displayName.trim();
  await updateProfile(current, { displayName: cleanName });
  await current.reload().catch(() => undefined);
  const serialized = serializeFirebaseUser(auth.currentUser ?? current);
  if (!serialized) {
    throw new Error('Profile updated, but user session could not be read.');
  }
  return serialized;
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error contacting Firebase Auth. Check your connection.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by the browser. Allow popups or use email and password.';
    case 'auth/operation-not-allowed':
      return 'Enable this sign-in method in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return 'Add this app domain under Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      return 'Firebase API key is invalid or restricted for this origin.';
    default:
      if (error instanceof Error && error.message.trim()) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}
