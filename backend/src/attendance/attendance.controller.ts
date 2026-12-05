import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { AttendanceService } from './attendance.service';

@Controller('api')
@UseGuards(AuthGuard, RolesGuard)
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  /* ------------------------------------------------------------------ */
  /* Settings — company weekly holidays & monthly working days           */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('attendance/settings')
  getSettings() {
    return this.attendanceService.getSettings();
  }

  @Roles('gm', 'hr')
  @Patch('attendance/settings')
  updateSettings(
    @Body()
    body: {
      monthlyWorkDays?: number;
      weeklyHolidays?: number[];
      absenceMultiplier?: number;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.updateSettings(body, req.user);
  }

  /* ------------------------------------------------------------------ */
  /* Attendance register                                                 */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('attendance/register')
  getRegister(
    @Query('month') month?: string,
    @Query('employeeId') employeeId?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
  ) {
    return this.attendanceService.getRegister({
      month,
      employeeId: employeeId ? Number(employeeId) : undefined,
      q,
      status,
    });
  }

  @Get('attendance/me')
  getMyAttendance(
    @Req() req: { user: TokenPayload },
    @Query('month') month?: string,
  ) {
    return this.attendanceService.getMyAttendance(month, req.user);
  }

  @Roles('gm', 'hr')
  @Post('attendance')
  markAttendance(
    @Body()
    body: {
      employeeId: number;
      attendanceDate: string;
      status?: string;
      checkIn?: string | null;
      checkOut?: string | null;
      lateMinutes?: number;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.markAttendance(body, req.user);
  }

  @Roles('gm', 'hr')
  @Post('attendance/bulk')
  bulkMarkAttendance(
    @Body()
    body: {
      employeeIds?: number[];
      attendanceDate?: string;
      dates?: string[];
      status?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.bulkMarkAttendance(body, req.user);
  }

  @Roles('gm', 'hr')
  @Delete('attendance/:id')
  deleteAttendance(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.deleteAttendance(id, req.user);
  }

  /* ------------------------------------------------------------------ */
  /* Leave requests                                                      */
  /* ------------------------------------------------------------------ */

  @Get('leaves')
  listLeaves(
    @Req() req: { user: TokenPayload },
    @Query('month') month?: string,
    @Query('status') status?: string,
    @Query('employeeId') employeeId?: string,
    @Query('q') q?: string,
  ) {
    return this.attendanceService.listLeaves(
      {
        month,
        status,
        employeeId: employeeId ? Number(employeeId) : undefined,
        q,
      },
      req.user,
    );
  }

  @Get('leaves/:id')
  getLeave(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.getLeave(id, req.user);
  }

  @Post('leaves')
  createLeave(
    @Body()
    body: {
      employeeId?: number;
      leaveType?: string;
      startDate: string;
      endDate: string;
      reason?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.createLeave(body, req.user);
  }

  @Patch('leaves/:id')
  updateLeave(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      reason?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.updateLeave(id, body, req.user);
  }

  @Post('leaves/:id/cancel')
  cancelLeave(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.cancelLeave(id, req.user);
  }

  @Roles('gm', 'hr')
  @Post('leaves/:id/decide')
  decideLeave(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status?: string; decisionNotes?: string },
    @Req() req: { user: TokenPayload },
  ) {
    return this.attendanceService.decideLeave(id, body, req.user);
  }
}
