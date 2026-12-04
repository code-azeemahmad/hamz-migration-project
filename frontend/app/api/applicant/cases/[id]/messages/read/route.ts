import { invalidIdResponse, proxyBackendRequest } from "@/lib/server/backend-proxy";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    invalidIdResponse(id) ??
    proxyBackendRequest(req, {
      endpoint: `/api/v1/applicant/cases/${id}/messages/read`,
      method: "POST",
      body: {},
    })
  );
}
