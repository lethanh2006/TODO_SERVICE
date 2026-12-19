# Todo: giải thích từng file

Tài liệu này đi qua từng file trong repo `todo`: file đó làm gì, ai gọi nó và vì sao nó có mặt. `COMMON.md` tóm tắt luồng request trong một trang; đây là bản chi tiết.

Todo là service mẫu của dự án. Các service Nest khác (auth, user, chat, workschedule, canteen, payment) giữ bản sao gần như y hệt của `main.ts`, `core/`, `common/` và `modules/health/`, nên phần giải thích những file đó ở đây là bản đầy đủ. `FILES.md` của service khác chỉ ghi điểm khác rồi trỏ về đây.

## 1. Service này làm gì

- Quản lý công việc (task). Nhóm quản lý (`admin`, `manager`, `chef`) tạo việc, giao việc, sửa nội dung, mức ưu tiên, hạn chót và xoá việc. Người được giao xem việc của mình, chuyển trạng thái và cập nhật tiến độ.
- Chạy ở cổng 5003. Dữ liệu nằm trong MongoDB, database `nrapp`, collection `tasks`.
- Chỉ Gateway gọi vào todo. Gateway kiểm tra JWT và vai trò, rồi gọi đúng đường dẫn `/api/todo/...` của todo kèm ba header ký HMAC (`x-user-payload`, `x-user-timestamp`, `x-user-signature`). Todo kiểm tra lại chữ ký và vai trò, nên ai gọi thẳng cổng 5003 mà không có chữ ký đúng sẽ bị từ chối.
- Todo không gọi service nào khác. Việc chỉ lưu id người tạo (`createdBy`) và id người được giao (`assignedTo`). Gateway kiểm tra người được giao có hồ sơ bên User trước khi tạo hoặc giao việc, và ghép thêm `creator`/`assignee` (tên; thêm email và vai trò khi người xem là admin; `null` khi chưa có hồ sơ) vào danh sách quản lý, chi tiết, quá hạn và sắp đến hạn.
- Auth hiện chỉ cho hai vai trò `admin` và `user`, nên trên thực tế "nhóm quản lý" chính là `admin`.

## 2. Một request đi qua những file nào

Ví dụ: nhân viên bấm "Bắt đầu làm", client gửi `PATCH /api/todo/<id>/status` với body `{ "status": "in_progress" }`.

1. Gateway kiểm tra token, ký danh tính người dùng rồi gọi `PATCH http://todo:5003/api/todo/<id>/status`.
2. `src/common/middleware/request-id.middleware.ts` giữ `x-request-id` do Gateway gửi (hoặc tạo mới), gắn vào request, response và ngữ cảnh log.
3. `src/common/guards/roles.guard.ts` (gắn cho cả `TaskController` bằng `@UseGuards`) thấy route có `@Authenticated()`, gọi `src/common/security/gateway-signature.service.ts` để kiểm tra chữ ký, giải mã người dùng bằng `src/common/utils/authenticated-user.util.ts` rồi đặt vào `request.user`.
4. `ValidationPipe` (bật trong `src/main.ts`) kiểm tra body theo `UpdateTaskStatusDto`.
5. `TaskController.updateStatus` gọi `TaskService.updateStatus`.
6. `TaskService` đọc việc qua `TaskRepository`, kiểm tra quyền bằng `task-access.ts`, kiểm tra bước chuyển bằng `task-transitions.ts`, ghi có điều kiện qua `TaskRepository.updateWhere`, xoá cache "việc của tôi" bằng `TaskReadService.invalidateMine()`, rồi định dạng kết quả bằng `task-presenter.ts`.
7. Bước nào ném lỗi (`AppException('TASK_NOT_FOUND')`, lỗi chữ ký, lỗi DTO, lỗi MongoDB) thì `src/common/filters/global-exception.filter.ts` bắt lại và trả `{ statusCode, code, message, requestId }`.

## 3. Thuật ngữ

| Từ | Nghĩa trong dự án này |
| --- | --- |
| Module (`@Module`) | Nhóm controller và provider của một mảng chức năng. `imports` lấy các provider mà module khác export. |
| Provider, `@Injectable()` | Class do Nest tự tạo một lần rồi truyền vào constructor của class cần nó (dependency injection). Service, repository, guard đều là provider. |
| Controller | Class nhận HTTP request. Mỗi method gắn một route bằng `@Get`, `@Post`, `@Patch`, `@Delete`. |
| DTO | Class mô tả body hoặc query hợp lệ. Decorator của `class-validator` (`@IsIn`, `@MaxLength`…) là luật kiểm tra. |
| Pipe | Chạy ngay trước handler để kiểm tra và chuyển kiểu tham số. `ValidationPipe` dùng DTO. |
| Guard | Quyết định request có được vào handler không: `canActivate` trả `true` hoặc ném lỗi. |
| Middleware | Hàm kiểu Express `(req, res, next)`, chạy trước guard. |
| Exception filter | Bắt lỗi ném ra từ mọi tầng và viết response lỗi. |
| Metadata của decorator | `@Roles('admin')` chỉ gắn dữ liệu lên method; guard đọc lại bằng `Reflector`. |
| Repository | Class duy nhất được đụng vào database. Service gọi các hàm có tên theo ý nghĩa (`updateWhere`, `findPage`). |
| MongoDB, collection, document | CSDL lưu dạng JSON. Collection giống một bảng, document giống một dòng. |
| Mongoose: schema, model | Schema mô tả document (trường, kiểu, giá trị mặc định, index); model là đối tượng dùng để truy vấn collection. |
| ObjectId | Kiểu id của MongoDB, là chuỗi 24 ký tự hex khi đi qua JSON (`_id`). |
| Index | Cấu trúc phụ giúp Mongo tìm và sắp xếp nhanh mà không phải đọc cả collection. |
| `lean()` | Trả object JavaScript thường thay vì document Mongoose: nhẹ hơn, không có `save()`, không tự điền giá trị mặc định của schema. |
| Aggregate pipeline | Chuỗi bước xử lý chạy ngay trong Mongo: `$match` lọc, `$addFields` thêm trường, `$sort`, `$skip`, `$limit`. |
| HMAC, chữ ký | Mã băm tạo bằng khoá bí mật. Không có khoá thì không tạo được chữ ký đúng, nên service tin danh tính mà Gateway đã ký. |
| Phát lại (replay) | Gửi lại y nguyên một request đã ký trước đó. Todo chặn bằng cách nhớ các chữ ký đã dùng. |
| Request ID | Mã duy nhất của một request, đi qua Gateway, service và mọi dòng log để lần theo được. |
| Cập nhật có điều kiện | Ghi kèm điều kiện "dữ liệu vẫn như lúc đọc". Nếu có người sửa trước thì không ghi và trả 409. |
| Liveness, readiness | "Process còn chạy" và "đã sẵn sàng phục vụ (đã kết nối DB)". Docker dùng để kiểm tra container. |

## 4. Cây thư mục

```text
todo/
├── .github/CI.md, .github/workflows/ci.yml   CI trên GitHub
├── .env.example                              mẫu biến môi trường
├── COMMON.md                                 luồng request tóm tắt
├── FILES.md                                  tài liệu này
├── eslint.config.mjs, .prettierrc            luật lint và format
├── nest-cli.json, tsconfig*.json             cấu hình build
├── package.json, package-lock.json           dependency và script
└── src/
    ├── main.ts                               khởi động ứng dụng
    ├── app.module.ts                         module gốc
    ├── core/core.module.ts                   middleware, filter, logger, chữ ký
    ├── database/database.module.ts           kết nối MongoDB
    ├── schemas/task.schema.ts                cấu trúc document task
    ├── common/                               dùng chung cho nhiều module
    │   ├── decorators/  enums/  errors/  filters/  guards/
    │   └── interfaces/  logging/  middleware/  security/  utils/
    └── modules/
        ├── health/                           /health, /health/live, /health/ready
        └── task/                             nghiệp vụ công việc
```

## 5. File ở gốc repo

### `package.json`

- `engines.node >= 20.19`: phiên bản Node tối thiểu.
- Script:

| Script | Làm gì |
| --- | --- |
| `build` | `nest build`: biên dịch `src/` ra `dist/` (xoá `dist` cũ trước, theo `nest-cli.json`). |
| `start`, `dev`, `start:dev`, `start:debug` | Chạy bằng Nest CLI. `--watch` tự build lại khi sửa file, `--debug` mở cổng debug của Node. |
| `start:prod` | `node dist/main`: chạy bản đã build. |
| `lint`, `lint:fix` | ESLint cho `src/**/*.ts`; `lint:fix` sửa được gì thì sửa. |
| `format`, `format:check` | Prettier ghi lại file hoặc chỉ kiểm tra. |
| `test`, `test:watch`, `test:cov` | Jest; `test:cov` ghi báo cáo độ phủ vào `coverage/`. |

- Dependency và lý do:

| Gói | Vì sao cần |
| --- | --- |
| `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` | Framework NestJS chạy trên Express. |
| `@nestjs/config` | Đọc `.env` vào `ConfigService`. |
| `@nestjs/mongoose`, `mongoose` | Kết nối và truy vấn MongoDB. |
| `@nrapp/observability` | Thư viện nội bộ ở `../logger/packages/observability`: logger Pino, request ID, xử lý lỗi HTTP. Khai báo `file:` nên phải `npm ci` thư mục đó trước. |
| `class-validator`, `class-transformer` | Luật kiểm tra và chuyển kiểu cho DTO, `ValidationPipe` dùng. |
| `reflect-metadata` | Cho decorator lưu metadata; Nest cần nó để biết constructor cần provider nào. |
| `rxjs` | Nest yêu cầu (peer dependency). |

- `devDependencies`: `@nestjs/cli` (lệnh `nest`), `@nestjs/schematics` (bộ sinh code của CLI), `typescript`, `jest` + `ts-jest` + `@types/jest` (chạy test viết bằng TypeScript), `eslint` + `@eslint/js` + `typescript-eslint` + `globals` (lint), `prettier` + `eslint-config-prettier` + `eslint-plugin-prettier` (format; sai format bị báo như lỗi lint), `@types/express`, `@types/node`.
- Khối `jest`: test nằm trong `src`, tên `*.spec.ts`, biên dịch bằng `ts-jest`, chạy trong môi trường Node.

### `package-lock.json`

Khoá chính xác phiên bản mọi gói. `npm ci` (CI dùng lệnh này) cài đúng theo file này. Không sửa tay; muốn đổi thì chạy `npm install <gói>`.

### `tsconfig.json`

- `experimentalDecorators`, `emitDecoratorMetadata`: bắt buộc cho Nest. TypeScript ghi lại kiểu tham số constructor để Nest tiêm đúng provider.
- `module`/`moduleResolution: nodenext`, `target: ES2023`, `outDir: ./dist`, `rootDir: ./src`.
- `sourceMap: true`: stack trace trong log trỏ về dòng `.ts`.
- `strictNullChecks: true` nhưng `noImplicitAny: false`: kiểm tra `null`/`undefined` chặt, chưa bắt khai kiểu ở mọi chỗ.
- `incremental` với `tsBuildInfoFile` đặt trong `dist`: khi `nest build` xoá `dist` thì thông tin build cũ mất theo. Nếu để ngoài, TypeScript tưởng không có gì đổi và không xuất file nào vào `dist` mới.
- `types: ["node", "jest"]`: biến toàn cục của Node và Jest có kiểu.

### `tsconfig.build.json`

Dùng khi `nest build`: kế thừa `tsconfig.json` và bỏ `*spec.ts`, `test`, `dist`, `node_modules`, để file test không vào bản build.

### `nest-cli.json`

`sourceRoot: src`; `deleteOutDir: true` xoá `dist` trước mỗi lần build, nên file `.js` của file `.ts` đã xoá không còn sót lại.

### `eslint.config.mjs`

- Cấu hình dạng flat của ESLint 9. Bỏ qua `dist/`, `coverage/` và chính file này.
- `recommendedTypeChecked`: các luật cần thông tin kiểu, ví dụ cấm dùng giá trị `any` một cách không an toàn.
- `eslint-plugin-prettier/recommended`: sai format là lỗi lint.
- Luật thêm: cho phép viết `any` tường minh; `no-floating-promises` (quên `await` một Promise là lỗi); `no-unsafe-argument` (cấm truyền giá trị `any` vào tham số có kiểu); `endOfLine: auto` để không báo lỗi khác nhau giữa CRLF và LF.
- Giống hệt ở mọi service Nest; Gateway có bản riêng lỏng hơn.

### `.prettierrc`

Dấu nháy đơn, dấu phẩy cuối ở mọi chỗ được phép. Giống hệt ở mọi service.

### `.env.example`

Mẫu để chép thành `.env` (file `.env` thật không commit).

| Biến | Ý nghĩa |
| --- | --- |
| `PORT` | Cổng HTTP, mặc định 5003. |
| `MONGO_URL` | Chuỗi kết nối MongoDB. Bắt buộc: thiếu thì service dừng ngay khi khởi động. |
| `TODO_INTERNAL_SECRET` | Khoá HMAC dùng chung với Gateway, tối thiểu 32 byte, phải giống hệt `TODO_INTERNAL_SECRET` trong `gateway/.env`. |
| `TODO_SIGNATURE_MAX_AGE_MS` | Chữ ký Gateway cũ hơn mức này thì bị từ chối; mặc định 300000 ms (5 phút). |
| `LOG_LEVEL` | Mức log thấp nhất được ghi (`debug`, `info`…). |
| `LOG_FORMAT` | `pretty` (một dòng dễ đọc khi dev) hoặc `json` (cho máy đọc). |
| `DEPLOYMENT_ENVIRONMENT` | Ghi vào mỗi dòng log để biết log của môi trường nào. |

Ngoài ra `MONGO_DB_NAME` (không có trong file mẫu) đổi tên database, mặc định `nrapp`. Nest đọc `../.env` (tức `backend/.env`) trước rồi tới `.env` của todo: biến có ở file đầu thì giữ giá trị đó, và biến môi trường thật thắng cả hai file.

`LOG_LEVEL`, `LOG_FORMAT`, `DEPLOYMENT_ENVIRONMENT` (và `NODE_ENV`, mà logger dùng khi thiếu hai biến sau) chỉ có tác dụng khi là biến môi trường thật; ghi trong `.env` không đổi gì.

- Lý do: `appLogger` được tạo lúc import `core.module.ts`, trước khi `ConfigModule` đọc file `.env`. Mọi service Nest khác cũng vậy, trừ Gateway: dòng đầu `main.ts` của Gateway gọi `dotenv.config()` trước mọi import khác.
- `npm run dev` đặt sẵn `LOG_FORMAT=pretty` và `DEPLOYMENT_ENVIRONMENT=development`; Compose đặt `LOG_FORMAT=json` và `DEPLOYMENT_ENVIRONMENT=production`.
- Muốn xem log `debug` khi dev: chạy `LOG_LEVEL=debug npm run dev` ở `backend/`.

### `.gitignore`

Bỏ qua `node_modules`, `dist`, `coverage`, `.env*` (trừ `.env.example`), `*.tsbuildinfo`. File chép từ mẫu Next.js nên còn vài dòng không dùng tới (`.next`, `.vercel`).

### `.github/workflows/ci.yml` và `.github/CI.md`

- Chạy khi push, mở Pull Request hoặc bấm chạy tay. Workflow chỉ có quyền đọc repo. `concurrency` huỷ lượt chạy cũ của cùng nhánh khi có lượt mới.
- Không tự viết các bước mà gọi workflow dùng chung `reusable-node-ci.yml` trong repo Logger, ghim bằng SHA commit (cả `uses:` lẫn `platform-ref`), để một thay đổi ở Logger không âm thầm ảnh hưởng repo này. Các bước: `npm ci`, `npm audit` (chặn lỗ hổng mức critical của dependency production), lint, kiểm tra format, test, build.
- `CI.md` giải thích những điều trên, cách chạy y hệt ở máy và cách nâng SHA (thử trên một service trước, CI xanh rồi mới cập nhật các service còn lại).

### `COMMON.md`

Luồng request rút gọn, các route ưu tiên, hạn chót, tiến độ và ghi chú về dữ liệu (một collection, `limit` tối đa 100, cache 5 giây cho `my-tasks`).

## 6. Khởi động và hạ tầng

### `src/main.ts`

- `dns.setServers(['8.8.8.8', '8.8.4.4'])`: chỉ có ở các service dùng Mongo. Driver MongoDB tra bản ghi SRV khi `MONGO_URL` có dạng `mongodb+srv://` (Atlas), và DNS mặc định của một số máy hoặc nhà mạng trả lỗi cho kiểu tra cứu này. Lệnh chỉ đổi DNS của các hàm `dns.resolve*`; kết nối tới `localhost` hay hostname thường đi qua `dns.lookup` của hệ điều hành nên không bị ảnh hưởng.
- `NestFactory.create(AppModule, { logger: nestLogger })`: tạo ứng dụng; log nội bộ của Nest đi qua Pino thay vì `console`.
- `enableCors()`: chỉ Gateway gọi todo nên CORS không có tác dụng thực tế. Dòng này có từ trước và chỉ được giữ ở những service vốn đã bật.
- `enableShutdownHooks()`: khi nhận tín hiệu dừng (Docker gửi SIGTERM, hoặc Ctrl+C), Nest gọi `onApplicationShutdown` của các provider, nhờ vậy `LoggerLifecycleService` đẩy hết log còn trong bộ đệm.
- `useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))`: mọi `@Body()`, `@Query()` có kiểu DTO đều được kiểm tra.
  - `whitelist` bỏ trường không khai báo trong DTO, nên client không nhét được `createdBy` hay `status` vào body tạo việc.
  - `transform` biến object thô thành instance của DTO, áp `@Type`, `@Transform` và giá trị mặc định (`page = 1`).
- Cổng lấy từ `PORT`, mặc định 5003; khởi động xong ghi log `service.started`.
- `bootstrap().catch(...)`: lỗi khi khởi động (thiếu `MONGO_URL`, secret quá ngắn, không kết nối được Mongo) được ghi log mức `fatal` với mã `BOOTSTRAP_FAILED`, đẩy log ra hết rồi đặt `process.exitCode = 1` để process thoát với mã lỗi.

### `src/app.module.ts`

- Module gốc. Thứ tự import theo quy ước chung của mọi service: `ConfigModule`, `CoreModule`, `DatabaseModule`, `HealthModule`, rồi module nghiệp vụ `TaskModule`.
- `ConfigModule.forRoot({ isGlobal: true, envFilePath: ['../.env', '.env'] })`: `ConfigService` dùng được ở mọi module mà không phải import lại.

### `src/core/core.module.ts`

- `@Global()`: provider được export (`StructuredLoggerService`, `GatewaySignatureService`) tiêm được ở mọi module mà không cần import `CoreModule`. `RolesGuard` trong `TaskModule` cần `GatewaySignatureService` và dựa vào điều này.
- `{ provide: APP_FILTER, useClass: GlobalExceptionFilter }`: đăng ký filter toàn cục qua DI, nhờ vậy filter được tiêm `HttpAdapterHost`.
- `LoggerLifecycleService`: đẩy log ra hết khi ứng dụng tắt.
- `configure()`: gắn `RequestIdMiddleware` cho mọi route (`'*'`).
- `StructuredLoggerService` được đăng ký và export nhưng hiện chưa file nào trong todo dùng.

### `src/database/database.module.ts`

- `MongooseModule.forRootAsync`: đợi `ConfigService` sẵn sàng rồi mới kết nối.
- `uri` đọc `MONGO_URL` bằng `getOrThrow`, thiếu thì lỗi ngay khi khởi động. `dbName` đọc `MONGO_DB_NAME`, mặc định `nrapp`; giá trị này ghi đè tên database trong chuỗi kết nối, nên mọi service Mongo cùng dùng database `nrapp`.
- `HealthService` đọc trạng thái kết nối này (`@InjectConnection()`), và `TaskModule` đăng ký model trên nó.

## 7. `src/common/`: dùng chung

### `decorators/access.decorator.ts`

- `@Authenticated()` gắn metadata `authenticated = true`: route cần người dùng đã đăng nhập, vai trò nào cũng được.
- `@Roles(...roles)` gắn metadata `roles = [...]`: route chỉ cho các vai trò này; so sánh không phân biệt hoa thường.
- Hai decorator này không tự chặn gì; `RolesGuard` đọc metadata rồi mới chặn. Khoá `authenticated` và `roles` giống ở mọi service Nest (Gateway dùng khoá `role`).

### `enums/role.enum.ts`

- Bảy vai trò viết thường như Auth lưu: `admin`, `manager`, `chef`, `cashier`, `waiter`, `user`, `vip`. Gateway có enum tương ứng viết hoa (`ADMIN`).
- `MANAGEMENT_ROLES = [admin, manager, chef]`: nhóm được tạo, giao, sửa, xoá việc và xem mọi việc.

### `errors/error-codes.ts`

- Danh mục mọi lỗi nghiệp vụ todo trả cho client: mã `CHU_HOA_GACH_DUOI` → `{ status, message }`. Client rẽ nhánh theo mã; câu thông báo chỉ để hiển thị, đổi được mà không ảnh hưởng client.
- `satisfies Record<string, ErrorDefinition>` kiểm tra từng mục đúng dạng mà vẫn giữ kiểu chính xác của mỗi mục, nhờ vậy `AppException` biết mã nào cần tham số.
- `ErrorCode` là tập mọi mã; gõ sai mã là lỗi biên dịch.
- Lỗi 5xx (lỗi DB, bug) không nằm trong danh mục: filter tự xử lý, xem phần filter bên dưới.

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | Route cần đăng nhập mà request không có `x-user-payload`. |
| `AUTH_PAYLOAD_INVALID` | 401 | Chữ ký đúng nhưng payload không đọc được hoặc thiếu `_id`. |
| `ROLE_FORBIDDEN` | 403 | Vai trò không nằm trong `@Roles(...)`. |
| `TASK_ID_INVALID` | 400 | `:id` không phải ObjectId. |
| `TASK_NOT_FOUND` | 404 | Không có việc với id đó (hoặc vừa bị xoá). |
| `TASK_TITLE_REQUIRED` | 400 | Tiêu đề chỉ có khoảng trắng. |
| `TASK_DEADLINE_INVALID` | 400 | Hạn chót không đọc được thành ngày. |
| `TASK_DEADLINE_NOT_FUTURE` | 400 | `PATCH /:id/deadline` với thời điểm đã qua. |
| `TASK_UPDATE_EMPTY` | 400 | `PATCH /:id` không có trường nào để sửa. |
| `TASK_ACCESS_DENIED` | 403 | Không phải người được giao và không thuộc nhóm quản lý. |
| `TASK_MANAGEMENT_ONLY` | 403 | Người ngoài nhóm quản lý sửa nội dung, ưu tiên hoặc hạn chót. |
| `TASK_CLOSED` | 409 | Việc đã `done` hoặc `cancelled` mà vẫn đổi ưu tiên, hạn chót hoặc giao lại. |
| `TASK_CHANGED` | 409 | Việc bị đổi trạng thái hoặc người được giao giữa lúc đọc và lúc ghi. |
| `TASK_STATUS_TRANSITION_INVALID` | 409 | Bước chuyển trạng thái không có trong `task-transitions.ts`; câu thông báo nhận `{ from, to }`. |
| `TASK_PROGRESS_NOT_IN_PROGRESS` | 409 | Cập nhật tiến độ khi việc không ở `in_progress`. |

### `errors/app.exception.ts`

- `ErrorDefinition`: dạng của một mục trong danh mục; `message` là chuỗi, hoặc hàm nhận tham số khi câu cần dữ liệu.
- `MessageParams<C>`: kiểu tính từ danh mục. Mã có message là hàm thì `new AppException(code, params)` bắt buộc truyền đúng tham số; mã có message là chuỗi thì không được truyền.
- `AppException` kế thừa `HttpException` của Nest với body `{ code, message }` và status lấy từ danh mục, nên một mã luôn ra cùng một status.
- File này (và `app.exception.spec.ts`) giống từng byte ở mọi service trừ mail; chỉ `error-codes.ts` khác nhau.

### `filters/global-exception.filter.ts`

- `@Catch()` không tham số: bắt mọi lỗi, không chỉ `HttpException`.
- Gọi `handleOriginHttpException` của `@nrapp/observability`, truyền request ID, method và route mẫu (`/api/todo/:id/status`, không chứa id thật), rồi trả response qua `HttpAdapterHost`.
- Kết quả theo loại lỗi:
  - Lỗi 4xx: body `{ statusCode, code, message, requestId }`, không ghi log (request bị từ chối đúng luật không phải sự cố). `code` lấy từ `AppException`; lỗi Nest thường (ví dụ `UnauthorizedException` của bộ kiểm tra chữ ký) nhận mã mặc định theo status như `UNAUTHORIZED`, `NOT_FOUND`.
  - Lỗi của `ValidationPipe`: đọc được tên trường từ câu lỗi thì trả `code: "VALIDATION_ERROR"`, `message: "Dữ liệu không hợp lệ"`, `details.fields: [...]` (xem lưu ý ở phần DTO).
  - Lỗi 5xx hoặc lỗi không phải HTTP (lỗi MongoDB, bug): ghi log mức `error` kèm `errorId`, stack và route; client chỉ nhận `{ statusCode, code: "INTERNAL_ERROR", message: "Internal server error", requestId, errorId }`, không lộ chi tiết nội bộ. Dev dùng `errorId` để tìm đúng dòng log.
- `requestId` trong body luôn lấy từ `request.requestContext` do middleware đặt, không lấy từ dữ liệu trong lỗi.

### `guards/roles.guard.ts`

- Gắn cho `TaskController` bằng `@UseGuards(RolesGuard)`, không phải guard toàn cục, nên `/health` không bị kiểm tra.
- `canActivate` lần lượt:
  1. Đọc `roles` và `authenticated` trên method rồi trên class (`getAllAndOverride`: method thắng class).
  2. Không có cả hai thì cho qua.
  3. `authenticate()`: thiếu `x-user-payload` thì `AUTH_REQUIRED`; gọi `GatewaySignatureService.assertTrusted` với ngữ cảnh `METHOD:path` (ví dụ `PATCH:/api/todo/abc/status`); giải mã payload, thiếu `_id` thì `AUTH_PAYLOAD_INVALID`.
  4. Gán `request.user` để controller đọc.
  5. Có `@Roles` thì `assertRole`: vai trò (chữ thường) phải nằm trong danh sách, không thì `ROLE_FORBIDDEN`.
- `headerText`: Express trả mảng khi một header bị gửi lặp; guard chỉ nhận chuỗi đơn.

### `interfaces/authenticated-user.interface.ts`

`AuthenticatedUser`: `_id` bắt buộc; `email`, `username`, `role` tuỳ chọn. Đây là danh tính Gateway gửi qua `x-user-payload`; hiện Gateway gửi `_id`, `email`, `role`.

### `interfaces/request-context.interface.ts`

`RequestContext { requestId }` và `RequestWithContext`: request Express có thêm `requestContext` (middleware gán), `user` (guard gán) và `route.path` (filter đọc để ghi route mẫu).

### `logging/logger.ts`

- `appLogger`: logger Pino tạo bằng `createAppLogger({ serviceName: 'todo' })`.
  - Mỗi dòng log là JSON có `service.name`, `severity`, `timestamp` và `request_id` lấy từ ngữ cảnh request.
  - Trường nhạy cảm (`password`, `token`, `email`, `authorization`, `cookie`, `payload`…) bị thay bằng `[REDACTED]`.
  - `LOG_FORMAT=pretty` in một dòng dễ đọc; log mức `error` trở lên ra stderr, còn lại ra stdout.
- `nestLogger`: adapter để log nội bộ của Nest (khởi động, danh sách route) đi qua cùng logger, ngữ cảnh `Todo`.
- `LoggerLifecycleService`: khi ứng dụng tắt, `flushLogger` đẩy hết log còn trong bộ đệm.

### `logging/structured-logger.service.ts`

Bọc `appLogger` thành provider có `info`, `warn`, `error(event, details, stack?)`, đặt tên sự kiện vào trường `event.name`. Todo đăng ký nhưng chưa dùng.

### `middleware/request-id.middleware.ts`

- `createRequestCorrelation(header)`: giữ `x-request-id` nếu hợp lệ (chữ, số và `._:-`, tối đa 128 ký tự); thiếu hoặc sai định dạng thì tạo UUID mới, để giá trị lạ không lọt vào log.
- Gán vào `request.requestContext`, ghi đè header của request (code phía sau đọc thống nhất) và trả lại trong header response.
- `runWithLogContext({ request_id }, next)`: mọi log ghi trong lúc xử lý request, kể cả trong hàm async, tự có `request_id` (nhờ `AsyncLocalStorage` của Node).

### `security/gateway-signature.service.ts`

- Constructor:
  - Đọc `TODO_INTERNAL_SECRET`. Thiếu, ngắn hơn 32 byte hoặc là giá trị mẫu đã biết (`replace_with_at_least_32_random_characters`…) thì ném lỗi, service không khởi động.
  - Đọc `TODO_SIGNATURE_MAX_AGE_MS`: số nguyên dương, sai thì dùng 5 phút.
- `assertTrusted(headers)`:
  1. Thiếu request ID, chữ ký hoặc timestamp: 401 "Thông tin Gateway không hợp lệ".
  2. Timestamp không phải số, ở tương lai quá 30 giây (cho phép đồng hồ hai máy lệch nhau) hoặc cũ hơn max age: 401 "Thông tin Gateway đã hết hạn".
  3. Tính lại `HMAC-SHA256(secret, "timestamp.requestId.payload.METHOD:path")` và so bằng `timingSafeEqual`, phép so có thời gian không đổi nên không lộ thông tin qua thời gian phản hồi. Sai: 401.
  4. `ReplayWindow` nhớ chữ ký đến khi hết hạn; gặp lại: 401 "Yêu cầu Gateway đã được sử dụng". Bộ nhớ đầy chữ ký còn hạn: 503.
- Ràng buộc `METHOD:path` làm chữ ký của `GET /api/todo/x` không dùng được cho `DELETE /api/todo/x`.
- Lỗi ở đây dùng exception của Nest, không qua danh mục, nên client nhận mã mặc định `UNAUTHORIZED`. Chúng chỉ xảy ra khi Gateway cấu hình sai hoặc có người gọi thẳng vào service.
- File này có biến thể theo service: todo, workschedule, chat chặn phát lại; auth, user thì không; canteen ký không kèm method/path.

### `security/replay-window.ts`

- `ReplayWindow`: `Map` từ chữ ký sang thời điểm hết hạn, sức chứa mặc định 100 000.
- `remember(key, expiresAt, now)`: trả `false` nếu chữ ký đã có và chưa hết hạn (tức là phát lại); ngược lại ghi nhớ và trả `true`.
- Dọn chữ ký hết hạn mỗi giây một lần chứ không dọn ở mỗi request, để chi phí duyệt cả `Map` không rơi vào từng request.
- Đầy mà toàn chữ ký còn hạn thì ném `ReplayWindowFull` (từ chối request) thay vì xoá bớt, vì xoá chữ ký còn hạn sẽ mở đường cho phát lại.
- Bộ nhớ nằm trong process: chạy nhiều bản todo thì mỗi bản nhớ riêng.

### `utils/authenticated-user.util.ts`

- `decodeUserPayload(base64)`: base64 → JSON → `parseAuthenticatedUser`; lỗi bất kỳ trả `null`.
- `parseAuthenticatedUser(value)`: chỉ giữ `_id` (chuỗi khác rỗng, bắt buộc) và `email`, `username`, `role` nếu là chuỗi; bỏ mọi trường khác.

### `utils/error.util.ts`

`toError(value)`: biến giá trị bất kỳ bắt được trong `catch` thành `Error`. Là bản sao chung giữa các service; hiện chưa file nào trong todo dùng.

### `utils/read-cache.ts`

- `ReadCache<T>`: cache ngắn hạn trong bộ nhớ process cho các lượt đọc lặp lại.
- `read(key, generation, load)`:
  - Có kết quả chưa hết hạn thì trả luôn.
  - Đang có lượt tải cùng key thì dùng chung Promise đó: mười người mở cùng lúc chỉ chạy một truy vấn.
  - Không thì gọi `load()`; xong mà `generation` vẫn bằng hiện tại thì giữ kết quả `ttlMs` mili giây.
- `invalidate()`: tăng `generation` và xoá cache. Lượt đọc bắt đầu trước khi ghi mang generation cũ nên kết quả của nó không được giữ, tránh cache dữ liệu cũ.
- Giới hạn: tối đa 128 lượt tải đang chờ (quá thì tải thẳng, không gộp) và 256 kết quả (đầy thì bỏ kết quả cũ nhất). Lượt đọc lỗi không được giữ.
- Chỉ đúng khi chạy một bản: bản khác không biết cache vừa bị xoá.

### `utils/role.util.ts`

`isManagementRole(role)`: `true` nếu vai trò (không phân biệt hoa thường) thuộc `MANAGEMENT_ROLES`.

## 8. `src/schemas/task.schema.ts`

- `TaskStatus`: `todo`, `in_progress`, `done`, `cancelled`. `TaskPriority`: `low`, `medium`, `high`, `urgent`.
- `PRIORITY_ORDER`: `low` 1 đến `urgent` 4. Lưu số để sắp theo mức ưu tiên; sắp theo chữ sẽ ra thứ tự abc (`high`, `low`, `medium`, `urgent`).
- `@Schema({ timestamps: true, collection: 'tasks' })`: tự thêm `createdAt`, `updatedAt`; tên collection cố định là `tasks`.

| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| `title` | string | Bắt buộc. |
| `description` | string | Tuỳ chọn. |
| `status` | enum | Mặc định `todo`. |
| `priority` | enum | Mặc định `medium`. |
| `priorityOrder` | number | Mặc định 2; task cũ trên production có thể thiếu trường này. |
| `createdBy` | ObjectId | Bắt buộc; id tài khoản bên Auth. |
| `assignedTo` | ObjectId | Tuỳ chọn. |
| `deadline` | Date | Tuỳ chọn. |
| `progress` | number | 0 đến 100, mặc định 0. |

- `ref: 'User'` chỉ là chú thích: todo không có model User và không dùng `populate`.
- Index, Mongoose tạo khi khởi động:

| Index | Phục vụ |
| --- | --- |
| `{ assignedTo: 1, createdAt: -1, _id: -1 }` | "Việc của tôi" và lọc theo người được giao, mới nhất trước. |
| `{ createdBy: 1, createdAt: -1, _id: -1 }` | Lọc theo người tạo. |
| `{ deadline: 1 }` | Quá hạn, sắp đến hạn, lọc khoảng hạn chót. |
| `{ status: 1, deadline: 1 }` | Lọc theo trạng thái kèm hạn chót. |

## 9. `src/modules/health/`

- `health.module.ts`: đăng ký `HealthController` và `HealthService`.
- `health.controller.ts`:
  - `GET /health` và `GET /health/live` gọi `getLiveness()`: luôn `{ status: 'ok', service: 'todo' }` khi process còn chạy.
  - `GET /health/ready` gọi `getReadiness()`.
  - Không có guard, Docker gọi không cần chữ ký. Compose kiểm tra `/health/ready` của todo.
- `health.service.ts`: `getReadiness()` báo `mongodb: 'up'` khi kết nối Mongoose ở trạng thái `connected`; có phụ thuộc `down` thì ném 503 (`ServiceUnavailableException`). Filter chung coi 503 là lỗi 5xx nên client nhận status 503 với body `INTERNAL_ERROR`, không thấy `dependencies`; Docker chỉ cần status nên vẫn hoạt động đúng.

## 10. `src/modules/task/`: nghiệp vụ công việc

### `task.module.ts`

- `MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }])`: đăng ký model `Task` (collection `tasks`) để `TaskRepository` tiêm bằng `@InjectModel(Task.name)`.
- Controller `TaskController`; provider `TaskRepository`, `TaskService`, `TaskReadService`.

### `task.controller.ts`

- `@Controller('api/todo')` và `@UseGuards(RolesGuard)`. "Quản lý" dưới đây là `@Roles(...MANAGEMENT_ROLES)`, "đăng nhập" là `@Authenticated()`.

| Route | Quyền | Gọi | Việc |
| --- | --- | --- | --- |
| `GET /api/todo/my-tasks` | đăng nhập | `TaskReadService.findMine` | Việc được giao cho mình: lọc, sắp xếp, phân trang, cache 5 giây. |
| `PATCH /api/todo/:id/status` | đăng nhập | `TaskService.updateStatus` | Đổi trạng thái. |
| `POST /api/todo` | quản lý | `TaskService.create` | Tạo việc. |
| `PATCH /api/todo/:id/assign` | quản lý | `TaskService.assign` | Giao lại cho người khác. |
| `PATCH /api/todo/:id` | quản lý | `TaskService.update` | Sửa tiêu đề, mô tả, ưu tiên, hạn chót. |
| `PATCH /api/todo/:id/priority` | quản lý | `TaskService.updatePriority` | Đổi mức ưu tiên. |
| `PATCH /api/todo/:id/deadline` | quản lý | `TaskService.updateDeadline` | Đổi hạn chót (phải ở tương lai). |
| `PATCH /api/todo/:id/progress` | đăng nhập | `TaskService.updateProgress` | Cập nhật tiến độ 0–100. |
| `GET /api/todo/overdue` | đăng nhập | `TaskReadService.getOverdue` | Việc quá hạn chưa xong. |
| `GET /api/todo/upcoming-deadline?days=3` | đăng nhập | `TaskReadService.getUpcomingDeadline` | Việc đến hạn trong `days` ngày tới. |
| `GET /api/todo` | quản lý | `TaskReadService.findAll` | Mọi việc; lọc thêm được theo `assignedTo`, `createdBy`. |
| `GET /api/todo/:id` | đăng nhập | `TaskReadService.findOne` | Chi tiết một việc. |
| `DELETE /api/todo/:id` | quản lý | `TaskService.remove` | Xoá việc. |

- `GET my-tasks`, `overdue`, `upcoming-deadline` được khai báo trước `GET :id`. Nest đăng ký route theo thứ tự khai báo, nên nếu đảo lại thì Express hiểu `overdue` là một `:id`.
- Controller chỉ lấy tham số (`@Param`, `@Body`, `@Query`, `request.user`) rồi gọi service; không chứa nghiệp vụ.

### `task.service.ts`: `TaskService`, các thao tác ghi

Nhận `tasks: TaskRepository` và `taskReadService: TaskReadService` (để xoá cache sau mỗi lần ghi). Mọi thao tác ghi thành công gọi `taskReadService.invalidateMine()`; thao tác lỗi thì không.

- `create(dto, user)`: cắt khoảng trắng tiêu đề, rỗng thì `TASK_TITLE_REQUIRED`; hạn chót phải đọc được (`TASK_DEADLINE_INVALID`) nhưng được phép ở quá khứ; ưu tiên mặc định `medium` và tính `priorityOrder`; `createdBy` là người gọi. Trả `{ message, task }`.
- `assign(id, dto)`: việc phải tồn tại và chưa đóng. Ghi `assignedTo` mới bằng `updateWhere` với điều kiện trạng thái và người được giao vẫn như lúc đọc; điều kiện không còn đúng thì `TASK_CHANGED` (409). Task trả về chưa qua `toPlainTask` nên không có cờ `overdue`.
- `update(id, dto, user)`: chỉ nhóm quản lý. Dựng `$set` và `$unset`: `description: null` hoặc `deadline: null` xoá trường; đổi `priority` thì tính lại `priorityOrder`; không có gì để sửa thì `TASK_UPDATE_EMPTY`. Route này không kiểm tra việc đã đóng và không bắt hạn chót ở tương lai, khác `updatePriority` và `updateDeadline`.
- `updatePriority(id, priority, user)`: nhóm quản lý, việc chưa đóng; ghi `priority` cùng `priorityOrder`.
- `remove(id)`: xoá; không có thì `TASK_NOT_FOUND`.
- `updateStatus(id, status, user)`:
  - Người được giao hoặc nhóm quản lý mới được đổi (`assertCanAccess`).
  - Trạng thái mới trùng trạng thái hiện tại thì trả về luôn, không ghi.
  - Bước chuyển phải có trong bảng của vai trò (`task-transitions.ts`), không thì `TASK_STATUS_TRANSITION_INVALID`.
  - Ghi có điều kiện `status` vẫn là trạng thái cũ; người không thuộc nhóm quản lý thêm điều kiện `assignedTo` là chính mình. Không khớp thì `TASK_CHANGED`.
  - Chuyển sang `done` thì đặt luôn `progress = 100`.
- `updateDeadline(id, deadline, user)`: nhóm quản lý, việc chưa đóng, thời điểm phải sau hiện tại (`TASK_DEADLINE_NOT_FUTURE`).
- `updateProgress(id, progress, user)`: người được giao hoặc nhóm quản lý, và việc phải đang `in_progress`.
- `loadTask(id)`: đọc việc hoặc ném `TASK_NOT_FOUND`. `patchById(id, update, message)`: ghi theo id, xoá cache rồi trả `{ message, task }`.

### `task-read.service.ts`: `TaskReadService`, các thao tác đọc

- `mineReads`: một `ReadCache` 5 giây cho `GET /my-tasks`; `invalidateMine()` xoá nó.
- `findAll(query)`: danh sách cho nhóm quản lý, không giới hạn phạm vi.
- `findMine(user, query)`: luôn lọc `assignedTo = user._id`. Khoá cache gồm generation, id và vai trò người gọi cùng mọi tham số query, nên hai người hay hai bộ lọc khác nhau không dùng nhầm kết quả của nhau.
- `findOne(id, user)`: đọc bằng `lean`, kiểm tra quyền xem, trả `{ task }`.
- `getOverdue(user)`: hạn chót trước thời điểm hiện tại. `getUpcomingDeadline(days, user)`: hạn chót từ bây giờ đến `days` ngày sau.
- `listByDeadline`: chỉ lấy việc chưa `done`/`cancelled`; người ngoài nhóm quản lý chỉ thấy việc của mình. Trả `{ tasks, total }`, không phân trang.
- `findPage`: `page` mặc định 1, `limit` mặc định 20; trả `{ tasks, pagination: { page, limit, total, totalPages } }`.

### `task.repository.ts`: `TaskRepository`

Chỉ file này dùng model Mongoose của `tasks`. `NewTask` là dữ liệu tạo việc, `TaskRow` là một dòng đọc bằng `lean`, `TaskPage` là một trang kèm tổng số.

- `create(data)`: thêm một document.
- `findById(id)`: document đầy đủ, dùng trước khi ghi. `findLeanById(id)`: object thường, dùng để xem chi tiết.
- `updateById(id, update)`: `findByIdAndUpdate` với `new: true` (trả bản sau khi sửa) và `runValidators: true` (áp luật của schema như enum, `progress` 0–100).
- `updateWhere(filter, update)`: `findOneAndUpdate` có điều kiện, trả `null` khi điều kiện không còn đúng. Điều kiện và lệnh ghi nằm trong cùng một lệnh Mongo nên không có khe hở giữa lúc kiểm tra và lúc ghi; đây là rào chống ghi đè khi hai người sửa cùng lúc.
- `deleteById(id)`: xoá và trả document vừa xoá, hoặc `null`.
- `findByDeadline(filter)`: sắp theo hạn chót tăng dần rồi `_id` giảm dần.
- `findPage(filter, sort, page, limit)`:
  - Dùng `skip`/`limit` để lấy đúng trang; sắp theo `priorityOrder` thì chuyển sang `aggregateByPriority`.
  - Đếm tổng bằng `countDocuments`, trừ khi trang 1 trả ít dòng hơn `limit`: khi đó tổng chính là số dòng, bớt được một lượt gọi DB.
- `aggregateByPriority`: task cũ chưa có `priorityOrder`, nên pipeline tính lại thứ hạng từ `priority` bằng `$switch` rồi mới sắp. Nó đổi `assignedTo`/`createdBy` từ chuỗi sang `ObjectId` vì Mongoose không tự đổi kiểu trong `aggregate` như trong `find`.

### `task-access.ts`

- `assertValidId(id)`: id phải là ObjectId, không thì `TASK_ID_INVALID`.
- `assertCanAccess(task, user)`: người được giao (so được cả khi `assignedTo` là chuỗi hay ObjectId) hoặc nhóm quản lý; không thì `TASK_ACCESS_DENIED`.
- `assertManagement(user)`: không thuộc nhóm quản lý thì `TASK_MANAGEMENT_ONLY`. Qua HTTP, các route này đã có `@Roles` nên guard chặn trước bằng `ROLE_FORBIDDEN`; hàm này là lớp kiểm tra thứ hai.
- `assertNotClosed(task)`: việc `done` hoặc `cancelled` thì `TASK_CLOSED`.

### `task-transitions.ts`

| Từ trạng thái | Người được giao chuyển sang | Nhóm quản lý chuyển sang |
| --- | --- | --- |
| `todo` | `in_progress` | `in_progress`, `cancelled` |
| `in_progress` | `done` | `todo`, `done`, `cancelled` |
| `done` | không được | `in_progress` (mở lại) |
| `cancelled` | không được | `todo` (mở lại) |

### `task-query.ts`

- `buildTaskFilter(query, baseFilter)`:
  - Bắt đầu từ `baseFilter`, tức phạm vi quyền (ví dụ `{ assignedTo: <mình> }` cho `my-tasks`).
  - Thêm `status`, `priority`, `createdBy`, khoảng `deadlineFrom`–`deadlineTo` và `search` (tìm không phân biệt hoa thường trong tiêu đề hoặc mô tả).
  - `assignedTo` trong query chỉ áp dụng khi phạm vi chưa đặt, nên không ai dùng query để xem việc của người khác qua `my-tasks`.
  - Ký tự đặc biệt của regex trong `search` được escape: gõ `a.b` thì tìm đúng chuỗi `a.b`, không làm hỏng hay làm chậm truy vấn.
- `buildTaskSort(query)`: chỉ nhận `priority` (sắp theo `priorityOrder`), `deadline`, `title`, `updatedAt`, `createdAt`; mặc định việc mới tạo lên trước. Luôn thêm `_id: -1` để thứ tự cố định khi các giá trị bằng nhau, nhờ vậy phân trang không lặp hay sót dòng.

### `task-presenter.ts`

`toPlainTask(task)`: đổi document Mongoose sang object thường. Nếu có hạn chót thì thêm `overdue` và `isOverdue` (cùng một giá trị; client đang đọc cả hai tên): `true` khi hạn đã qua và việc chưa `done`/`cancelled`.

### `dto/`

Mỗi file một class. Body và query đi qua `ValidationPipe` trước khi tới controller.

| File, class | Dùng cho | Trường và luật |
| --- | --- | --- |
| `create-task.dto.ts`, `CreateTaskDto` | `POST /api/todo` | `title` chuỗi không rỗng, tối đa 200 ký tự; `description?` tối đa 2000; `priority?` một trong `low`/`medium`/`high`/`urgent` (đổi sang chữ thường và cắt khoảng trắng trước khi kiểm); `deadline?` thời gian ISO 8601; `assignedTo?` ObjectId. |
| `update-task.dto.ts`, `UpdateTaskDto` | `PATCH /api/todo/:id` | Các trường như trên nhưng đều tuỳ chọn; `description` và `deadline` nhận `null` để xoá. |
| `assign-task.dto.ts`, `AssignTaskDto` | `PATCH /:id/assign` | `assignedTo` bắt buộc, ObjectId. |
| `update-task-status.dto.ts`, `UpdateTaskStatusDto` | `PATCH /:id/status` | `status` bắt buộc, một trong bốn trạng thái. |
| `update-task-priority.dto.ts`, `UpdateTaskPriorityDto` | `PATCH /:id/priority` | `priority` bắt buộc, đổi sang chữ thường trước khi kiểm. |
| `update-task-deadline.dto.ts`, `UpdateTaskDeadlineDto` | `PATCH /:id/deadline` | `deadline` bắt buộc, chuỗi ngày ISO 8601. |
| `update-task-progress.dto.ts`, `UpdateTaskProgressDto` | `PATCH /:id/progress` | `progress` số nguyên 0–100; chuỗi `"50"` được đổi thành số. |
| `task-query.dto.ts`, `MyTaskQueryDto` | `GET /my-tasks` | `status?`, `priority?`, `sortBy?` (`deadline`/`priority`/`createdAt`/`title`/`updatedAt`), `order?` (`asc`/`desc`), `deadlineFrom?`, `deadlineTo?` (ISO 8601), `search?` (cắt khoảng trắng, tối đa 100 ký tự), `page` từ 1 (mặc định 1), `limit` 1–100 (mặc định 20). |
| `task-query.dto.ts`, `TaskQueryDto` | `GET /api/todo` | Như `MyTaskQueryDto`, thêm `assignedTo?` và `createdBy?` (ObjectId). |
| `upcoming-deadline-query.dto.ts`, `UpcomingDeadlineQueryDto` | `GET /upcoming-deadline` | `days` số nguyên 1–30, mặc định 3. |

- `MyTaskQueryDto` không có `assignedTo`/`createdBy`; nhờ `whitelist`, client gửi kèm thì hai tham số đó bị bỏ.
- Lưu ý về câu lỗi: filter chỉ nhận ra tên trường khi câu lỗi bắt đầu bằng tên trường (`priority phải là ...`, hoặc câu mặc định tiếng Anh như `title must be a string`); khi đó client nhận `VALIDATION_ERROR` kèm `details.fields`. Câu bắt đầu bằng chữ tiếng Việt (`Tiêu đề không được để trống`, `Cần cung cấp người được giao`) không lộ tên trường, nên client nhận `400 BAD_REQUEST` với message `Bad Request Exception`.

## 11. Test

Chạy `npm test` (Jest). Một file: `npx jest src/modules/task/task.service.spec.ts`, thêm `-t "tên test"` để chạy một test.

| File | Kiểm tra |
| --- | --- |
| `common/errors/app.exception.spec.ts` | Mã lấy đúng status và câu thông báo; mọi mã trong danh mục là lỗi HTTP có câu thông báo. Giống từng byte ở mọi service. |
| `common/filters/global-exception.filter.spec.ts` | Lỗi 4xx trả `requestId` của server, không lấy giá trị nằm trong lỗi; lỗi 5xx bị che câu thông báo và được ghi log kèm route; lỗi lạ bị che câu thông báo. |
| `common/middleware/request-id.middleware.spec.ts` | Giữ request ID hợp lệ từ Gateway; thay ID sai định dạng bằng ID an toàn. |
| `common/security/gateway-signature.service.spec.ts` | Chữ ký gắn với method/path và bị chặn khi phát lại; từ chối payload bị sửa và secret yếu. |
| `common/security/replay-window.spec.ts` | Biên hết hạn, timestamp không theo thứ tự, đầy bộ nhớ không bỏ chữ ký còn hạn, so với một tập tham chiếu. |
| `common/utils/authenticated-user.util.spec.ts` | Chỉ giữ trường đã biết, bắt buộc `_id`; giải mã base64; trả `null` khi dữ liệu hỏng. |
| `common/utils/read-cache.spec.ts` | Gộp lượt đọc đồng thời, TTL, `invalidate`, không giữ lượt đọc bắt đầu trước khi ghi, không giữ lỗi, tối đa 256 kết quả. |
| `common/utils/role.util.spec.ts` | Vai trò nào thuộc nhóm quản lý. |
| `modules/health/health.service.spec.ts` | Liveness luôn ok; ready khi Mongo đã kết nối; 503 khi chưa. |
| `modules/task/task.controller.roles.spec.ts` | Route nào cần nhóm quản lý, route nào chỉ cần đăng nhập (đọc metadata của decorator). |
| `modules/task/task.service.spec.ts` | Sửa bằng `$set`/`$unset`, quyền, bảng chuyển trạng thái, điều kiện chống ghi đè và `TASK_CHANGED`, hạn chót, tiến độ; gọi `invalidateMine` sau mỗi lần ghi thành công và không gọi khi lỗi. |
| `modules/task/task-read.service.spec.ts` | Lọc, phân trang, escape regex; `my-tasks` luôn khoá theo người gọi; cache 5 giây; quyền xem chi tiết; quá hạn và sắp đến hạn. |
| `modules/task/task.repository.spec.ts` | Filter, sort, skip, limit gửi xuống model; bỏ lượt đếm ở trang đầu; aggregate theo ưu tiên; `updateWhere` có điều kiện. |
| `modules/task/task.priority-compat.integration.spec.ts` | Trên MongoDB thật: task cũ (thiếu `priorityOrder`) và task mới sắp chung đúng thứ tự, không lộ việc của người khác, giữ phân trang. |

Bài integration chỉ chạy khi đặt `TODO_TEST_MONGO_URL` tới một MongoDB dành cho test; nó tạo database tên ngẫu nhiên rồi xoá khi xong. Không đặt biến này thì bài bị bỏ qua. Hiện Jest 30 với driver MongoDB 7.9.1 làm bài này treo khi kết nối (lỗi `ClientMetadataMissingField`, xem `CLAUDE.md` ở thư mục `backend/`).

## 12. Khi thêm hoặc sửa một tính năng

1. DTO mới đặt trong `dto/`, mỗi file một class; câu lỗi bắt đầu bằng tên trường.
2. Route mới trong `task.controller.ts` có `@Authenticated()` hoặc `@Roles(...)`; route tĩnh đặt trước `:id`.
3. Nghiệp vụ ghi vào `TaskService`, đọc vào `TaskReadService`. Luật thuần (không cần DB) đặt ở file riêng cạnh service, kèm spec.
4. Truy vấn mới là một hàm của `TaskRepository`; điều kiện chống ghi đè nằm cùng hàm với lệnh ghi.
5. Lỗi mới khai báo trong `error-codes.ts` rồi ném `new AppException('MÃ')`.
6. Thao tác ghi mới phải gọi `invalidateMine()` và có spec kiểm tra điều đó.
7. Gateway cần route tương ứng trong `gateway/src/modules/todo/`: cùng đường dẫn, kiểm tra vai trò, ghép `creator`/`assignee` nếu trả task.
8. Chạy `npm run lint && npm run format:check && npm test && npm run build`.
