import { initializeApp, getApps, cert, applicationDefault, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage, type Storage } from "firebase-admin/storage";
import { getAuth, type Auth } from "firebase-admin/auth";

let adminApp: App | null = null;
let warnedMissingCreds = false;

function initAdminApp(): App | null {
    if (adminApp) return adminApp;
    const existing = getApps();
    if (existing.length > 0) {
        adminApp = existing[0];
        return adminApp;
    }

    const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    try {
        if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
            const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
            adminApp = initializeApp({
                credential: cert(serviceAccount),
                storageBucket,
            });
            return adminApp;
        }

        if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY && projectId) {
            adminApp = initializeApp({
                credential: cert({
                    projectId,
                    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
                }),
                storageBucket,
            });
            return adminApp;
        }

        if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
            adminApp = initializeApp({
                credential: applicationDefault(),
                storageBucket,
            });
            return adminApp;
        }
    } catch (err) {
        console.error("[FIREBASE_ADMIN] Failed to initialize with credentials:", err);
    }

    if (!warnedMissingCreds) {
        warnedMissingCreds = true;
        console.warn(
            "[FIREBASE_ADMIN] Service account credentials not configured (FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY). Falling back to client SDK for local dev."
        );
    }
    return null;
}

export function isAdminConfigured(): boolean {
    return initAdminApp() !== null;
}

export function getAdminDb(): Firestore | null {
    const app = initAdminApp();
    return app ? getFirestore(app) : null;
}

export function getAdminStorage(): Storage | null {
    const app = initAdminApp();
    return app ? getStorage(app) : null;
}

export function getAdminAuth(): Auth | null {
    const app = initAdminApp();
    return app ? getAuth(app) : null;
}
