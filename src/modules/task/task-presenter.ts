/** Đổi sang object thường và thêm cờ `overdue`/`isOverdue` mà client đang đọc. */
export function toPlainTask<T>(task: T): T {
  if (!task || typeof task !== 'object') return task;
  const plain: Record<string, unknown> =
    typeof (task as { toObject?: unknown }).toObject === 'function'
      ? (
          task as unknown as { toObject: () => Record<string, unknown> }
        ).toObject()
      : { ...(task as Record<string, unknown>) };
  if (plain.deadline != null) {
    const deadlineDate = new Date(plain.deadline as string | Date);
    const isOverdue =
      !isNaN(deadlineDate.getTime()) &&
      deadlineDate.getTime() < Date.now() &&
      plain.status !== 'done' &&
      plain.status !== 'cancelled';
    plain.overdue = isOverdue;
    plain.isOverdue = isOverdue;
  }
  return plain as T;
}
