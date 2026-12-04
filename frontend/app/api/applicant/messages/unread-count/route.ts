import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/applicant/messages/unread-count", method: "GET" });
}
