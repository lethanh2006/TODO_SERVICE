import { isValidObjectId } from 'mongoose';

import { AppException } from '../../common/errors/app.exception';
import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { isManagementRole } from '../../common/utils/role.util';
import type { TaskStatus } from '../../schemas/task.schema';

function matchesId(value: unknown, expected: string): boolean {
  if (typeof value === 'string') return value === expected;
  if (!value || typeof value !== 'object') return false;
  const toHexString = (value as { toHexString?: unknown }).toHexString;
  if (typeof toHexString !== 'function') return false;
  return (toHexString as () => string).call(value) === expected;
}

export function assertValidId(id: string): void {
  if (!isValidObjectId(id)) {
    throw new AppException('TASK_ID_INVALID');
  }
}

/** Chỉ người được giao hoặc nhóm quản trị mới được xem công việc. */
export function assertCanAccess(
  task: { assignedTo?: unknown },
  user: AuthenticatedUser,
): void {
  const assigned = matchesId(task.assignedTo, user._id);
  if (!assigned && !isManagementRole(user.role)) {
    throw new AppException('TASK_ACCESS_DENIED');
  }
}

export function assertManagement(user: AuthenticatedUser): void {
  if (!isManagementRole(user.role)) {
    throw new AppException('TASK_MANAGEMENT_ONLY');
  }
}

/** Việc đã xong hoặc đã huỷ bị khoá, không cho thay đổi. */
export function assertNotClosed(task: { status: TaskStatus }): void {
  if (task.status === 'done' || task.status === 'cancelled') {
    throw new AppException('TASK_CLOSED');
  }
}
