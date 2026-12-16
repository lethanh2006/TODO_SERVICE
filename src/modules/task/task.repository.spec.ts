import { type Model, Types } from 'mongoose';

import type { TaskDocument } from '../../schemas/task.schema';
import { TaskRepository } from './task.repository';

type Stage = Record<string, unknown>;

function createRepository() {
  const lean = jest.fn();
  const limit = jest.fn().mockReturnValue({ lean });
  const skip = jest.fn().mockReturnValue({ limit });
  const sort = jest.fn().mockReturnValue({ skip, lean });
  const model = {
    find: jest.fn().mockReturnValue({ sort }),
    aggregate: jest.fn(),
    countDocuments: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  return {
    repository: new TaskRepository(model as unknown as Model<TaskDocument>),
    model,
    chain: { sort, skip, limit, lean },
  };
}

describe('TaskRepository', () => {
  describe('findPage', () => {
    it('sắp xếp, bỏ qua và giới hạn theo trang', async () => {
      const { repository, model, chain } = createRepository();
      chain.lean.mockResolvedValue(new Array(10).fill({ _id: 'x' }));
      model.countDocuments.mockResolvedValue(35);
      const filter = { status: 'todo' as const };

      const page = await repository.findPage(
        filter,
        { createdAt: -1, _id: -1 },
        3,
        10,
      );

      expect(model.find).toHaveBeenCalledWith(filter);
      expect(chain.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
      expect(chain.skip).toHaveBeenCalledWith(20);
      expect(chain.limit).toHaveBeenCalledWith(10);
      expect(model.countDocuments).toHaveBeenCalledWith(filter);
      expect(page.total).toBe(35);
    });

    it('bỏ lượt đếm khi trang đầu trả ít hơn giới hạn', async () => {
      const { repository, model, chain } = createRepository();
      chain.lean.mockResolvedValue([{ _id: 'a' }, { _id: 'b' }]);

      const page = await repository.findPage({}, { _id: -1 }, 1, 20);

      expect(model.countDocuments).not.toHaveBeenCalled();
      expect(page.total).toBe(2);
    });

    it('vẫn đếm khi trang đầu đầy', async () => {
      const { repository, model, chain } = createRepository();
      chain.lean.mockResolvedValue([{ _id: 'a' }, { _id: 'b' }]);
      model.countDocuments.mockResolvedValue(7);

      const page = await repository.findPage({}, { _id: -1 }, 1, 2);

      expect(model.countDocuments).toHaveBeenCalledTimes(1);
      expect(page.total).toBe(7);
    });

    it('sắp theo priorityOrder bằng aggregate, suy hạng từ priority cho task cũ', async () => {
      const { repository, model } = createRepository();
      const assignedTo = new Types.ObjectId().toHexString();
      model.aggregate.mockResolvedValue([{ _id: 'a' }]);

      await repository.findPage(
        { assignedTo, status: 'todo' },
        { priorityOrder: -1, _id: -1 },
        2,
        5,
      );

      const [pipeline] = model.aggregate.mock.calls[0] as [Stage[]];
      const [match, addFields, ...tail] = pipeline;
      const rank = (
        addFields.$addFields as {
          priorityOrder: {
            $switch: { default: number; branches: Array<{ then: number }> };
          };
        }
      ).priorityOrder.$switch;
      expect(model.find).not.toHaveBeenCalled();
      expect(
        (match.$match as Record<string, unknown>).assignedTo,
      ).toBeInstanceOf(Types.ObjectId);
      expect((match.$match as Record<string, unknown>).status).toBe('todo');
      expect(rank.default).toBe(2);
      expect(rank.branches.map((branch) => branch.then)).toEqual([1, 2, 3, 4]);
      expect(tail).toEqual([
        { $sort: { priorityOrder: -1, _id: -1 } },
        { $skip: 5 },
        { $limit: 5 },
      ]);
    });

    it('đếm theo bộ lọc gốc (chuỗi id) khi sắp theo priority', async () => {
      const { repository, model } = createRepository();
      const assignedTo = new Types.ObjectId().toHexString();
      model.aggregate.mockResolvedValue([{ _id: 'a' }, { _id: 'b' }]);
      model.countDocuments.mockResolvedValue(9);
      const filter = { assignedTo };

      await repository.findPage(filter, { priorityOrder: 1, _id: -1 }, 1, 2);

      expect(model.countDocuments).toHaveBeenCalledWith(filter);
    });
  });

  describe('cập nhật', () => {
    it('updateById trả bản mới và chạy validator', async () => {
      const { repository, model } = createRepository();
      model.findByIdAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue({ _id: 'x' }),
      });

      await repository.updateById('x', { $set: { progress: 5 } });

      expect(model.findByIdAndUpdate).toHaveBeenCalledWith(
        'x',
        { $set: { progress: 5 } },
        { new: true, runValidators: true },
      );
    });

    it('updateWhere chỉ ghi khi điều kiện còn đúng', async () => {
      const { repository, model } = createRepository();
      model.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      });

      await expect(
        repository.updateWhere(
          { _id: 'x', status: 'todo' },
          { $set: { status: 'done' } },
        ),
      ).resolves.toBeNull();
      expect(model.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'x', status: 'todo' },
        { $set: { status: 'done' } },
        { new: true, runValidators: true },
      );
    });
  });

  it('findByDeadline sắp theo hạn chót rồi _id giảm dần', async () => {
    const { repository, chain } = createRepository();
    chain.lean.mockResolvedValue([]);

    await repository.findByDeadline({ status: 'todo' as const });

    expect(chain.sort).toHaveBeenCalledWith({ deadline: 1, _id: -1 });
  });
});
