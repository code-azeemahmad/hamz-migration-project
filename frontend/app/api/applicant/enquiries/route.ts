import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/applicant/enquiries",
    method: "GET",
  });
}

export async function POST(req: Request) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/applicant/enquiries",
    method: "POST",
  });
}
