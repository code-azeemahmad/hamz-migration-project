import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/enquiries${url.search}`,
    method: "GET",
  });
}
