# Luồng dùng chung của Todo

Đọc theo thứ tự: `src/main.ts` → `src/core/core.module.ts` → `src/modules/task/task.controller.ts` → `task.service.ts` (ghi) và `task-read.service.ts` (đọc).

1. `main.ts` khởi tạo Nest, logger và `ValidationPipe`. `CoreModule` đăng ký middleware, filter, logger và dịch vụ kiểm tra chữ ký Gateway.
2. `common/middleware/request-id.middleware.ts` giữ hoặc tạo request ID, đưa vào request/response và ngữ cảnh log.
3. `common/guards/roles.guard.ts` đọc `@Authenticated()` / `@Roles()` từ `common/decorators`. Với endpoint cần xác thực, guard gọi `common/security/gateway-signature.service.ts`, kiểm tra chữ ký và chống phát lại, rồi đọc user bằng `common/utils/authenticated-user.util.ts`.
4. `TaskController` nhận request đã xác thực rồi gọi `TaskService` (tạo, giao, cập nhật, đổi trạng thái, xóa) hoặc `TaskReadService` (danh sách, chi tiết, quá hạn/sắp đến hạn). Mọi thao tác ghi gọi `TaskReadService.invalidateMine()` để bỏ bộ nhớ đệm 5 giây của `GET /my-tasks`; quy tắc quyền và trạng thái nằm ở `task-access.ts`, `task-transitions.ts`, dựng truy vấn ở `task-query.ts`. Mọi truy vấn MongoDB nằm trong `task.repository.ts`; bộ nhớ đệm dùng `ReadCache` ở `common/utils/read-cache.ts`. `common/enums/role.enum.ts` định nghĩa role; `common/utils/role.util.ts` kiểm tra nhóm quản lý. Kiểu user và request nằm trong `common/interfaces`.
5. Lỗi nghiệp vụ được ném bằng `new AppException('MÃ')` (`common/errors/app.exception.ts`); mã, HTTP status và câu thông báo khai báo một chỗ trong `common/errors/error-codes.ts`, câu nào cần dữ liệu thì là hàm nhận tham số (`new AppException('TASK_STATUS_TRANSITION_INVALID', { from, to })`). `common/filters/global-exception.filter.ts` gọi `handleOriginHttpException` của `@nrapp/observability`, trả `{ statusCode, code, message, requestId }`. Lỗi không lường trước (lỗi MongoDB, bug) không bọc lại trong service mà để filter ghi log kèm `errorId` và trả `INTERNAL_ERROR`. `common/logging/logger.ts` tập trung logger, adapter Nest và `LoggerLifecycleService` để flush log khi dừng ứng dụng.

`common` chỉ chứa thành phần dùng xuyên module. Nghiệp vụ công việc, DTO và schema nằm tại module/schema tương ứng. Todo không gọi service nào khác: người được giao đã được Gateway kiểm tra tồn tại bên User trước khi tạo hoặc giao việc, và Gateway giữ id `createdBy`/`assignedTo`, thêm `creator`/`assignee` (tên; thêm email, vai trò khi người xem là admin; `null` khi chưa có hồ sơ) ở danh sách quản lý, chi tiết, quá hạn và sắp đến hạn. Chữ ký Gateway, cửa sổ chống phát lại và việc flush log đều được dùng khi chạy production.

Chạy kiểm tra: `npm run format:check`, `npm run lint`, `npm run build`, `npm test -- --runInBand`.

Todo hỗ trợ mức ưu tiên `urgent`, tiến độ `0–100`, bộ lọc khoảng hạn chót và
sắp xếp theo ưu tiên/hạn chót/ngày tạo/ngày sửa/tiêu đề. Nhóm quản lý cập nhật
ưu tiên qua `PATCH /api/todo/:id/priority` và hạn chót qua
`PATCH /api/todo/:id/deadline`. Người được giao hoặc nhóm quản lý cập nhật tiến
độ qua `PATCH /api/todo/:id/progress` khi task đang `in_progress`.
`GET /api/todo/overdue` và `GET /api/todo/upcoming-deadline?days=3` giới hạn dữ
liệu theo người đăng nhập; nhóm quản lý xem được toàn bộ.

Sắp xếp ưu tiên tính thứ hạng từ trường `priority`, nên task cũ chưa có
`priorityOrder` vẫn được sắp xếp đúng mà không cần backfill database production.
Để kiểm tra dữ liệu cũ và phân trang bằng MongoDB thật, đặt
`TODO_TEST_MONGO_URL` tới MongoDB dành riêng cho test rồi chạy
`npm test -- --runInBand`. Bài integration tạo và xóa database tạm với tên
ngẫu nhiên; không đặt biến này thì chỉ chạy các bài unit test.

## Kho dữ liệu

MongoDB, một collection `tasks`. Người tạo và người được giao chỉ là id, thông tin người
dùng do Gateway ghép từ User và Auth nên không có join trong DB. Dữ liệu là CRUD thuần với lọc, sắp
xếp và phân trang (`limit` tối đa 100), không cần giao dịch; kho nào cũng được, giữ
MongoDB vì đã có sẵn và không đáng thêm một engine. `GET /my-tasks` chạm Mongo một lần
(`find` và `count` song song) và có cache 5 giây.
