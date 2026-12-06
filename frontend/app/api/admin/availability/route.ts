import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** The signed-in consultant's own availability (owner-scoped on the server). */
export async function GET(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/consultant/availability", method: "GET" });
}

export async function POST(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/consultant/availability", method: "POST" });
}
