import { NextRequest } from "next/server";
import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const version = searchParams.get("version");
  const qs = version ? `?version=${encodeURIComponent(version)}` : "";
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/applicant/documents/${encodeURIComponent(id)}/download${qs}`,
    method: "GET",
    isDownload: true,
  });
}
