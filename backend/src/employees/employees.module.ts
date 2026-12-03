import { Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';
import {
  HrInterviewsController,
  PublicInterviewFormsController,
} from './hr-interviews.controller';

@Module({
  controllers: [
    EmployeesController,
    HrInterviewsController,
    PublicInterviewFormsController,
  ],
  providers: [EmployeesService],
})
export class EmployeesModule {}
