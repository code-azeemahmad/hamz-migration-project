import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request) {
  const qs = new URL(req.url).searchParams;
  const allowed = new URLSearchParams();
  const unread = qs.get("unread_only");
  if (unread === "true" || unread === "false") allowed.set("unread_only", unread);
  const limit = qs.get("limit");
  if (limit && /^\d{1,3}$/.test(limit)) allowed.set("limit", limit);
  const query = allowed.toString();
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/messages/threads${query ? `?${query}` : ""}`,
    method: "GET",
  });
}
