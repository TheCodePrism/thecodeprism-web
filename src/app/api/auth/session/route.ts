import { NextRequest, NextResponse } from "next/server";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAdminDb } from "@/lib/firebase-admin";
import { attachSessionCookies, clearSessionCookies } from "@/lib/server-auth";

export async function POST(req: NextRequest) {
    try {
        const { sessionId, isShared } = await req.json();

        if (!sessionId || typeof sessionId !== "string" || !/^[a-zA-Z0-9_-]{6,128}$/.test(sessionId)) {
            return NextResponse.json({ success: false, error: "Invalid session identifier" }, { status: 400 });
        }

        const collectionName = isShared ? "shared_links" : "sessions";
        const adminDb = getAdminDb();

        let data: Record<string, unknown> | null = null;
        if (adminDb) {
            const snap = await adminDb.collection(collectionName).doc(sessionId).get();
            data = snap.exists ? (snap.data() as Record<string, unknown>) : null;
        } else {
            const snap = await getDoc(doc(db, collectionName, sessionId));
            data = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
        }

        if (!data || data.status !== "authenticated") {
            return NextResponse.json({ success: false, error: "Session is not authenticated" }, { status: 401 });
        }

        const expiresAt = typeof data.expiresAt === "string" ? data.expiresAt : "";
        if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
            return NextResponse.json({ success: false, error: "Session has expired" }, { status: 401 });
        }

        const res = NextResponse.json({
            success: true,
            userType: typeof data.userType === "string" ? data.userType : "Root",
            accessType: typeof data.accessType === "string" ? data.accessType : "Full",
            expiresAt,
        });

        attachSessionCookies(res, sessionId, Boolean(isShared), expiresAt);
        return res;
    } catch (error: unknown) {
        console.error("[AUTH_SESSION] Error establishing session cookie:", error);
        return NextResponse.json({ success: false, error: "Failed to establish session" }, { status: 500 });
    }
}

export async function DELETE() {
    const res = NextResponse.json({ success: true });
    clearSessionCookies(res);
    return res;
}
