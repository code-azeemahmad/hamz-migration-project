import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** Minimal staff directory (id, name, roles) for assignment pickers. Staff only. */
export async function GET(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/admin/staff", method: "GET" });
}
