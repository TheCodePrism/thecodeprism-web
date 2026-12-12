import { NextRequest, NextResponse } from "next/server";
import { db, storage } from "@/lib/firebase";
import { doc, setDoc, getDoc, deleteDoc, collection, getDocs } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { getAdminDb, getAdminStorage } from "@/lib/firebase-admin";
import { hashAccessCode, sanitizeFileName, verifyAdminSession } from "@/lib/server-auth";

const VAULT_PREFIX = "vault";
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

export async function GET(req: NextRequest) {
    const authCheck = await verifyAdminSession(req);
    if (!authCheck.valid) {
        return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
    }

    try {
        const { searchParams } = new URL(req.url);
        const rawFileName = searchParams.get("file");
        const action = searchParams.get("action");

        if (rawFileName && action === "preview") {
            const fileName = sanitizeFileName(rawFileName);
            if (!fileName) {
                return NextResponse.json({ success: false, error: "Invalid file name" }, { status: 400 });
            }

            try {
                const adminStorage = getAdminStorage();
                if (adminStorage) {
                    const bucket = adminStorage.bucket();
                    const file = bucket.file(`${VAULT_PREFIX}/${fileName}`);
                    const [exists] = await file.exists();
                    if (!exists) {
                        return NextResponse.json({ success: false, error: "File not found in storage" }, { status: 404 });
                    }
                    const [metadata] = await file.getMetadata();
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

                    return new NextResponse(webStream, {
                        headers: {
                            "Content-Type": metadata.contentType || "application/octet-stream",
                            "Cache-Control": "private, no-store",
                        },
                    });
                }

                const storageRef = ref(storage, `${VAULT_PREFIX}/${fileName}`);
                const url = await getDownloadURL(storageRef);
                const res = await fetch(url);
                const contentType = res.headers.get("content-type") || "application/octet-stream";

                return new NextResponse(res.body, {
                    headers: {
                        "Content-Type": contentType,
                        "Cache-Control": "private, no-store",
                    },
                });
            } catch {
                return NextResponse.json({ success: false, error: "File not found in storage" }, { status: 404 });
            }
        }

        const adminDb = getAdminDb();
        let docsData: Array<{ id: string; data: Record<string, unknown> }> = [];

        if (adminDb) {
            const snap = await adminDb.collection("vault").get();
            docsData = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
        } else {
            const vaultSnapshot = await getDocs(collection(db, "vault"));
            docsData = vaultSnapshot.docs.map((d) => ({ id: d.id, data: d.data() }));
        }

        const fileList = docsData.map(({ id: fileName, data }) => ({
            name: fileName,
            size: data.size || 0,
            updatedAt: data.updatedAt,
            type: (fileName.split(".").pop() || "bin").toLowerCase(),
            url: `/api/vault?file=${encodeURIComponent(fileName)}&action=preview`,
            shareUrl: `${process.env.NEXT_PUBLIC_BASE_URL || ""}/v/${encodeURIComponent(fileName)}`,
            status: "db",
            visibility: data.visibility || "public",
            hasAccessCode: !!(data.accessCodeHash || data.accessCode),
        }));

        return NextResponse.json({
            success: true,
            files: fileList,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault operation failed";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const authCheck = await verifyAdminSession(req, { requireWrite: true });
    if (!authCheck.valid) {
        return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
    }

    try {
        const formData = await req.formData();
        const file = formData.get("file") as File | null;

        if (!file) {
            return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
        }

        const fileName = sanitizeFileName(file.name);
        if (!fileName) {
            return NextResponse.json({ success: false, error: "Invalid file name" }, { status: 400 });
        }

        if (file.size > MAX_UPLOAD_BYTES) {
            return NextResponse.json({ success: false, error: "File exceeds 50 MB upload limit" }, { status: 413 });
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        const contentType = file.type || "application/octet-stream";

        const adminStorage = getAdminStorage();
        if (adminStorage) {
            const bucket = adminStorage.bucket();
            await bucket.file(`${VAULT_PREFIX}/${fileName}`).save(buffer, {
                contentType,
            });
        } else {
            const storageRef = ref(storage, `${VAULT_PREFIX}/${fileName}`);
            await uploadBytes(storageRef, buffer, { contentType });
        }

        const metadataPayload = {
            name: fileName,
            size: file.size,
            type: contentType,
            updatedAt: new Date().toISOString(),
            visibility: "public",
            source: "cloud_upload",
        };

        const adminDb = getAdminDb();
        if (adminDb) {
            await adminDb.collection("vault").doc(fileName).set(metadataPayload);
        } else {
            await setDoc(doc(db, "vault", fileName), metadataPayload);
        }

        return NextResponse.json({
            success: true,
            message: "File uploaded to cloud vault",
            file: {
                name: fileName,
                size: file.size,
                type: contentType,
            },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault operation failed";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    const authCheck = await verifyAdminSession(req, { requireWrite: true });
    if (!authCheck.valid) {
        return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
    }

    try {
        const { fileName: rawFileName, visibility, accessCode } = await req.json();

        const fileName = typeof rawFileName === "string" ? sanitizeFileName(rawFileName) : null;
        if (!fileName) {
            return NextResponse.json({ success: false, error: "Valid fileName is required" }, { status: 400 });
        }

        if (visibility !== undefined && visibility !== "public" && visibility !== "protected") {
            return NextResponse.json({ success: false, error: "Invalid visibility mode" }, { status: 400 });
        }

        const adminDb = getAdminDb();
        let currentData: Record<string, unknown> | null = null;

        if (adminDb) {
            const snap = await adminDb.collection("vault").doc(fileName).get();
            currentData = snap.exists ? (snap.data() as Record<string, unknown>) : null;
        } else {
            const snap = await getDoc(doc(db, "vault", fileName));
            currentData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
        }

        if (!currentData) {
            return NextResponse.json({ success: false, error: "Metadata not found" }, { status: 404 });
        }

        const updateData: Record<string, unknown> = {
            ...currentData,
            updatedAt: new Date().toISOString(),
        };

        if (visibility !== undefined) updateData.visibility = visibility;

        if (accessCode !== undefined) {
            if (typeof accessCode === "string" && accessCode.trim().length > 0) {
                updateData.accessCodeHash = hashAccessCode(accessCode.trim());
                delete updateData.accessCode; // Remove legacy plaintext field if present
            } else {
                delete updateData.accessCodeHash;
                delete updateData.accessCode;
            }
        }

        if (adminDb) {
            await adminDb.collection("vault").doc(fileName).set(updateData);
        } else {
            await setDoc(doc(db, "vault", fileName), updateData);
        }

        return NextResponse.json({
            success: true,
            message: "Vault construct security protocols updated",
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault operation failed";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const authCheck = await verifyAdminSession(req, { requireWrite: true });
    if (!authCheck.valid) {
        return NextResponse.json({ success: false, error: authCheck.error }, { status: authCheck.status });
    }

    try {
        const { searchParams } = new URL(req.url);
        const rawFileName = searchParams.get("file");

        const fileName = rawFileName ? sanitizeFileName(rawFileName) : null;
        if (!fileName) {
            return NextResponse.json({ success: false, error: "Valid file name is required" }, { status: 400 });
        }

        try {
            const adminStorage = getAdminStorage();
            if (adminStorage) {
                await adminStorage.bucket().file(`${VAULT_PREFIX}/${fileName}`).delete({ ignoreNotFound: true });
            } else {
                const storageRef = ref(storage, `${VAULT_PREFIX}/${fileName}`);
                await deleteObject(storageRef);
            }
        } catch (e) {
            console.error("Error deleting from storage:", e);
        }

        const adminDb = getAdminDb();
        if (adminDb) {
            await adminDb.collection("vault").doc(fileName).delete();
        } else {
            await deleteDoc(doc(db, "vault", fileName));
        }

        return NextResponse.json({
            success: true,
            message: "Construct purged from cloud vault",
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Vault operation failed";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}
