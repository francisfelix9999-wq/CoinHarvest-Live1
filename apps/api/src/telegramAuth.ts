import { createHmac, timingSafeEqual } from "node:crypto";

// Verifies the Telegram Mini App login sent as "tma <initData>".
export function verifyTelegramUser(
  header: string | undefined,
  token: string,
): { id: number; first_name?: string } | null {
  if (!header?.startsWith("tma ") || !token) return null;
  const params = new URLSearchParams(header.slice(4));
  const hash = Buffer.from(params.get("hash") ?? "", "hex");
  params.delete("hash");
  const data = [...params].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const key = createHmac("sha256", "WebAppData").update(token.trim()).digest();
  const expected = createHmac("sha256", key).update(data).digest();
  if (hash.length !== expected.length || !timingSafeEqual(hash, expected)) return null;
  if (Date.now() / 1000 - Number(params.get("auth_date")) > 86400) return null;
  try {
    return JSON.parse(params.get("user") ?? "") as { id: number; first_name?: string };
  } catch {
    return null;
  }
}
