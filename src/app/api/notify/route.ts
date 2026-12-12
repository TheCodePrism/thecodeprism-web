import { NextRequest, NextResponse } from "next/server";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyAdminSession } from "@/lib/server-auth";

const VISITOR_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const VISITOR_MAX_PER_WINDOW = 5;
const visitorRateMap = new Map<string, { count: number; resetAt: number }>();

function checkVisitorRateLimit(ip: string): boolean {
    const now = Date.now();
    const entry = visitorRateMap.get(ip);
    if (!entry || entry.resetAt <= now) {
        visitorRateMap.set(ip, { count: 1, resetAt: now + VISITOR_WINDOW_MS });
        return true;
    }
    if (entry.count >= VISITOR_MAX_PER_WINDOW) {
        return false;
    }
    entry.count += 1;
    return true;
}

export async function POST(req: NextRequest) {
    try {
        const { title, body, data = {}, eventType = "admin" } = await req.json();

        if (typeof title !== "string" || typeof body !== "string" || !title.trim() || !body.trim()) {
            return NextResponse.json({ success: false, error: "Invalid notification payload" }, { status: 400 });
        }

        if (eventType === "visitor") {
            const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
            if (!checkVisitorRateLimit(ip)) {
                return NextResponse.json({ success: false, error: "Rate limit exceeded" }, { status: 429 });
            }
        } else {
            const authCheck = await verifyAdminSession(req);
            if (!authCheck.valid) {
                return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
            }
        }

        const adminDb = getAdminDb();
        let tokens: string[] = [];

        if (adminDb) {
            const snap = await adminDb.collection("config").doc("push_tokens").get();
            tokens = (snap.exists ? snap.data()?.tokens : []) || [];
        } else {
            const snap = await getDoc(doc(db, "config", "push_tokens"));
            tokens = (snap.exists() ? snap.data()?.tokens : []) || [];
        }

        if (!Array.isArray(tokens) || tokens.length === 0) {
            return NextResponse.json({ success: true, sent: 0 });
        }

        const safeTitle = title.trim().slice(0, 120);
        const safeBody = body.trim().slice(0, 300);

        const messages = tokens.map((token) => ({
            to: token,
            sound: "default",
            title: safeTitle,
            body: safeBody,
            data,
        }));

        const response = await fetch("https://exp.host/--/api/v2/push/send", {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Accept-encoding": "gzip, deflate",
                "Content-Type": "application/json",
            },
            body: JSON.stringify(messages),
        });

        const result = await response.json();
        return NextResponse.json({ success: true, result });
    } catch (error: unknown) {
        console.error("[API_NOTIFY] Error sending push notification:", error);
        return NextResponse.json({ success: false, error: "Failed to send notification" }, { status: 500 });
    }
}
