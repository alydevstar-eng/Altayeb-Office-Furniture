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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { type UploadedFilePayload } from '../cloudinary/cloudinary.service';
import {
  type CreateMeetingDto,
  MeetingsService,
  type UpdateMeetingSettingsDto,
} from './meetings.service';

@Controller('api/meetings')
@UseGuards(AuthGuard)
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get('overview')
  getOverview(@Req() req: { user: TokenPayload }) {
    return this.meetingsService.getOverview(req.user);
  }

  @Get('employees')
  listEmployees() {
    return this.meetingsService.listEmployeesForPicker();
  }

  @Get('settings')
  getSettings() {
    return this.meetingsService.getSettings();
  }

  @Patch('settings')
  updateSettings(
    @Req() req: { user: TokenPayload },
    @Body() dto: UpdateMeetingSettingsDto,
  ) {
    return this.meetingsService.updateSettings(req.user, dto);
  }

  @Get('recordings/archive')
  listRecordings(
    @Req() req: { user: TokenPayload },
    @Query('search') search?: string,
    @Query('department') department?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.meetingsService.listRecordings(req.user, {
      search,
      department,
      from,
      to,
    });
  }

  @Delete('recordings/:recordingId')
  deleteRecording(
    @Req() req: { user: TokenPayload },
    @Param('recordingId', ParseIntPipe) recordingId: number,
  ) {
    return this.meetingsService.deleteRecording(req.user, recordingId);
  }

  @Get('attendance/report')
  getAttendanceReport(
    @Req() req: { user: TokenPayload },
    @Query('meetingId') meetingId?: string,
  ) {
    const parsed = meetingId ? Number(meetingId) : undefined;
    return this.meetingsService.getAttendanceReport(
      req.user,
      parsed && !Number.isNaN(parsed) ? parsed : undefined,
    );
  }

  @Post('attendance/:attendanceId/approve')
  approveAttendance(
    @Req() req: { user: TokenPayload },
    @Param('attendanceId', ParseIntPipe) attendanceId: number,
    @Body() body: { approved?: boolean },
  ) {
    return this.meetingsService.approveAttendance(
      req.user,
      attendanceId,
      body.approved ?? true,
    );
  }

  @Get()
  listMeetings(
    @Req() req: { user: TokenPayload },
    @Query('status') status?: string,
    @Query('type') type?: string,
    @Query('department') department?: string,
    @Query('search') search?: string,
  ) {
    return this.meetingsService.listMeetings(req.user, {
      status,
      type,
      department,
      search,
    });
  }

  @Post()
  createMeeting(
    @Req() req: { user: TokenPayload },
    @Body() dto: CreateMeetingDto,
  ) {
    return this.meetingsService.createMeeting(req.user, dto);
  }

  @Get('by-room/:roomId')
  getMeetingByRoom(
    @Req() req: { user: TokenPayload },
    @Param('roomId') roomId: string,
  ) {
    return this.meetingsService.getMeetingByRoom(req.user, roomId);
  }

  @Post(':id/join')
  joinMeeting(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.meetingsService.joinMeeting(req.user, id);
  }

  @Post(':id/leave')
  leaveMeeting(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.meetingsService.leaveMeeting(req.user, id);
  }

  @Post(':id/end')
  endMeeting(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.meetingsService.endMeeting(req.user, id);
  }

  @Post(':id/events')
  logEvent(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { eventType: string; metadata?: Record<string, unknown> },
  ) {
    return this.meetingsService.logEvent(
      req.user,
      id,
      body.eventType,
      body.metadata,
    );
  }

  @Get(':id/notes')
  listNotes(@Param('id', ParseIntPipe) id: number) {
    return this.meetingsService.listNotes(id);
  }

  @Post(':id/notes')
  addNote(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { title?: string; content: string; actionItems?: string[] },
  ) {
    return this.meetingsService.addNote(req.user, id, body);
  }

  @Post(':id/recordings/start')
  startRecording(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.meetingsService.startRecording(req.user, id);
  }

  @Post(':id/recordings/stop')
  stopRecording(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body?: {
      recordingId?: number;
      fileUrl?: string;
      durationSeconds?: number;
      fileSizeBytes?: number;
    },
  ) {
    return this.meetingsService.stopRecording(req.user, id, body);
  }

  @Post(':id/recordings/upload')
  @UseInterceptors(FileInterceptor('file'))
  uploadRecording(
    @Req() req: { user: TokenPayload },
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: UploadedFilePayload,
    @Body('recordingId') recordingId?: string,
  ) {
    return this.meetingsService.uploadRecordingFile(
      req.user,
      id,
      file,
      recordingId ? Number(recordingId) : undefined,
    );
  }
}
