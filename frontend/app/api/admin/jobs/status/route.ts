import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: NextRequest) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/admin/jobs/status",
    method: "GET",
  });
}
