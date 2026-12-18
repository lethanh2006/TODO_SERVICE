import { Injectable } from '@nestjs/common';
import type { QueryFilter } from 'mongoose';

import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { ReadCache } from '../../common/utils/read-cache';
import { isManagementRole } from '../../common/utils/role.util';
import type { TaskDocument } from '../../schemas/task.schema';
import { MyTaskQueryDto, TaskQueryDto } from './dto/task-query.dto';
import { assertCanAccess, assertValidId, taskNotFound } from './task-access';
import { fail, rethrowOrFail } from './task-errors';
import { toPlainTask } from './task-presenter';
import { buildTaskFilter, buildTaskSort } from './task-query';
import { TaskRepository } from './task.repository';

const MINE_CACHE_TTL_MS = 5_000;

type TaskPageResult = {
  tasks: Record<string, unknown>[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

@Injectable()
export class TaskReadService {
  private readonly mineReads = new ReadCache<TaskPageResult>(MINE_CACHE_TTL_MS);

  constructor(private readonly tasks: TaskRepository) {}

  /** Các thao tác ghi gọi hàm này để trang "việc của tôi" đã cache không bị cũ. */
  invalidateMine(): void {
    this.mineReads.invalidate();
  }

  async findAll(query: TaskQueryDto) {
    try {
      return await this.findPage(query, {});
    } catch (error) {
      fail(error, 'Lỗi khi lấy danh sách công việc');
    }
  }

  async findMine(user: AuthenticatedUser, query: MyTaskQueryDto) {
    try {
      const userId = user._id;
      const generation = this.mineReads.generation;
      const key = JSON.stringify([
        generation,
        userId,
        user.role?.toLowerCase() ?? '',
        query.page ?? 1,
        query.limit ?? 20,
        query.status ?? null,
        query.priority ?? null,
        query.search?.trim() || null,
        query.sortBy ?? null,
        query.order ?? null,
        query.deadlineFrom ?? null,
        query.deadlineTo ?? null,
      ]);
      return await this.mineReads.read(key, generation, () =>
        this.findPage(query, { assignedTo: userId }),
      );
    } catch (error) {
      fail(error, 'Lỗi khi lấy danh sách công việc');
    }
  }

  async findOne(id: string, user: AuthenticatedUser) {
    try {
      assertValidId(id);
      const task = await this.tasks.findLeanById(id);
      if (!task) throw taskNotFound();
      assertCanAccess(task, user);
      return { task: toPlainTask(task) };
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi lấy chi tiết công việc');
    }
  }

  async getOverdue(user: AuthenticatedUser) {
    try {
      return await this.listByDeadline({ $lt: new Date() }, user);
    } catch (error) {
      fail(error, 'Lỗi khi lấy danh sách công việc quá hạn');
    }
  }

  async getUpcomingDeadline(days: number, user: AuthenticatedUser) {
    try {
      const now = new Date();
      const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      return await this.listByDeadline({ $gte: now, $lte: future }, user);
    } catch (error) {
      fail(error, 'Lỗi khi lấy danh sách công việc sắp đến hạn');
    }
  }

  /** Việc chưa xong có hạn chót khớp điều kiện; người không phải quản lý chỉ thấy việc của mình. */
  private async listByDeadline(
    deadline: QueryFilter<TaskDocument>['deadline'],
    user: AuthenticatedUser,
  ) {
    const filter: QueryFilter<TaskDocument> = {
      deadline,
      status: { $nin: ['done', 'cancelled'] },
    };
    if (!isManagementRole(user.role)) {
      filter.assignedTo = user._id;
    }
    const rows = await this.tasks.findByDeadline(filter);
    return {
      tasks: rows.map((t) => toPlainTask(t)),
      total: rows.length,
    };
  }

  private async findPage(
    query: MyTaskQueryDto | TaskQueryDto,
    baseFilter: QueryFilter<TaskDocument>,
  ): Promise<TaskPageResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter = buildTaskFilter(query, baseFilter);
    const sort = buildTaskSort(query);
    const { rows, total } = await this.tasks.findPage(
      filter,
      sort,
      page,
      limit,
    );
    return {
      tasks: rows.map((t) => toPlainTask(t)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
