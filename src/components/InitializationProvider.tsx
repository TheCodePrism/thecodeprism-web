"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useRouter, usePathname } from "next/navigation";

export default function InitializationProvider({ children }: { children: React.ReactNode }) {
    const [initialized, setInitialized] = useState<boolean>(true);
    const router = useRouter();
    const pathname = usePathname();

    useEffect(() => {
        const checkInitialization = async () => {
            const cachedInit = localStorage.getItem("tcp_initialized");
            if (cachedInit === "true" || pathname === "/setup") {
                return;
            }

            try {
                const docRef = doc(db, "config", "admin_setup");
                const docSnap = await getDoc(docRef);

                if (docSnap.exists() && docSnap.data().initialized) {
                    localStorage.setItem("tcp_initialized", "true");
                } else {
                    setInitialized(false);
                    router.push("/setup");
                }
            } catch (error) {
                console.error("Error checking initialization:", error);
            }
        };

        checkInitialization();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!initialized) {
        return null;
    }

    return <>{children}</>;
}
