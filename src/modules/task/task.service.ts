import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { QueryFilter, UpdateQuery } from 'mongoose';

import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { isManagementRole } from '../../common/utils/role.util';
import {
  PRIORITY_ORDER,
  type TaskDocument,
  type TaskPriority,
  type TaskStatus,
} from '../../schemas/task.schema';
import { UserClientService } from '../user-client/user-client.service';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import {
  assertCanAccess,
  assertManagement,
  assertNotClosed,
  assertValidId,
  taskNotFound,
} from './task-access';
import { rethrowOrFail } from './task-errors';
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
    private readonly userClient: UserClientService,
    private readonly taskReadService: TaskReadService,
  ) {}

  async create(dto: CreateTaskDto, user: AuthenticatedUser, requestId: string) {
    try {
      const title = dto.title.trim();
      if (!title) {
        throw new BadRequestException({
          message: 'Tiêu đề không được để trống',
        });
      }
      if (
        dto.assignedTo &&
        !(await this.userClient.exists(dto.assignedTo, requestId))
      ) {
        throw new BadRequestException({
          message: 'Người dùng được giao không tồn tại',
        });
      }
      if (dto.deadline) {
        const d = new Date(dto.deadline);
        if (isNaN(d.getTime())) {
          throw new BadRequestException({ message: 'Hạn chót không hợp lệ' });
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
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi tạo công việc');
    }
  }

  async assign(id: string, dto: AssignTaskDto, requestId: string) {
    try {
      assertValidId(id);
      const task = await this.loadTask(id);
      assertNotClosed(
        task,
        'Không thể giao lại công việc đã hoàn thành hoặc đã huỷ; hãy mở lại công việc trước',
      );
      try {
        if (!(await this.userClient.exists(dto.assignedTo, requestId))) {
          throw new BadRequestException({
            message: 'Người dùng được giao không tồn tại',
          });
        }
      } catch (error) {
        if (error instanceof HttpException) throw error;
        throw new ServiceUnavailableException({
          message: 'Không kết nối được dịch vụ người dùng',
        });
      }
      const updatedTask = await this.tasks.updateWhere(
        {
          _id: id,
          status: task.status,
          assignedTo: task.assignedTo ?? null,
        },
        { $set: { assignedTo: dto.assignedTo } },
      );
      if (!updatedTask) {
        throw new ConflictException({
          message:
            'Công việc đã thay đổi trạng thái hoặc người được giao; vui lòng tải lại',
        });
      }
      this.taskReadService.invalidateMine();
      return { message: 'Giao lại công việc thành công', task: updatedTask };
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi giao lại công việc');
    }
  }

  async update(id: string, dto: UpdateTaskDto, user: AuthenticatedUser) {
    try {
      assertValidId(id);
      assertManagement(
        user,
        'Chỉ nhóm quản trị được cập nhật nội dung công việc',
      );

      const set: Record<string, unknown> = {};
      const unset: Record<string, 1> = {};
      if (dto.title !== undefined) {
        const title = dto.title.trim();
        if (!title) {
          throw new BadRequestException({
            message: 'Tiêu đề không được để trống',
          });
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
            throw new BadRequestException({ message: 'Hạn chót không hợp lệ' });
          }
          set.deadline = d;
        }
      }

      if (Object.keys(set).length === 0 && Object.keys(unset).length === 0) {
        throw new BadRequestException({
          message: 'Cần cung cấp ít nhất một trường để cập nhật',
        });
      }

      const update: Record<string, unknown> = {};
      if (Object.keys(set).length > 0) update.$set = set;
      if (Object.keys(unset).length > 0) update.$unset = unset;
      return await this.patchById(id, update, 'Cập nhật công việc thành công');
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi cập nhật công việc');
    }
  }

  async updatePriority(
    id: string,
    priority: TaskPriority,
    user: AuthenticatedUser,
  ) {
    try {
      assertValidId(id);
      assertManagement(
        user,
        'Chỉ nhóm quản trị được thay đổi mức độ ưu tiên công việc',
      );
      const task = await this.loadTask(id);
      assertNotClosed(
        task,
        'Không thể thay đổi mức độ ưu tiên của công việc đã hoàn thành hoặc đã huỷ',
      );
      const priorityOrder = PRIORITY_ORDER[priority] ?? 2;
      return await this.patchById(
        id,
        { $set: { priority, priorityOrder } },
        'Cập nhật mức độ ưu tiên thành công',
      );
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi cập nhật mức độ ưu tiên');
    }
  }

  async remove(id: string) {
    try {
      assertValidId(id);
      const task = await this.tasks.deleteById(id);
      if (!task) throw taskNotFound();
      this.taskReadService.invalidateMine();
      return { message: 'Xoá công việc thành công' };
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi xoá công việc');
    }
  }

  async updateStatus(id: string, status: TaskStatus, user: AuthenticatedUser) {
    try {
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
        throw new ConflictException({
          message: `Không thể chuyển trạng thái công việc từ ${task.status} sang ${status}`,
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
        throw new ConflictException({
          message:
            'Công việc đã thay đổi trạng thái hoặc người được giao; vui lòng tải lại',
        });
      }
      this.taskReadService.invalidateMine();
      return {
        message: 'Cập nhật trạng thái công việc thành công',
        task: toPlainTask(updatedTask),
      };
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi cập nhật trạng thái công việc');
    }
  }

  async updateDeadline(
    id: string,
    deadlineStr: string,
    user: AuthenticatedUser,
  ) {
    try {
      assertValidId(id);
      assertManagement(
        user,
        'Chỉ nhóm quản trị được thay đổi hạn chót công việc',
      );
      const task = await this.loadTask(id);
      assertNotClosed(
        task,
        'Không thể thay đổi hạn chót của công việc đã hoàn thành hoặc đã huỷ',
      );
      const deadline = new Date(deadlineStr);
      if (isNaN(deadline.getTime()) || deadline.getTime() <= Date.now()) {
        throw new BadRequestException({
          message: 'Hạn chót phải lớn hơn thời điểm hiện tại',
        });
      }
      return await this.patchById(
        id,
        { $set: { deadline } },
        'Cập nhật hạn chót thành công',
      );
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi cập nhật hạn chót');
    }
  }

  async updateProgress(id: string, progress: number, user: AuthenticatedUser) {
    try {
      assertValidId(id);
      const task = await this.loadTask(id);
      assertCanAccess(task, user);
      if (task.status !== 'in_progress') {
        throw new ConflictException({
          message:
            'Chỉ có thể cập nhật tiến độ khi công việc đang được thực hiện (in_progress)',
        });
      }
      return await this.patchById(
        id,
        { $set: { progress } },
        'Cập nhật tiến độ thành công',
      );
    } catch (error) {
      rethrowOrFail(error, 'Lỗi khi cập nhật tiến độ');
    }
  }

  private async loadTask(id: string): Promise<TaskDocument> {
    const task = await this.tasks.findById(id);
    if (!task) throw taskNotFound();
    return task;
  }

  private async patchById(
    id: string,
    update: UpdateQuery<TaskDocument>,
    message: string,
  ) {
    const task = await this.tasks.updateById(id, update);
    if (!task) throw taskNotFound();
    this.taskReadService.invalidateMine();
    return { message, task: toPlainTask(task) };
  }
}
