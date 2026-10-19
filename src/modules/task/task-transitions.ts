import type { TaskStatus } from '../../schemas/task.schema';

export const ASSIGNEE_TRANSITIONS: Readonly<
  Record<TaskStatus, readonly TaskStatus[]>
> = {
  todo: ['in_progress'],
  in_progress: ['done'],
  done: [],
  cancelled: [],
};

/** Quản lý được phép mở lại việc đã xong hoặc đã huỷ. */
export const MANAGEMENT_TRANSITIONS: Readonly<
  Record<TaskStatus, readonly TaskStatus[]>
> = {
  todo: ['in_progress', 'cancelled'],
  in_progress: ['todo', 'done', 'cancelled'],
  done: ['in_progress'],
  cancelled: ['todo'],
};
