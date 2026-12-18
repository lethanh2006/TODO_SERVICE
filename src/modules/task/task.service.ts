import { Injectable } from '@nestjs/common';
import type { QueryFilter, UpdateQuery } from 'mongoose';

import { AppException } from '../../common/errors/app.exception';
import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { isManagementRole } from '../../common/utils/role.util';
import {
  PRIORITY_ORDER,
  type TaskDocument,
  type TaskPriority,
  type TaskStatus,
} from '../../schemas/task.schema';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import {
  assertCanAccess,
  assertManagement,
  assertNotClosed,
  assertValidId,
} from './task-access';
import { toPlainTask } from './task-presenter';
import { TaskReadService } from './task-read.service';
import {
  ASSIGNEE_TRANSITIONS,
  MANAGEMENT_TRANSITIONS,
} from './task-transitions';
import { TaskRepository } from './task.repository';

/** Các thao tác ghi công việc; phần đọc nằm ở `TaskReadService`. */
@Injectable()
export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly taskReadService: TaskReadService,
  ) {}

  /** Người được giao đã được Gateway kiểm tra tồn tại bên User trước khi gọi tới đây. */
  async create(dto: CreateTaskDto, user: AuthenticatedUser) {
    const title = dto.title.trim();
    if (!title) {
      throw new AppException('TASK_TITLE_REQUIRED');
    }
    if (dto.deadline) {
      const d = new Date(dto.deadline);
      if (isNaN(d.getTime())) {
        throw new AppException('TASK_DEADLINE_INVALID');
      }
    }
    const priority = dto.priority ?? 'medium';
    const priorityOrder = PRIORITY_ORDER[priority] ?? 2;
    const task = await this.tasks.create({
      ...dto,
      title,
      priority,
      priorityOrder,
      createdBy: user._id,
    });
    this.taskReadService.invalidateMine();
    return {
      message: 'Tạo công việc thành công',
      task: toPlainTask(task),
    };
  }

  /** Người được giao đã được Gateway kiểm tra tồn tại bên User trước khi gọi tới đây. */
  async assign(id: string, dto: AssignTaskDto) {
    assertValidId(id);
    const task = await this.loadTask(id);
    assertNotClosed(task);
    const updatedTask = await this.tasks.updateWhere(
      {
        _id: id,
        status: task.status,
        assignedTo: task.assignedTo ?? null,
      },
      { $set: { assignedTo: dto.assignedTo } },
    );
    if (!updatedTask) {
      throw new AppException('TASK_CHANGED');
    }
    this.taskReadService.invalidateMine();
    return { message: 'Giao lại công việc thành công', task: updatedTask };
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthenticatedUser) {
    assertValidId(id);
    assertManagement(user);

    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    if (dto.title !== undefined) {
      const title = dto.title.trim();
      if (!title) {
        throw new AppException('TASK_TITLE_REQUIRED');
      }
      set.title = title;
    }
    if (dto.description !== undefined) {
      if (dto.description === null) unset.description = 1;
      else set.description = dto.description;
    }
    if (dto.priority !== undefined) {
      set.priority = dto.priority;
      set.priorityOrder = PRIORITY_ORDER[dto.priority] ?? 2;
    }
    if (dto.deadline !== undefined) {
      if (dto.deadline === null) unset.deadline = 1;
      else {
        const d = new Date(dto.deadline);
        if (isNaN(d.getTime())) {
          throw new AppException('TASK_DEADLINE_INVALID');
        }
        set.deadline = d;
      }
    }

    if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) {
      throw new AppException('TASK_UPDATE_EMPTY');
    }

    const update: Record<string, unknown> = {};
    if (Object.keys(set).length > 0) update.$set = set;
    if (Object.keys(unset).length > 0) update.$unset = unset;
    return this.patchById(id, update, 'Cập nhật công việc thành công');
  }

  async updatePriority(
    id: string,
    priority: TaskPriority,
    user: AuthenticatedUser,
  ) {
    assertValidId(id);
    assertManagement(user);
    const task = await this.loadTask(id);
    assertNotClosed(task);
    const priorityOrder = PRIORITY_ORDER[priority] ?? 2;
    return this.patchById(
      id,
      { $set: { priority, priorityOrder } },
      'Cập nhật mức độ ưu tiên thành công',
    );
  }

  async remove(id: string) {
    assertValidId(id);
    const task = await this.tasks.deleteById(id);
    if (!task) throw new AppException('TASK_NOT_FOUND');
    this.taskReadService.invalidateMine();
    return { message: 'Xoá công việc thành công' };
  }

  async updateStatus(id: string, status: TaskStatus, user: AuthenticatedUser) {
    assertValidId(id);
    const task = await this.loadTask(id);
    assertCanAccess(task, user);
    if (task.status === status) {
      return { message: 'Trạng thái công việc không thay đổi', task };
    }

    const canManage = isManagementRole(user.role);
    const allowedTransitions = canManage
      ? MANAGEMENT_TRANSITIONS[task.status]
      : ASSIGNEE_TRANSITIONS[task.status];
    if (!allowedTransitions.includes(status)) {
      throw new AppException('TASK_STATUS_TRANSITION_INVALID', {
        from: task.status,
        to: status,
      });
    }

    const filter: QueryFilter<TaskDocument> = {
      _id: id,
      status: task.status,
    };
    if (!canManage) filter.assignedTo = user._id;
    const setFields: Record<string, unknown> = { status };
    if (status === 'done') {
      setFields.progress = 100;
    }
    const updatedTask = await this.tasks.updateWhere(filter, {
      $set: setFields,
    });
    if (!updatedTask) {
      throw new AppException('TASK_CHANGED');
    }
    this.taskReadService.invalidateMine();
    return {
      message: 'Cập nhật trạng thái công việc thành công',
      task: toPlainTask(updatedTask),
    };
  }

  async updateDeadline(
    id: string,
    deadlineStr: string,
    user: AuthenticatedUser,
  ) {
    assertValidId(id);
    assertManagement(user);
    const task = await this.loadTask(id);
    assertNotClosed(task);
    const deadline = new Date(deadlineStr);
    if (isNaN(deadline.getTime()) || deadline.getTime() <= Date.now()) {
      throw new AppException('TASK_DEADLINE_NOT_FUTURE');
    }
    return this.patchById(
      id,
      { $set: { deadline } },
      'Cập nhật hạn chót thành công',
    );
  }

  async updateProgress(id: string, progress: number, user: AuthenticatedUser) {
    assertValidId(id);
    const task = await this.loadTask(id);
    assertCanAccess(task, user);
    if (task.status !== 'in_progress') {
      throw new AppException('TASK_PROGRESS_NOT_IN_PROGRESS');
    }
    return this.patchById(
      id,
      { $set: { progress } },
      'Cập nhật tiến độ thành công',
    );
  }

  private async loadTask(id: string): Promise<TaskDocument> {
    const task = await this.tasks.findById(id);
    if (!task) throw new AppException('TASK_NOT_FOUND');
    return task;
  }

  private async patchById(
    id: string,
    update: UpdateQuery<TaskDocument>,
    message: string,
  ) {
    const task = await this.tasks.updateById(id, update);
    if (!task) throw new AppException('TASK_NOT_FOUND');
    this.taskReadService.invalidateMine();
    return { message, task: toPlainTask(task) };
  }
}
