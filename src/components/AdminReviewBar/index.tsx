"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/Link";
import RejectionModal from "./RejectionModal";
import styles from "./AdminReviewBar.module.css";

interface AdminReviewBarProps {
  memberId: string;
  memberName: string;
}

export default function AdminReviewBar({ memberId, memberName }: AdminReviewBarProps) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => setVisible(true));
  }, []);

  // The admin page's own routes. They also refresh the shared public pages, and
  // review-only admins can't write to a member's row from the browser.
  const review = async (action: "approve" | "reject", body?: { feedback: string }) => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${memberId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      if (!res.ok) {
        const reply = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(reply.error || "Couldn’t save your review. Please try again.");
      }
      setShowRejectModal(false);
      router.push("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save your review. Please try again.");
    }
    setActionLoading(false);
  };
  const handleApprove = () => review("approve");
  const handleRejectConfirm = (feedback: string) => review("reject", { feedback });

  return (
    <>
      <div className={`${styles.bar} ${visible ? styles.barVisible : ""}`}>
        <span className={styles.label} role={error ? "alert" : undefined}>{error ?? "Previewing profile"}</span>
        <div className={styles.actions}>
          <Link href="/admin" className={styles.backButton}>
            ← Back
          </Link>
          <button
            onClick={() => { setError(null); setShowRejectModal(true); }}
            disabled={actionLoading}
            className={styles.rejectButton}
          >
            Reject
          </button>
          <button
            onClick={handleApprove}
            disabled={actionLoading}
            className={styles.approveButton}
          >
            Approve
          </button>
        </div>
      </div>

      {showRejectModal && (
        <RejectionModal
          memberName={memberName}
          loading={actionLoading}
          error={error}
          onConfirm={handleRejectConfirm}
          onCancel={() => setShowRejectModal(false)}
        />
      )}
    </>
  );
}
