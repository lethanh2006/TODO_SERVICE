import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import type { UserClientService } from '../user-client/user-client.service';
import { MyTaskQueryDto, type TaskQueryDto } from './dto/task-query.dto';
import { TaskReadService } from './task-read.service';
import type { TaskRepository } from './task.repository';

const TASK_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439012';
const OTHER_USER_ID = '507f1f77bcf86cd799439013';
const MANAGER_ID = '507f1f77bcf86cd799439014';

function createHarness() {
  const tasks = {
    findPage: jest.fn(),
    findLeanById: jest.fn(),
    findByDeadline: jest.fn(),
  };
  const userClient = { enrichTasks: jest.fn() };
  const service = new TaskReadService(
    tasks as unknown as TaskRepository,
    userClient as unknown as UserClientService,
  );

  return { service, tasks, userClient };
}

describe('TaskReadService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lọc, phân trang và escape ký tự regex cho danh sách quản trị', async () => {
    const { service, tasks, userClient } = createHarness();
    tasks.findPage.mockResolvedValue({ rows: [{ _id: TASK_ID }], total: 21 });
    userClient.enrichTasks.mockResolvedValue([
      { _id: TASK_ID, assignedTo: { _id: USER_ID, username: 'an' } },
    ]);
    const query = {
      status: 'todo',
      priority: 'high',
      assignedTo: USER_ID,
      createdBy: MANAGER_ID,
      search: 'A+B',
      page: 2,
      limit: 10,
    } as TaskQueryDto;

    const result = await service.findAll(query, 'payload', 'request-1');

    const [filter, sort, page, limit] = tasks.findPage.mock.calls[0] as [
      Record<string, unknown> & { $or: Array<Record<string, RegExp>> },
      Record<string, number>,
      number,
      number,
    ];
    expect(filter).toEqual(
      expect.objectContaining({
        status: 'todo',
        priority: 'high',
        assignedTo: USER_ID,
        createdBy: MANAGER_ID,
      }),
    );
    expect(filter.$or[0]?.title.source).toBe('A\\+B');
    expect(filter.$or[1]?.description.source).toBe('A\\+B');
    expect(sort).toEqual({ createdAt: -1, _id: -1 });
    expect([page, limit]).toEqual([2, 10]);
    expect(userClient.enrichTasks).toHaveBeenCalledWith(
      [{ _id: TASK_ID }],
      'payload',
      'request-1',
    );
    expect(result.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 21,
      totalPages: 3,
    });
  });

  it('luôn khóa danh sách cá nhân theo người đang đăng nhập', async () => {
    const { service, tasks } = createHarness();
    tasks.findPage.mockResolvedValue({ rows: [], total: 0 });
    const tamperedQuery = {
      assignedTo: OTHER_USER_ID,
      page: 1,
      limit: 20,
    } as unknown as MyTaskQueryDto;

    await service.findMine(
      { _id: USER_ID, role: 'user' },
      tamperedQuery,
      'payload',
      'request-2',
    );

    expect(tasks.findPage).toHaveBeenCalledWith(
      { assignedTo: USER_ID },
      expect.anything(),
      1,
      20,
    );
  });

  it('danh sách cá nhân không gọi User Service', async () => {
    const { service, tasks, userClient } = createHarness();
    const rows = [{ _id: TASK_ID }];
    tasks.findPage.mockResolvedValue({ rows, total: 1 });

    const query: MyTaskQueryDto = { page: 1, limit: 20 };
    const result = await service.findMine(
      { _id: USER_ID, role: 'user' },
      query,
      'payload',
      'request-optimized',
    );

    expect(result.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
    });
    expect(result.tasks).toEqual(rows);
    expect(userClient.enrichTasks).not.toHaveBeenCalled();
  });

  it('gộp lượt đọc đồng thời, cache 5 giây và vô hiệu hóa khi invalidateMine được gọi', async () => {
    const { service, tasks, userClient } = createHarness();
    const rows = [{ _id: TASK_ID }];
    let resolvePage!: (value: { rows: typeof rows; total: number }) => void;
    tasks.findPage.mockReturnValue(
      new Promise((resolve) => {
        resolvePage = resolve;
      }),
    );
    const query: MyTaskQueryDto = { page: 1, limit: 20 };
    const user = { _id: USER_ID, role: 'user' };
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);

    const first = service.findMine(user, query, 'payload', 'request-first');
    const concurrent = service.findMine(
      user,
      query,
      'payload',
      'request-concurrent',
    );

    expect(tasks.findPage).toHaveBeenCalledTimes(1);
    resolvePage({ rows, total: 1 });
    const [firstResult, concurrentResult] = await Promise.all([
      first,
      concurrent,
    ]);

    expect(firstResult).toEqual(concurrentResult);
    expect(userClient.enrichTasks).not.toHaveBeenCalled();

    await service.findMine(user, query, 'payload', 'request-after-completion');
    expect(tasks.findPage).toHaveBeenCalledTimes(1);
    now.mockReturnValue(6_000);
    await service.findMine(user, query, 'payload', 'request-after-expiration');
    expect(tasks.findPage).toHaveBeenCalledTimes(2);

    service.invalidateMine();
    await service.findMine(user, query, 'payload', 'request-after-write');
    expect(tasks.findPage).toHaveBeenCalledTimes(3);
  });

  it('DTO danh sách cá nhân loại bỏ bộ lọc chỉ dành cho quản trị', async () => {
    const query = plainToInstance(MyTaskQueryDto, {
      assignedTo: OTHER_USER_ID,
      createdBy: MANAGER_ID,
      page: '2',
      search: '  bàn 3  ',
    });

    await expect(validate(query, { whitelist: true })).resolves.toEqual([]);

    expect(query.page).toBe(2);
    expect(query.search).toBe('bàn 3');
    expect('assignedTo' in query).toBe(false);
    expect('createdBy' in query).toBe(false);
  });

  it('chỉ người được giao hoặc khối quản trị được xem chi tiết', async () => {
    const { service, tasks, userClient } = createHarness();
    tasks.findLeanById.mockResolvedValue({
      _id: TASK_ID,
      assignedTo: OTHER_USER_ID,
    });

    await expect(
      service.findOne(
        TASK_ID,
        { _id: USER_ID, role: 'waiter' },
        'payload',
        'request-3',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(userClient.enrichTasks).not.toHaveBeenCalled();
  });

  it('từ chối ID sai định dạng trước khi truy vấn chi tiết', async () => {
    const { service, tasks } = createHarness();

    await expect(
      service.findOne(
        'khong-phai-object-id',
        { _id: USER_ID, role: 'user' },
        'payload',
        'request-invalid-id',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tasks.findLeanById).not.toHaveBeenCalled();
  });

  it('trả 404 khi không còn công việc cần xem', async () => {
    const { service, tasks } = createHarness();
    tasks.findLeanById.mockResolvedValue(null);

    await expect(
      service.findOne(
        TASK_ID,
        { _id: USER_ID, role: 'user' },
        'payload',
        'request-missing',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('trả chi tiết đã enrich cho khối quản trị', async () => {
    const { service, tasks, userClient } = createHarness();
    const task = { _id: TASK_ID, assignedTo: OTHER_USER_ID };
    const enrichedTask = {
      ...task,
      assignedTo: { _id: OTHER_USER_ID, username: 'binh' },
    };
    tasks.findLeanById.mockResolvedValue(task);
    userClient.enrichTasks.mockResolvedValue([enrichedTask]);

    await expect(
      service.findOne(
        TASK_ID,
        { _id: MANAGER_ID, role: 'manager' },
        'payload',
        'request-4',
      ),
    ).resolves.toEqual({ task: enrichedTask });
  });

  describe('quá hạn và sắp đến hạn', () => {
    it('getOverdue lọc task có deadline trong quá khứ và chưa xong', async () => {
      const { service, tasks, userClient } = createHarness();
      const overdueTask = {
        _id: TASK_ID,
        deadline: new Date('2020-01-01T00:00:00.000Z'),
        status: 'in_progress',
      };
      tasks.findByDeadline.mockResolvedValue([overdueTask]);
      userClient.enrichTasks.mockResolvedValue([overdueTask]);

      const result = await service.getOverdue(
        { _id: MANAGER_ID, role: 'manager' },
        'payload',
        'req-1',
      );

      expect(tasks.findByDeadline).toHaveBeenCalledWith({
        deadline: { $lt: expect.any(Date) as Date },
        status: { $nin: ['done', 'cancelled'] },
      });
      expect(result.total).toBe(1);
      expect(result.tasks[0]).toMatchObject({ isOverdue: true });
    });

    it('người không phải quản lý chỉ thấy việc của mình', async () => {
      const { service, tasks, userClient } = createHarness();
      tasks.findByDeadline.mockResolvedValue([]);
      userClient.enrichTasks.mockResolvedValue([]);

      await service.getUpcomingDeadline(
        3,
        { _id: USER_ID, role: 'waiter' },
        'payload',
        'req-2',
      );

      expect(tasks.findByDeadline).toHaveBeenCalledWith(
        expect.objectContaining({ assignedTo: USER_ID }),
      );
    });

    it('getUpcomingDeadline lọc task có deadline trong tương lai gần', async () => {
      const { service, tasks, userClient } = createHarness();
      const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const upcomingTask = {
        _id: TASK_ID,
        deadline: futureDate,
        status: 'in_progress',
      };
      tasks.findByDeadline.mockResolvedValue([upcomingTask]);
      userClient.enrichTasks.mockResolvedValue([upcomingTask]);

      const result = await service.getUpcomingDeadline(
        3,
        { _id: USER_ID, role: 'waiter' },
        'payload',
        'req-3',
      );

      expect(result.total).toBe(1);
      expect(result.tasks[0]).toMatchObject({ isOverdue: false });
    });
  });
});
