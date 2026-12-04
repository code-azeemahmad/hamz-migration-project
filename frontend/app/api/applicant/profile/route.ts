import { proxyBackendRequest } from "@/lib/server/backend-proxy";

/** Signed-in applicant's own profile; the backend resolves the applicant from the session. */
export async function GET(req: Request) {
  return proxyBackendRequest(req, { endpoint: "/api/v1/applicant/profile", method: "GET" });
}
