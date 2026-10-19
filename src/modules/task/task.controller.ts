import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Authenticated, Roles } from '../../common/decorators/access.decorator';
import { MANAGEMENT_ROLES } from '../../common/enums/role.enum';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { RequestWithContext } from '../../common/interfaces/request-context.interface';
import { AssignTaskDto } from './dto/assign-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { MyTaskQueryDto, TaskQueryDto } from './dto/task-query.dto';
import { UpcomingDeadlineQueryDto } from './dto/upcoming-deadline-query.dto';
import { UpdateTaskDeadlineDto } from './dto/update-task-deadline.dto';
import { UpdateTaskPriorityDto } from './dto/update-task-priority.dto';
import { UpdateTaskProgressDto } from './dto/update-task-progress.dto';
import { UpdateTaskStatusDto } from './dto/update-task-status.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskReadService } from './task-read.service';
import { TaskService } from './task.service';

/** Công việc: nhân viên xem và cập nhật việc được giao; nhóm quản lý tạo, giao, sửa và xóa việc. */
@Controller('api/todo')
@UseGuards(RolesGuard)
export class TaskController {
  constructor(
    private readonly taskService: TaskService,
    private readonly taskReadService: TaskReadService,
  ) {}

  @Get('my-tasks')
  @Authenticated()
  getMyTasks(
    @Query() query: MyTaskQueryDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskReadService.findMine(
      request.user!,
      query,
      this.userPayload(request),
      this.requestId(request),
    );
  }

  @Patch(':id/status')
  @Authenticated()
  updateStatus(
    @Param('id') id: string,
    @Body() body: UpdateTaskStatusDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.updateStatus(id, body.status, request.user!);
  }

  @Post()
  @Roles(...MANAGEMENT_ROLES)
  create(@Body() body: CreateTaskDto, @Req() request: RequestWithContext) {
    return this.taskService.create(
      body,
      request.user!,
      this.requestId(request),
    );
  }

  @Patch(':id/assign')
  @Roles(...MANAGEMENT_ROLES)
  assign(
    @Param('id') id: string,
    @Body() body: AssignTaskDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.assign(id, body, this.requestId(request));
  }

  @Patch(':id')
  @Roles(...MANAGEMENT_ROLES)
  update(
    @Param('id') id: string,
    @Body() body: UpdateTaskDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.update(id, body, request.user!);
  }

  @Patch(':id/priority')
  @Roles(...MANAGEMENT_ROLES)
  updatePriority(
    @Param('id') id: string,
    @Body() body: UpdateTaskPriorityDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.updatePriority(id, body.priority, request.user!);
  }

  @Patch(':id/deadline')
  @Roles(...MANAGEMENT_ROLES)
  updateDeadline(
    @Param('id') id: string,
    @Body() body: UpdateTaskDeadlineDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.updateDeadline(id, body.deadline, request.user!);
  }

  @Patch(':id/progress')
  @Authenticated()
  updateProgress(
    @Param('id') id: string,
    @Body() body: UpdateTaskProgressDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskService.updateProgress(id, body.progress, request.user!);
  }

  @Get('overdue')
  @Authenticated()
  getOverdue(@Req() request: RequestWithContext) {
    return this.taskReadService.getOverdue(
      request.user!,
      this.userPayload(request),
      this.requestId(request),
    );
  }

  @Get('upcoming-deadline')
  @Authenticated()
  getUpcomingDeadline(
    @Query() query: UpcomingDeadlineQueryDto,
    @Req() request: RequestWithContext,
  ) {
    return this.taskReadService.getUpcomingDeadline(
      query.days,
      request.user!,
      this.userPayload(request),
      this.requestId(request),
    );
  }

  @Get()
  @Roles(...MANAGEMENT_ROLES)
  getAll(@Query() query: TaskQueryDto, @Req() request: RequestWithContext) {
    return this.taskReadService.findAll(
      query,
      this.userPayload(request),
      this.requestId(request),
    );
  }

  @Get(':id')
  @Authenticated()
  getOne(@Param('id') id: string, @Req() request: RequestWithContext) {
    return this.taskReadService.findOne(
      id,
      request.user!,
      this.userPayload(request),
      this.requestId(request),
    );
  }

  @Delete(':id')
  @Roles(...MANAGEMENT_ROLES)
  remove(@Param('id') id: string) {
    return this.taskService.remove(id);
  }

  private requestId(request: RequestWithContext): string {
    return request.requestContext?.requestId ?? '';
  }

  private userPayload(request: RequestWithContext): string | undefined {
    const value = request.headers['x-user-payload'];
    return typeof value === 'string' ? value : undefined;
  }
}
