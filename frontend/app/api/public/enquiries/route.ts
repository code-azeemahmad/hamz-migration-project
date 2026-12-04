import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** Public contact form submission. Origin-checked; no session required. */
export async function POST(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/public/enquiries",
    method: "POST",
    requireOrigin: true,
  });
}
