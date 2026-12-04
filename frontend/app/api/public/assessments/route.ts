import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** Public Smart Assessment submission. Origin-checked; no session required. */
export async function POST(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/public/assessments",
    method: "POST",
    requireOrigin: true,
  });
}
