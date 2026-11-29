import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: NextRequest) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/applicant/appointments",
    method: "GET",
  });
}

export async function POST(req: NextRequest) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/applicant/appointments/book",
    method: "POST",
  });
}
