export async function sendPushNotification(
    title: string,
    body: string,
    data: Record<string, unknown> = {},
    eventType: "visitor" | "admin" = "admin"
) {
    try {
        await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, body, data, eventType }),
        });
    } catch (error) {
        console.error("Error sending push notification:", error);
    }
}
