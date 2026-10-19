import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Task, TaskSchema } from '../../schemas/task.schema';
import { UserClientModule } from '../user-client/user-client.module';
import { TaskReadService } from './task-read.service';
import { TaskController } from './task.controller';
import { TaskRepository } from './task.repository';
import { TaskService } from './task.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }]),
    UserClientModule,
  ],
  controllers: [TaskController],
  providers: [TaskRepository, TaskService, TaskReadService],
})
export class TaskModule {}
