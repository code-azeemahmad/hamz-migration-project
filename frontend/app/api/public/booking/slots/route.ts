import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const qs = searchParams.toString();
  const endpoint = `/api/v1/public/booking/slots${qs ? `?${qs}` : ""}`;
  return proxyBackendRequest(req, {
    endpoint,
    method: "GET",
  });
}
