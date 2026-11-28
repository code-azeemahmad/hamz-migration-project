export interface PublicMeta {
  calendar_provider: "google_calendar";
  meeting_provider: "google_meet_or_manual";
  public_uploads_enabled: boolean;
  automated_deletion_enabled: boolean;
  local_mode: boolean;
}

export interface ConsultationTypeItem {
  id: string;
  code: string;
  name: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export async function fetchLocalBackendHealth(): Promise<{ status: string; service: string } | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/health`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as { status: string; service: string };
  } catch {
    return null;
  }
}

export async function fetchPublicMeta(): Promise<PublicMeta | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/public/meta`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as PublicMeta;
  } catch {
    return null;
  }
}
