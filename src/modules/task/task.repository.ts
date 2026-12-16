import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  type Model,
  type QueryFilter,
  Types,
  type UpdateQuery,
} from 'mongoose';

import {
  PRIORITY_ORDER,
  Task,
  type TaskDocument,
  type TaskPriority,
} from '../../schemas/task.schema';

export interface NewTask {
  title: string;
  description?: string;
  priority: TaskPriority;
  priorityOrder: number;
  deadline?: string;
  assignedTo?: string;
  createdBy: string;
}

export type TaskRow = Record<string, unknown>;

export interface TaskPage {
  rows: TaskRow[];
  total: number;
}

/** Toàn bộ truy vấn collection `tasks`; service chỉ gọi hàm này, không đụng Model. */
@Injectable()
export class TaskRepository {
  constructor(
    @InjectModel(Task.name) private readonly model: Model<TaskDocument>,
  ) {}

  create(data: NewTask): Promise<TaskDocument> {
    return this.model.create(data);
  }

  findById(id: string): Promise<TaskDocument | null> {
    return this.model.findById(id);
  }

  async findLeanById(id: string): Promise<TaskRow | null> {
    return (await this.model.findById(id).lean()) as unknown as TaskRow | null;
  }

  /** Trả task sau khi cập nhật, hoặc null nếu task không còn. */
  updateById(
    id: string,
    update: UpdateQuery<TaskDocument>,
  ): Promise<TaskDocument | null> {
    return this.model
      .findByIdAndUpdate(id, update, { new: true, runValidators: true })
      .exec();
  }

  /** Cập nhật có điều kiện; null nghĩa là task đã đổi so với lúc đọc. */
  updateWhere(
    filter: QueryFilter<TaskDocument>,
    update: UpdateQuery<TaskDocument>,
  ): Promise<TaskDocument | null> {
    return this.model
      .findOneAndUpdate(filter, update, { new: true, runValidators: true })
      .exec();
  }

  deleteById(id: string): Promise<TaskDocument | null> {
    return this.model.findByIdAndDelete(id);
  }

  /** Việc chưa xong theo bộ lọc hạn chót, gần hạn nhất trước. */
  async findByDeadline(filter: QueryFilter<TaskDocument>): Promise<TaskRow[]> {
    return (await this.model
      .find(filter)
      .sort({ deadline: 1, _id: -1 })
      .lean()) as unknown as TaskRow[];
  }

  async findPage(
    filter: QueryFilter<TaskDocument>,
    sort: Record<string, 1 | -1>,
    page: number,
    limit: number,
  ): Promise<TaskPage> {
    const rows =
      'priorityOrder' in sort
        ? await this.aggregateByPriority(filter, sort, page, limit)
        : ((await this.model
            .find(filter)
            .sort(sort)
            .skip((page - 1) * limit)
            .limit(limit)
            .lean()) as unknown as TaskRow[]);
    // Ở trang đầu, số dòng ít hơn giới hạn trang chứng tỏ không còn kết quả phía
    // sau, nên bỏ được một lượt đếm trên Atlas cho trường hợp phổ biến này.
    const total =
      page === 1 && rows.length < limit
        ? rows.length
        : await this.model.countDocuments(filter);
    return { rows, total };
  }

  private aggregateByPriority(
    filter: QueryFilter<TaskDocument>,
    sort: Record<string, 1 | -1>,
    page: number,
    limit: number,
  ): Promise<TaskRow[]> {
    // Task trên production tạo trước bản này chưa có priorityOrder. Suy ra thứ
    // hạng từ priority để task cũ và task mới sắp xếp chung được.
    const match = { ...filter };
    for (const key of ['assignedTo', 'createdBy'] as const) {
      if (typeof match[key] === 'string') {
        match[key] = new Types.ObjectId(match[key]);
      }
    }
    return this.model.aggregate<TaskRow>([
      { $match: match },
      {
        $addFields: {
          priorityOrder: {
            $switch: {
              branches: Object.entries(PRIORITY_ORDER).map(
                ([priority, rank]) => ({
                  case: { $eq: ['$priority', priority] },
                  then: rank,
                }),
              ),
              default: PRIORITY_ORDER.medium,
            },
          },
        },
      },
      { $sort: sort },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ]);
  }
}
