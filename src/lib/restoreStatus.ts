// What a restore does to a record that is already on the aircraft: the record is kept,
// but work finished in the backup is not handed back as still to do.

/** A Pending transaction takes the backup's confirmed status; anything else is left alone. */
export function transactionStatusPatch(
  existing: { status?: string | null },
  backup: { status?: string | null },
): { status: string } | null {
  if (existing.status !== "Pending") return null;
  if (!backup.status || backup.status === "Pending") return null;
  return { status: backup.status };
}

/** An open reminder that the backup shows as completed becomes completed; never the reverse. */
export function notificationCompletionPatch(
  existing: { is_completed?: boolean | null },
  backup: { is_completed?: boolean | null; completed_at?: string | null },
): { is_completed: true; completed_at: string | null } | null {
  if (existing.is_completed || !backup.is_completed) return null;
  return { is_completed: true, completed_at: backup.completed_at ?? null };
}
