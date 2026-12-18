import { HttpStatus } from '@nestjs/common';

import type { ErrorDefinition } from './app.exception';

/**
 * Mọi lỗi nghiệp vụ Todo trả cho client. Client rẽ nhánh theo mã; câu thông báo chỉ để hiển thị
 * và đổi được mà không ảnh hưởng client.
 */
export const ERRORS = {
  AUTH_REQUIRED: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Chưa xác thực người dùng',
  },
  AUTH_PAYLOAD_INVALID: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Thông tin người dùng không hợp lệ',
  },
  ROLE_FORBIDDEN: {
    status: HttpStatus.FORBIDDEN,
    message: 'Bạn không có quyền thực hiện thao tác này',
  },

  TASK_ID_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'ID công việc không hợp lệ',
  },
  TASK_NOT_FOUND: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy công việc',
  },
  TASK_TITLE_REQUIRED: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Tiêu đề không được để trống',
  },
  TASK_DEADLINE_INVALID: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Hạn chót không hợp lệ',
  },
  TASK_DEADLINE_NOT_FUTURE: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Hạn chót phải lớn hơn thời điểm hiện tại',
  },
  TASK_UPDATE_EMPTY: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Cần cung cấp ít nhất một trường để cập nhật',
  },
  TASK_ACCESS_DENIED: {
    status: HttpStatus.FORBIDDEN,
    message: 'Bạn không được giao công việc này',
  },
  TASK_MANAGEMENT_ONLY: {
    status: HttpStatus.FORBIDDEN,
    message:
      'Chỉ nhóm quản trị được sửa nội dung, mức độ ưu tiên hoặc hạn chót công việc',
  },
  TASK_CLOSED: {
    status: HttpStatus.CONFLICT,
    message:
      'Công việc đã hoàn thành hoặc đã huỷ; hãy mở lại công việc trước khi thay đổi',
  },
  TASK_CHANGED: {
    status: HttpStatus.CONFLICT,
    message:
      'Công việc đã thay đổi trạng thái hoặc người được giao; vui lòng tải lại',
  },
  TASK_STATUS_TRANSITION_INVALID: {
    status: HttpStatus.CONFLICT,
    message: ({ from, to }: { from: string; to: string }) =>
      `Không thể chuyển trạng thái công việc từ ${from} sang ${to}`,
  },
  TASK_PROGRESS_NOT_IN_PROGRESS: {
    status: HttpStatus.CONFLICT,
    message: 'Chỉ cập nhật được tiến độ khi công việc đang thực hiện',
  },
} satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERRORS;
