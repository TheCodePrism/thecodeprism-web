import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAdminDb } from "@/lib/firebase-admin";

export const SESSION_COOKIE_NAME = "tcp_admin_session";
export const SHARED_COOKIE_NAME = "tcp_admin_is_shared";

export interface VerifiedSession {
    valid: true;
    sessionId: string;
    isShared: boolean;
    userType: string;
    accessType: string;
    authenticatedBy?: string;
    expiresAt: string;
}

export interface RejectedSession {
    valid: false;
    status: number;
    error: string;
}

export type SessionCheckResult = VerifiedSession | RejectedSession;

/**
 * Extracts session credentials from Authorization header, custom headers, or HttpOnly cookies.
 */
function extractSessionCredentials(req: NextRequest): { sessionId: string | null; isShared: boolean } {
    const authHeader = req.headers.get("authorization");
    const headerSessionId = authHeader?.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : req.headers.get("x-session-id");

    const cookieSessionId = req.cookies.get(SESSION_COOKIE_NAME)?.value || null;
    const sessionId = headerSessionId || cookieSessionId;

    const headerShared = req.headers.get("x-session-shared");
    const cookieShared = req.cookies.get(SHARED_COOKIE_NAME)?.value;
    const isShared = headerShared === "true" || cookieShared === "true";

    return { sessionId, isShared };
}

/**
 * Fetches a session document using firebase-admin when configured, or falls back to client SDK.
 */
async function fetchSessionDoc(collectionName: string, sessionId: string): Promise<Record<string, unknown> | null> {
    const adminDb = getAdminDb();
    if (adminDb) {
        const snap = await adminDb.collection(collectionName).doc(sessionId).get();
        return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    }
    const snap = await getDoc(doc(db, collectionName, sessionId));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
}

/**
 * Verifies that the incoming request belongs to an active, non-expired authenticated admin/shared session.
 */
export async function verifyAdminSession(
    req: NextRequest,
    options: { requireWrite?: boolean } = {}
): Promise<SessionCheckResult> {
    const { sessionId, isShared } = extractSessionCredentials(req);

    if (!sessionId || !/^[a-zA-Z0-9_-]{6,128}$/.test(sessionId)) {
        return { valid: false, status: 401, error: "Unauthorized: Missing or invalid session token" };
    }

    const collectionName = isShared ? "shared_links" : "sessions";

    try {
        const data = await fetchSessionDoc(collectionName, sessionId);
        if (!data) {
            return { valid: false, status: 401, error: "Unauthorized: Session not found" };
        }

        if (data.status !== "authenticated") {
            return { valid: false, status: 401, error: "Unauthorized: Session is not authenticated" };
        }

        const expiresAt = typeof data.expiresAt === "string" ? data.expiresAt : "";
        if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
            return { valid: false, status: 401, error: "Unauthorized: Session has expired" };
        }

        const accessType = typeof data.accessType === "string" ? data.accessType : "Full";
        if (options.requireWrite && accessType.toLowerCase() === "view-only") {
            return { valid: false, status: 403, error: "Forbidden: View-only session cannot modify resources" };
        }

        return {
            valid: true,
            sessionId,
            isShared,
            userType: typeof data.userType === "string" ? data.userType : "Root",
            accessType,
            authenticatedBy: typeof data.authenticatedBy === "string" ? data.authenticatedBy : undefined,
            expiresAt,
        };
    } catch (error) {
        console.error("[SERVER_AUTH] Session verification error:", error);
        return { valid: false, status: 500, error: "Session verification failed" };
    }
}

/**
 * Sets HttpOnly session cookies on a NextResponse.
 */
export function attachSessionCookies(
    res: NextResponse,
    sessionId: string,
    isShared: boolean,
    expiresAt: string
): void {
    const expires = new Date(expiresAt);
    const cookieOptions = {
        httpOnly: true,
        sameSite: "lax" as const,
        secure: process.env.NODE_ENV === "production",
        path: "/",
        expires,
    };

    res.cookies.set(SESSION_COOKIE_NAME, sessionId, cookieOptions);
    res.cookies.set(SHARED_COOKIE_NAME, isShared ? "true" : "false", cookieOptions);
}

/**
 * Clears HttpOnly session cookies on a NextResponse.
 */
export function clearSessionCookies(res: NextResponse): void {
    res.cookies.delete(SESSION_COOKIE_NAME);
    res.cookies.delete(SHARED_COOKIE_NAME);
}

/**
 * Sanitizes a vault filename to prevent path traversal and invalid Firestore doc IDs.
 */
export function sanitizeFileName(rawName: string): string | null {
    const trimmed = rawName.trim();
    if (!trimmed || trimmed.length > 200) return null;
    // Strip any directory components and disallow '..' or control characters
    const baseName = trimmed.split(/[/\\]/).pop() || "";
    if (!baseName || baseName === "." || baseName === ".." || baseName.includes("..")) {
        return null;
    }
    const cleaned = baseName.replace(/[\x00-\x1f\x7f]/g, "");
    return cleaned || null;
}

/**
 * Hashes a vault access code with a random 16-byte salt using scrypt.
 */
export function hashAccessCode(code: string): string {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(code, salt, 64).toString("hex");
    return `scrypt:${salt}:${derived}`;
}

/**
 * Verifies a plaintext access code against a stored scrypt hash (or legacy plaintext for migration).
 */
export function verifyAccessCode(code: string, storedHash?: string, legacyPlaintext?: string): boolean {
    if (storedHash && storedHash.startsWith("scrypt:")) {
        const parts = storedHash.split(":");
        if (parts.length !== 3) return false;
        const [, salt, keyHex] = parts;
        const derived = crypto.scryptSync(code, salt, 64);
        const storedBuf = Buffer.from(keyHex, "hex");
        if (derived.length !== storedBuf.length) return false;
        return crypto.timingSafeEqual(derived, storedBuf);
    }

    if (legacyPlaintext) {
        const a = Buffer.from(code, "utf8");
        const b = Buffer.from(legacyPlaintext, "utf8");
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    }

    return false;
}

/**
 * Creates a short-lived HMAC-signed token for vault file downloads after code verification.
 */
function getVaultSigningSecret(): string {
    return (
        process.env.VAULT_SIGNING_SECRET ||
        process.env.FIREBASE_PRIVATE_KEY ||
        process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
        "thecodeprism-dev-vault-secret"
    );
}

export function createVaultDownloadToken(fileName: string, ttlSeconds = 120): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = Buffer.from(JSON.stringify({ f: fileName, exp })).toString("base64url");
    const sig = crypto
        .createHmac("sha256", getVaultSigningSecret())
        .update(payload)
        .digest("base64url");
    return `${payload}.${sig}`;
}

export function verifyVaultDownloadToken(token: string, expectedFileName: string): boolean {
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;

    const expectedSig = crypto
        .createHmac("sha256", getVaultSigningSecret())
        .update(payload)
        .digest("base64url");

    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return false;
    }

    try {
        const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        return decoded.f === expectedFileName && typeof decoded.exp === "number" && decoded.exp > Math.floor(Date.now() / 1000);
    } catch {
        return false;
    }
}
