import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { type JobRoleDto, OrgService } from './org.service';

@Controller('api/org')
@UseGuards(AuthGuard, RolesGuard)
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  @Get('showrooms')
  findAllShowrooms() {
    return this.orgService.findAllShowrooms();
  }

  @Get('showrooms/:id')
  findOneShowroom(@Param('id', ParseIntPipe) id: number) {
    return this.orgService.findOneShowroom(id);
  }

  @Roles('gm')
  @Post('showrooms')
  createShowroom(
    @Body()
    body: {
      name: string;
      address: string;
      phone?: string;
      secondaryPhone?: string;
      locationUrl?: string;
      notes?: string;
    },
  ) {
    return this.orgService.createShowroom(body);
  }

  @Roles('gm')
  @Patch('showrooms/:id')
  updateShowroom(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      name?: string;
      address?: string;
      phone?: string;
      secondaryPhone?: string;
      locationUrl?: string;
      notes?: string;
    },
  ) {
    return this.orgService.updateShowroom(id, body);
  }

  @Roles('gm')
  @Delete('showrooms/:id')
  deleteShowroom(@Param('id', ParseIntPipe) id: number) {
    return this.orgService.deleteShowroom(id);
  }

  @Roles('gm')
  @Post('showrooms/:id/documents')
  addShowroomDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      title: string;
      docType?: string;
      url: string;
      publicId?: string;
      format?: string;
    },
  ) {
    return this.orgService.addShowroomDocument(id, body);
  }

  @Roles('gm')
  @Delete('showrooms/:id/documents/:docId')
  deleteShowroomDocument(
    @Param('id', ParseIntPipe) id: number,
    @Param('docId', ParseIntPipe) docId: number,
  ) {
    return this.orgService.deleteShowroomDocument(id, docId);
  }

  @Roles('gm')
  @Get('company')
  getCompanyProfile() {
    return this.orgService.getCompanyProfile();
  }

  @Roles('gm')
  @Patch('company')
  updateCompanyProfile(
    @Body()
    body: {
      companyName?: string;
      commercialRegister?: string;
      taxCard?: string;
      address?: string;
      phone?: string;
      email?: string;
      website?: string;
      notes?: string;
    },
  ) {
    return this.orgService.updateCompanyProfile(body);
  }

  @Roles('gm')
  @Post('company/documents')
  addCompanyDocument(
    @Body()
    body: {
      title: string;
      docType?: string;
      url: string;
      publicId?: string;
      format?: string;
    },
  ) {
    return this.orgService.addCompanyDocument(body);
  }

  @Roles('gm')
  @Delete('company/documents/:docId')
  deleteCompanyDocument(@Param('docId', ParseIntPipe) docId: number) {
    return this.orgService.deleteCompanyDocument(docId);
  }

  @Get('roles')
  findAllRoles() {
    return this.orgService.findAllRoles();
  }

  @Roles('gm')
  @Get('roles/:id')
  findOneRole(@Param('id', ParseIntPipe) id: number) {
    return this.orgService.findOneRole(id);
  }

  @Roles('gm')
  @Post('roles')
  createRole(
    @Body()
    body: {
      roleKey?: string;
      label: string;
      permissions?: Record<string, boolean>;
    } & Partial<Omit<JobRoleDto, 'id' | 'roleKey' | 'employeesCount'>>,
    @Req() req: { user: TokenPayload },
  ) {
    return this.orgService.createRole(body, req.user);
  }

  @Roles('gm')
  @Patch('roles/:id')
  updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Partial<Omit<JobRoleDto, 'id' | 'roleKey' | 'employeesCount'>>,
    @Req() req: { user: TokenPayload },
  ) {
    return this.orgService.updateRole(id, body, req.user);
  }

  @Roles('gm')
  @Delete('roles/:id')
  deleteRole(@Param('id', ParseIntPipe) id: number) {
    return this.orgService.deleteRole(id);
  }

  @Roles('gm', 'hr')
  @Get('hr-summary')
  getHrSummary() {
    return this.orgService.getHrSummary();
  }
}
