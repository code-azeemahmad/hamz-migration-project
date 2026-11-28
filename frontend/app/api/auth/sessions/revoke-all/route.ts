import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function POST(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/auth/sessions/revoke-all",
    method: "POST",
  });
}
