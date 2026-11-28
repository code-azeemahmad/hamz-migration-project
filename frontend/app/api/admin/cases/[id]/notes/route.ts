import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/cases/${id}/notes`,
    method: "GET",
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/cases/${id}/notes`,
    method: "POST",
  });
}
