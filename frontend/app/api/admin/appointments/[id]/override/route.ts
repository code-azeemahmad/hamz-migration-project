import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/appointments/${encodeURIComponent(id)}/override`,
    method: "POST",
  });
}
