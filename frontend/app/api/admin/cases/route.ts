import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request) {
  const url = new URL(req.url);
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/cases${url.search}`,
    method: "GET",
  });
}

export async function POST(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/admin/cases",
    method: "POST",
  });
}
