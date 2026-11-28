import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const qs = searchParams.toString();
  const endpoint = `/api/v1/applicant/documents${qs ? `?${qs}` : ""}`;
  return proxyBackendRequest(req, { endpoint, method: "GET" });
}

export async function POST(req: NextRequest) {
  return proxyBackendRequest(req, {
    endpoint: "/api/v1/applicant/documents/upload",
    method: "POST",
    isMultipart: true,
  });
}
