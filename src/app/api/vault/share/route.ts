import { NextRequest, NextResponse } from "next/server";
import { db, storage } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { ref, getDownloadURL } from "firebase/storage";
import { getAdminDb, getAdminStorage } from "@/lib/firebase-admin";
import {
    createVaultDownloadToken,
    sanitizeFileName,
    verifyAccessCode,
    verifyAdminSession,
    verifyVaultDownloadToken,
} from "@/lib/server-auth";

const VAULT_PREFIX = "vault";

const CONTENT_TYPE_MAP: Record<string, string> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".pdf": "application/pdf",
};

async function getVaultDoc(fileName: string): Promise<Record<string, unknown> | null> {
    const adminDb = getAdminDb();
    if (adminDb) {
        const snap = await adminDb.collection("vault").doc(fileName).get();
        return snap.exists ? (snap.data() as Record<string, unknown>) : null;
    }
    const snap = await getDoc(doc(db, "vault", fileName));
    return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
}

export async function GET(req: NextRequest) {
    try {
        const { searchParams } = new URL(req.url);
        const rawFileName = searchParams.get("file");
        const action = searchParams.get("action");
        const token = searchParams.get("token");

        const fileName = rawFileName ? sanitizeFileName(rawFileName) : null;
        if (!fileName) {
            return NextResponse.json({ success: false, error: "Missing or invalid identifier" }, { status: 400 });
        }

        const data = await getVaultDoc(fileName);
        if (!data) {
            return NextResponse.json({ success: false, error: "Construct metadata not found" }, { status: 404 });
        }

        // Metadata request (never expose accessCode or accessCodeHash)
        if (action !== "download" && action !== "raw") {
            return NextResponse.json({
                success: true,
                file: {
                    name: fileName,
                    visibility: data.visibility || "public",
                    type: data.type || (fileName.split(".").pop() || "bin"),
                    size: data.size || 0,
                    status: "db",
                },
            });
        }

        // Security check for protected constructs: require signed token OR authenticated admin session
        if (data.visibility === "protected") {
            const hasValidToken = token ? verifyVaultDownloadToken(token, fileName) : false;
            if (!hasValidToken) {
                const adminSession = await verifyAdminSession(req);
                if (!adminSession.valid) {
                    return NextResponse.json(
                        { success: false, error: "Security breach detected: Unauthorized access" },
                        { status: 403 }
                    );
                }
            }
        }

        const extension = (fileName.split(".").pop() || (typeof data.type === "string" ? data.type : "")).toLowerCase();
        const ext = extension.startsWith(".") ? extension : `.${extension}`;
        const contentType = CONTENT_TYPE_MAP[ext] || "application/octet-stream";

        const headers: Record<string, string> = {
            "Content-Type": contentType,
            "Cache-Control": "private, no-store",
        };
        if (action === "download") {
            const safeDownloadName = fileName.replace(/"/g, "");
            headers["Content-Disposition"] = `attachment; filename="${safeDownloadName}"`;
        }

        const adminStorage = getAdminStorage();
        if (adminStorage) {
            const file = adminStorage.bucket().file(`${VAULT_PREFIX}/${fileName}`);
            const [exists] = await file.exists();
            if (exists) {
                const nodeStream = file.createReadStream();
                const webStream = new ReadableStream({
                    start(controller) {
                        nodeStream.on("data", (chunk) => controller.enqueue(chunk));
                        nodeStream.on("end", () => controller.close());
                        nodeStream.on("error", (err) => controller.error(err));
                    },
                    cancel() {
                        nodeStream.destroy();
                    },
                });
                return new NextResponse(webStream, { headers });
            }
        } else {
            try {
                const storageRef = ref(storage, `${VAULT_PREFIX}/${fileName}`);
                const url = await getDownloadURL(storageRef);
                const res = await fetch(url);
                return new NextResponse(res.body, { headers });
            } catch {
                // Fall through to legacy base64 fallback below
            }
        }

        if (typeof data.content === "string") {
            const buffer = Buffer.from(data.content, "base64");
            return new NextResponse(buffer, { headers });
        }

        return NextResponse.json({ success: false, error: "Construct payload missing in cloud storage" }, { status: 404 });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault share error";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const { filename: rawFilename, accessCode } = await req.json();

        const filename = typeof rawFilename === "string" ? sanitizeFileName(rawFilename) : null;
        if (!filename || typeof accessCode !== "string" || !accessCode.trim()) {
            return NextResponse.json({ success: false, error: "Missing security credentials" }, { status: 400 });
        }

        const data = await getVaultDoc(filename);
        if (!data) {
            return NextResponse.json({ success: false, error: "Construct not found" }, { status: 404 });
        }

        const isValid = verifyAccessCode(
            accessCode.trim(),
            typeof data.accessCodeHash === "string" ? data.accessCodeHash : undefined,
            typeof data.accessCode === "string" ? data.accessCode : undefined
        );
        if (!isValid) {
            return NextResponse.json({ success: false, error: "Invalid Security Code" }, { status: 403 });
        }

        const token = createVaultDownloadToken(filename, 120);
        return NextResponse.json({
            success: true,
            message: "Decryption successful",
            token,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault share error";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}
