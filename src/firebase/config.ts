/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, inMemoryPersistence, initializeAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

// Tudo que começa com VITE_ é público e incluído no bundle.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
};
const app = Object.values(config).every(Boolean) && !window.electronAPI ? initializeApp(config) : null;
export const db = app ? getFirestore(app, import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)') : null;
export const auth = app ? initializeAuth(app, {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
}) : null;
