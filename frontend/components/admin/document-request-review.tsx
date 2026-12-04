"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { fieldClass, labelClass } from "@/components/workspace/workspace-ui";
import { bffClient, type BffDocumentRequest } from "@/lib/bff-client";

/** Accept or reject a received document request. The backend enforces role and case assignment. */
export function DocumentRequestReview({
  request,
  onReviewed,
  onError,
}: {
  request: BffDocumentRequest;
  onReviewed: (message: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const id = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const decide = async (decision: "ACCEPTED" | "REJECTED") => {
    if (decision === "REJECTED" && !reason.trim()) return;
    setSubmitting(true);
    const res = await bffClient.reviewDocumentRequest(request.id, {
      decision,
      rejection_reason: decision === "REJECTED" ? reason.trim() : null,
    });
    setSubmitting(false);
    if (res.error) {
      onError(res.error.detail);
      return;
    }
    await onReviewed(
      decision === "ACCEPTED"
        ? `"${request.title}" accepted.`
        : `"${request.title}" returned to the client with your reason.`
    );
  };

  return (
    <div className="mt-3 space-y-2">
      {rejecting ? (
        <>
          <label htmlFor={id} className={labelClass}>
            Reason (shown to the client)
          </label>
          <textarea
            id={id}
            rows={2}
            maxLength={1000}
            className={fieldClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              className="bg-red-700"
              disabled={submitting || !reason.trim()}
              onClick={() => void decide("REJECTED")}
            >
              Send back to client
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="flex gap-2">
          <Button size="sm" disabled={submitting} onClick={() => void decide("ACCEPTED")}>
            Accept
          </Button>
          <Button size="sm" variant="secondary" disabled={submitting} onClick={() => setRejecting(true)}>
            Reject…
          </Button>
        </div>
      )}
    </div>
  );
}
