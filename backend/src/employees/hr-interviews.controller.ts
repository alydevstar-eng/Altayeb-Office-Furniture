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
import { Roles, RolesGuard } from '../auth/roles.guard';
import { type UploadedFilePayload } from '../cloudinary/cloudinary.service';
import { EmployeesService } from './employees.service';

@Controller('api/hr/interviews')
@UseGuards(AuthGuard, RolesGuard)
@Roles('hr', 'gm')
export class HrInterviewsController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  findAll(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('targetRoleKey') targetRoleKey?: string,
    @Query('jobLevel') jobLevel?: string,
    @Query('formId') formId?: string,
    @Query('source') source?: string,
  ) {
    return this.employeesService.findAllCandidates({
      q,
      status,
      targetRoleKey,
      jobLevel,
      formId: formId ? Number(formId) : undefined,
      source,
    });
  }

  @Get('forms')
  listForms(
    @Query('formType') formType?: string,
    @Query('targetRoleKey') targetRoleKey?: string,
    @Query('jobLevel') jobLevel?: string,
  ) {
    return this.employeesService.listInterviewForms({
      formType,
      targetRoleKey,
      jobLevel,
    });
  }

  @Get('forms/:id/analytics')
  getFormAnalytics(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.getInterviewFormAnalytics(id);
  }

  @Get('forms/:id')
  getForm(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.getInterviewForm(id);
  }

  @Post('forms')
  createForm(
    @Body()
    body: {
      title: string;
      description?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      formType?: 'application' | 'interview';
      isActive?: boolean;
      themeColor?: string;
      submitLabel?: string;
      allowCvUpload?: boolean;
      fields: unknown[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.employeesService.createInterviewForm(body, req.user);
  }

  @Patch('forms/:id')
  updateForm(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      title?: string;
      description?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      formType?: 'application' | 'interview';
      isActive?: boolean;
      themeColor?: string;
      submitLabel?: string;
      allowCvUpload?: boolean;
      fields?: unknown[];
    },
  ) {
    return this.employeesService.updateInterviewForm(id, body);
  }

  @Delete('forms/:id')
  removeForm(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.deleteInterviewForm(id);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.findOneCandidate(id);
  }

  @Post()
  create(
    @Body()
    body: {
      fullName: string;
      phone: string;
      email?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      interviewDate?: string;
      status?: string;
      rating?: number | null;
      cvUrl?: string;
      cvPublicId?: string;
      notes?: string;
      interviewFormId?: number | null;
      interviewFormAnswers?: Record<string, unknown> | null;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.employeesService.createCandidate(body, req.user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      fullName?: string;
      phone?: string;
      email?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      interviewDate?: string;
      status?: string;
      rating?: number | null;
      cvUrl?: string;
      cvPublicId?: string;
      notes?: string;
      interviewFormId?: number | null;
      interviewFormAnswers?: Record<string, unknown> | null;
    },
  ) {
    return this.employeesService.updateCandidate(id, body);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.employeesService.deleteCandidate(id);
  }
}

@Controller('api/public/interview-forms')
export class PublicInterviewFormsController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get(':token')
  getPublicForm(@Param('token') token: string) {
    return this.employeesService.getPublicInterviewForm(token);
  }

  @Post(':token/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  uploadPublicFile(
    @Param('token') token: string,
    @UploadedFile() file: UploadedFilePayload,
  ) {
    return this.employeesService.uploadPublicFormFile(token, file);
  }

  @Post(':token/submit')
  submitPublicForm(
    @Param('token') token: string,
    @Body()
    body: {
      fullName: string;
      phone: string;
      email?: string;
      cvUrl?: string;
      cvPublicId?: string;
      answers?: Record<string, unknown>;
      notes?: string;
    },
  ) {
    return this.employeesService.submitPublicInterviewForm(token, body);
  }
}
