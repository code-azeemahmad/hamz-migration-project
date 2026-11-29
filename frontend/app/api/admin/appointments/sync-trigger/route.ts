import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function POST(req: NextRequest) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/admin/appointments/sync-trigger",
    method: "POST",
  });
}
