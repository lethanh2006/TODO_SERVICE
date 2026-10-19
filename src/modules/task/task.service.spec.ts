import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import type { UserClientService } from '../user-client/user-client.service';
import type { MyTaskQueryDto } from './dto/task-query.dto';
import type { UpdateTaskDto } from './dto/update-task.dto';
import { TaskReadService } from './task-read.service';
import type { TaskRepository } from './task.repository';
import { TaskService } from './task.service';

const TASK_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439012';
const OTHER_USER_ID = '507f1f77bcf86cd799439013';
const MANAGER_ID = '507f1f77bcf86cd799439014';

function createHarness() {
  const tasks = {
    create: jest.fn(),
    findById: jest.fn(),
    updateById: jest.fn(),
    updateWhere: jest.fn(),
    deleteById: jest.fn(),
    findPage: jest.fn(),
  };
  const userClient = {
    enrichTasks: jest.fn(),
    exists: jest.fn(),
  };
  const repository = tasks as unknown as TaskRepository;
  const reads = new TaskReadService(
    repository,
    userClient as unknown as UserClientService,
  );
  const service = new TaskService(
    repository,
    userClient as unknown as UserClientService,
    reads,
  );

  return { service, reads, tasks, userClient };
}

describe('TaskService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('cập nhật nội dung bằng set/unset và chuẩn hóa tiêu đề', async () => {
    const { service, tasks } = createHarness();
    const updated = { _id: TASK_ID, title: 'Báo cáo tuần' };
    tasks.updateById.mockResolvedValue(updated);
    const dto: UpdateTaskDto = {
      title: '  Báo cáo tuần  ',
      description: null,
      deadline: null,
    };

    await expect(
      service.update(TASK_ID, dto, {
        _id: MANAGER_ID,
        role: 'manager',
      }),
    ).resolves.toEqual({
      message: 'Cập nhật công việc thành công',
      task: updated,
    });
    expect(tasks.updateById).toHaveBeenCalledWith(TASK_ID, {
      $set: { title: 'Báo cáo tuần' },
      $unset: { description: 1, deadline: 1 },
    });
  });

  it('không cho người dùng thường sửa nội dung công việc', async () => {
    const { service, tasks } = createHarness();

    await expect(
      service.update(
        TASK_ID,
        { title: 'Không hợp lệ' },
        { _id: USER_ID, role: 'user' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tasks.updateById).not.toHaveBeenCalled();
  });

  it('từ chối PATCH nội dung rỗng', async () => {
    const { service, tasks } = createHarness();

    await expect(
      service.update(TASK_ID, {}, { _id: MANAGER_ID, role: 'manager' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tasks.updateById).not.toHaveBeenCalled();
  });

  it('không cho người được giao bỏ qua chuỗi trạng thái', async () => {
    const { service, tasks } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'todo',
    });

    await expect(
      service.updateStatus(TASK_ID, 'done', {
        _id: USER_ID,
        role: 'user',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tasks.updateWhere).not.toHaveBeenCalled();
  });

  it('cập nhật trạng thái người được giao bằng điều kiện chống ghi đè', async () => {
    const { service, tasks } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'todo',
    });
    const updated = {
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'in_progress',
    };
    tasks.updateWhere.mockResolvedValue(updated);

    await expect(
      service.updateStatus(TASK_ID, 'in_progress', {
        _id: USER_ID,
        role: 'waiter',
      }),
    ).resolves.toEqual({
      message: 'Cập nhật trạng thái công việc thành công',
      task: updated,
    });
    expect(tasks.updateWhere).toHaveBeenCalledWith(
      { _id: TASK_ID, status: 'todo', assignedTo: USER_ID },
      { $set: { status: 'in_progress' } },
    );
  });

  it('cho khối quản trị mở lại công việc đã huỷ', async () => {
    const { service, tasks } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'cancelled',
    });
    tasks.updateWhere.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'todo',
    });

    await service.updateStatus(TASK_ID, 'todo', {
      _id: MANAGER_ID,
      role: 'manager',
    });

    expect(tasks.updateWhere).toHaveBeenCalledWith(
      { _id: TASK_ID, status: 'cancelled' },
      { $set: { status: 'todo' } },
    );
  });

  it('báo xung đột nếu trạng thái đổi trong lúc cập nhật', async () => {
    const { service, tasks } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'todo',
    });
    tasks.updateWhere.mockResolvedValue(null);

    await expect(
      service.updateStatus(TASK_ID, 'in_progress', {
        _id: USER_ID,
        role: 'user',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('giao việc bằng điều kiện trạng thái để không đè cập nhật đồng thời', async () => {
    const { service, tasks, userClient } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'in_progress',
    });
    userClient.exists.mockResolvedValue(true);
    const updated = {
      _id: TASK_ID,
      assignedTo: OTHER_USER_ID,
      status: 'in_progress',
    };
    tasks.updateWhere.mockResolvedValue(updated);

    await expect(
      service.assign(TASK_ID, { assignedTo: OTHER_USER_ID }, 'request-5'),
    ).resolves.toEqual({
      message: 'Giao lại công việc thành công',
      task: updated,
    });
    expect(tasks.updateWhere).toHaveBeenCalledWith(
      { _id: TASK_ID, status: 'in_progress', assignedTo: USER_ID },
      { $set: { assignedTo: OTHER_USER_ID } },
    );
  });

  it('báo xung đột nếu việc bị đổi trong lúc giao lại', async () => {
    const { service, tasks, userClient } = createHarness();
    tasks.findById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: USER_ID,
      status: 'todo',
    });
    userClient.exists.mockResolvedValue(true);
    tasks.updateWhere.mockResolvedValue(null);

    await expect(
      service.assign(TASK_ID, { assignedTo: OTHER_USER_ID }, 'request-race'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each(['done', 'cancelled'] as const)(
    'không giao lại công việc ở trạng thái %s',
    async (status) => {
      const { service, tasks, userClient } = createHarness();
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        assignedTo: USER_ID,
        status,
      });

      await expect(
        service.assign(TASK_ID, { assignedTo: OTHER_USER_ID }, 'request-6'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(userClient.exists).not.toHaveBeenCalled();
      expect(tasks.updateWhere).not.toHaveBeenCalled();
    },
  );

  describe('updateDeadline', () => {
    it('chặn người dùng thường đổi hạn chót', async () => {
      const { service } = createHarness();
      await expect(
        service.updateDeadline(TASK_ID, '2030-01-01T00:00:00.000Z', {
          _id: USER_ID,
          role: 'waiter',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('chặn đổi hạn chót về thời điểm quá khứ', async () => {
      const { service, tasks } = createHarness();
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        status: 'in_progress',
      });
      await expect(
        service.updateDeadline(TASK_ID, '2020-01-01T00:00:00.000Z', {
          _id: MANAGER_ID,
          role: 'manager',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('chặn đổi hạn chót khi công việc đã xong hoặc huỷ', async () => {
      const { service, tasks } = createHarness();
      tasks.findById.mockResolvedValue({ _id: TASK_ID, status: 'done' });
      await expect(
        service.updateDeadline(TASK_ID, '2030-01-01T00:00:00.000Z', {
          _id: MANAGER_ID,
          role: 'manager',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('cập nhật hạn chót thành công', async () => {
      const { service, tasks } = createHarness();
      const futureDate = '2030-01-01T00:00:00.000Z';
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        status: 'in_progress',
      });
      const updated = { _id: TASK_ID, deadline: new Date(futureDate) };
      tasks.updateById.mockResolvedValue(updated);

      const result = await service.updateDeadline(TASK_ID, futureDate, {
        _id: MANAGER_ID,
        role: 'manager',
      });
      expect(result.message).toBe('Cập nhật hạn chót thành công');
      expect(result.task).toEqual(expect.objectContaining({ _id: TASK_ID }));
    });
  });

  describe('updateProgress', () => {
    it('chặn khi task không ở trạng thái in_progress', async () => {
      const { service, tasks } = createHarness();
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        assignedTo: USER_ID,
        status: 'todo',
      });
      await expect(
        service.updateProgress(TASK_ID, 50, { _id: USER_ID, role: 'waiter' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('chặn người dùng khác không được giao cập nhật tiến độ', async () => {
      const { service, tasks } = createHarness();
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        assignedTo: OTHER_USER_ID,
        status: 'in_progress',
      });
      await expect(
        service.updateProgress(TASK_ID, 50, { _id: USER_ID, role: 'waiter' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('cập nhật tiến độ thành công khi người được giao gọi', async () => {
      const { service, tasks } = createHarness();
      tasks.findById.mockResolvedValue({
        _id: TASK_ID,
        assignedTo: USER_ID,
        status: 'in_progress',
      });
      const updated = { _id: TASK_ID, progress: 75 };
      tasks.updateById.mockResolvedValue(updated);

      const result = await service.updateProgress(TASK_ID, 75, {
        _id: USER_ID,
        role: 'waiter',
      });
      expect(result.message).toBe('Cập nhật tiến độ thành công');
      expect(result.task.progress).toBe(75);
    });
  });

  describe('vô hiệu hóa danh sách cá nhân đã cache', () => {
    const manager = { _id: MANAGER_ID, role: 'manager' };

    it('mọi thao tác ghi thành công đều báo cho TaskReadService', async () => {
      const { service, reads, tasks, userClient } = createHarness();
      const invalidate = jest.spyOn(reads, 'invalidateMine');
      const todo = { _id: TASK_ID, assignedTo: USER_ID, status: 'todo' };
      const updated = { _id: TASK_ID };
      tasks.create.mockResolvedValue(updated);
      tasks.findById.mockResolvedValue(todo);
      tasks.updateById.mockResolvedValue(updated);
      tasks.updateWhere.mockResolvedValue(updated);
      tasks.deleteById.mockResolvedValue(updated);
      userClient.exists.mockResolvedValue(true);

      await service.create({ title: 'Mới' }, manager, 'request');
      await service.assign(TASK_ID, { assignedTo: OTHER_USER_ID }, 'request');
      await service.update(TASK_ID, { title: 'Sửa' }, manager);
      await service.updatePriority(TASK_ID, 'high', manager);
      await service.updateStatus(TASK_ID, 'in_progress', manager);
      await service.updateDeadline(
        TASK_ID,
        '2999-01-01T00:00:00.000Z',
        manager,
      );
      tasks.findById.mockResolvedValue({ ...todo, status: 'in_progress' });
      await service.updateProgress(TASK_ID, 10, { _id: USER_ID, role: 'user' });
      await service.remove(TASK_ID);

      expect(invalidate).toHaveBeenCalledTimes(8);
    });

    it('không báo khi thao tác ghi thất bại', async () => {
      const { service, reads, tasks } = createHarness();
      const invalidate = jest.spyOn(reads, 'invalidateMine');
      tasks.updateById.mockResolvedValue(null);
      tasks.deleteById.mockResolvedValue(null);

      await expect(
        service.update(TASK_ID, { title: 'Sửa' }, manager),
      ).rejects.toMatchObject({ status: 404 });
      await expect(service.remove(TASK_ID)).rejects.toMatchObject({
        status: 404,
      });

      expect(invalidate).not.toHaveBeenCalled();
    });

    it('danh sách cá nhân được đọc lại từ DB sau khi có thao tác ghi', async () => {
      const { service, reads, tasks, userClient } = createHarness();
      tasks.findPage.mockResolvedValue({ rows: [{ _id: TASK_ID }], total: 1 });
      userClient.enrichTasks.mockResolvedValue([{ _id: TASK_ID }]);
      tasks.create.mockResolvedValue({ _id: 'new-task' });
      const user = { _id: USER_ID, role: 'user' };
      const query: MyTaskQueryDto = { page: 1, limit: 20 };

      await reads.findMine(user, query, 'payload', 'request-first');
      await reads.findMine(user, query, 'payload', 'request-cached');
      expect(tasks.findPage).toHaveBeenCalledTimes(1);

      await service.create({ title: 'new task' }, user, 'request-create');
      await reads.findMine(user, query, 'payload', 'request-after-write');
      expect(tasks.findPage).toHaveBeenCalledTimes(2);
    });
  });
});
