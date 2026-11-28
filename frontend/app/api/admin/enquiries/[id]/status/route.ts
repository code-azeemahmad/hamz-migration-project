import { proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  return proxyBackendRequest(req, {
    endpoint: `/api/v1/admin/enquiries/${id}/status`,
    method: "PATCH",
  });
}
