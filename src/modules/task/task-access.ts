import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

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
    throw new BadRequestException({ message: 'ID công việc không hợp lệ' });
  }
}

export function taskNotFound(): NotFoundException {
  return new NotFoundException({ message: 'Không tìm thấy công việc' });
}

/** Chỉ người được giao hoặc nhóm quản trị mới được xem công việc. */
export function assertCanAccess(
  task: { assignedTo?: unknown },
  user: AuthenticatedUser,
): void {
  const assigned = matchesId(task.assignedTo, user._id);
  if (!assigned && !isManagementRole(user.role)) {
    throw new ForbiddenException({
      message: 'Từ chối truy cập: Không được giao công việc này',
    });
  }
}

export function assertManagement(
  user: AuthenticatedUser,
  message: string,
): void {
  if (!isManagementRole(user.role)) throw new ForbiddenException({ message });
}

/** Việc đã xong hoặc đã huỷ bị khoá, không cho thay đổi. */
export function assertNotClosed(
  task: { status: TaskStatus },
  message: string,
): void {
  if (task.status === 'done' || task.status === 'cancelled') {
    throw new ConflictException({ message });
  }
}
