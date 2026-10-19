import type { QueryFilter } from 'mongoose';

import type { TaskDocument } from '../../schemas/task.schema';
import type { MyTaskQueryDto, TaskQueryDto } from './dto/task-query.dto';

type TaskListQuery = MyTaskQueryDto | TaskQueryDto;

/** Gộp bộ lọc từ query vào `baseFilter` (phạm vi quyền); `assignedTo` trên query không ghi đè phạm vi đó. */
export function buildTaskFilter(
  query: TaskListQuery,
  baseFilter: QueryFilter<TaskDocument>,
): QueryFilter<TaskDocument> {
  const filter: QueryFilter<TaskDocument> = { ...baseFilter };
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (
    'assignedTo' in query &&
    query.assignedTo &&
    baseFilter.assignedTo === undefined
  ) {
    filter.assignedTo = query.assignedTo;
  }
  if ('createdBy' in query && query.createdBy) {
    filter.createdBy = query.createdBy;
  }
  if (query.deadlineFrom || query.deadlineTo) {
    const deadlineFilter: Record<string, Date> = {};
    if (query.deadlineFrom) deadlineFilter.$gte = new Date(query.deadlineFrom);
    if (query.deadlineTo) deadlineFilter.$lte = new Date(query.deadlineTo);
    filter.deadline = deadlineFilter;
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ title: pattern }, { description: pattern }];
  }
  return filter;
}

/** Thứ tự sắp xếp của danh sách; `_id` luôn là khoá phân xử khi bằng nhau. */
export function buildTaskSort(query: TaskListQuery): Record<string, 1 | -1> {
  const sort: Record<string, 1 | -1> = {};
  const dir: 1 | -1 = query.order === 'asc' ? 1 : -1;
  if (query.sortBy === 'priority') {
    sort.priorityOrder = dir;
  } else if (query.sortBy === 'deadline') {
    sort.deadline = dir;
  } else if (query.sortBy === 'title') {
    sort.title = dir;
  } else if (query.sortBy === 'updatedAt') {
    sort.updatedAt = dir;
  } else if (query.sortBy === 'createdAt') {
    sort.createdAt = dir;
  } else {
    sort.createdAt = -1;
  }
  sort._id = -1;
  return sort;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
