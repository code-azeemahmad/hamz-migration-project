"use client";

import { useId, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MessageThread } from "@/components/workspace/message-thread";
import { EmptyState, ErrorState, LoadingState, SectionHeader, labelClass, fieldClass } from "@/components/workspace/workspace-ui";
import type { PortalData } from "@/components/portal/portal-data";
import { bffClient } from "@/lib/bff-client";

export function PortalMessages({ data }: { data: PortalData }) {
  const { cases, unreadMessages } = data;
  const id = useId();
  const all = cases.data ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const caseId = selected ?? all[0]?.id ?? null;
  const current = all.find((c) => c.id === caseId);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Messages"
        description="Secure messages with your HAMZ Migration team about your case. Please do not send passport numbers or upload documents here — use the Documents tab."
      />
      {cases.isLoading ? (
        <LoadingState />
      ) : cases.error ? (
        <ErrorState error={cases.error} onRetry={cases.reload} />
      ) : all.length === 0 || !caseId ? (
        <EmptyState title="Messaging opens when your case is created">
          Once our team opens a case for you, you can message them here.
        </EmptyState>
      ) : (
        <Card className="bg-white">
          <CardHeader className="space-y-3">
            {all.length > 1 && (
              <div>
                <label htmlFor={`${id}-case`} className={labelClass}>
                  Case
                </label>
                <select
                  id={`${id}-case`}
                  className={fieldClass}
                  value={caseId}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  {all.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.case_reference} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <CardTitle as="h2" className="text-base">
              {current ? `${current.case_reference} · ${current.title}` : "Conversation"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MessageThread
              key={caseId}
              caseId={caseId}
              viewer="APPLICANT"
              load={bffClient.getApplicantMessages}
              send={bffClient.sendApplicantMessage}
              markRead={bffClient.markApplicantMessagesRead}
              onRead={() => void unreadMessages.reload()}
              composerHint="Your consultant will reply here. Messages are not monitored outside business hours."
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
