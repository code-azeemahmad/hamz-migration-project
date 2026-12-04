import { invalidIdResponse, proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    invalidIdResponse(id) ??
    proxyBackendRequest(req, { endpoint: `/api/v1/admin/enquiries/${id}/assessment`, method: "GET" })
  );
}
