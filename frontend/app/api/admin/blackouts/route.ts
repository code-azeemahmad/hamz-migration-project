import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** The signed-in consultant's own blackouts (owner-scoped on the server). */
export async function GET(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/consultant/blackouts", method: "GET" });
}

export async function POST(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/consultant/blackouts", method: "POST" });
}
