import { invalidIdResponse, proxyBackendRequest } from "@/lib/server/backend-proxy";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  return (
    invalidIdResponse(id) ??
    proxyBackendRequest(req, { endpoint: `/api/v1/applicant/cases/${id}/messages`, method: "GET" })
  );
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  return (
    invalidIdResponse(id) ??
    proxyBackendRequest(req, { endpoint: `/api/v1/applicant/cases/${id}/messages`, method: "POST" })
  );
}
