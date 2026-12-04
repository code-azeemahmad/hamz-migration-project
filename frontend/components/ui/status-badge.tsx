import { Eye, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatStatus } from "@/lib/utilities/format";
import { statusTone } from "@/lib/utilities/status-tone";

/** A status in words, coloured by `statusTone` (lib/utilities/status-tone.ts). */
export function StatusBadge({ status, prefix }: { status: string | null | undefined; prefix?: string }) {
  return (
    <Badge variant={statusTone(status)} className="whitespace-nowrap">
      {prefix ? `${prefix}: ` : ""}
      {formatStatus(status ?? "")}
    </Badge>
  );
}

/**
 * Marks who can see something. "Staff only" is the dark square internal badge with a lock,
 * "Client sees" the gold badge with an eye, so the two never look alike.
 */
export function VisibilityBadge({ clientVisible }: { clientVisible: boolean }) {
  return clientVisible ? (
    <Badge variant="gold">
      <Eye className="h-3 w-3" aria-hidden="true" />
      Client sees
    </Badge>
  ) : (
    <Badge variant="internal">
      <Lock className="h-3 w-3" aria-hidden="true" />
      Staff only
    </Badge>
  );
}
