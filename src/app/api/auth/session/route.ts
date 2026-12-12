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

        let data: Record<string, any> | null = null;
        if (adminDb) {
            const snap = await adminDb.collection(collectionName).doc(sessionId).get();
            data = snap.exists ? (snap.data() as Record<string, any>) : null;
        } else {
            const snap = await getDoc(doc(db, collectionName, sessionId));
            data = snap.exists() ? (snap.data() as Record<string, any>) : null;
        }

        if (!data || data.status !== "authenticated") {
            return NextResponse.json({ success: false, error: "Session is not authenticated" }, { status: 401 });
        }

        if (!data.expiresAt || new Date(data.expiresAt).getTime() <= Date.now()) {
            return NextResponse.json({ success: false, error: "Session has expired" }, { status: 401 });
        }

        const res = NextResponse.json({
            success: true,
            userType: data.userType || "Root",
            accessType: data.accessType || "Full",
            expiresAt: data.expiresAt,
        });

        attachSessionCookies(res, sessionId, Boolean(isShared), data.expiresAt);
        return res;
    } catch (error: any) {
        console.error("[AUTH_SESSION] Error establishing session cookie:", error);
        return NextResponse.json({ success: false, error: "Failed to establish session" }, { status: 500 });
    }
}

export async function DELETE() {
    const res = NextResponse.json({ success: true });
    clearSessionCookies(res);
    return res;
}
