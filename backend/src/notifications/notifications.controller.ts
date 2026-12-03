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
import { type RoleKey, type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import {
  type NotificationCategory,
  type NotificationPreferences,
  type NotificationPriority,
  NotificationsService,
} from './notifications.service';

@Controller('api/notifications')
@UseGuards(AuthGuard, RolesGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('unread-count')
  getUnreadCount(@Req() req: { user: TokenPayload }) {
    return this.notificationsService.getUnreadSummary(req.user);
  }

  @Get()
  list(
    @Req() req: { user: TokenPayload },
    @Query('category') category?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.notificationsService.listForUser(req.user, {
      category,
      status,
      priority,
      q,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  }

  @Get('preferences')
  getPreferences(@Req() req: { user: TokenPayload }) {
    return this.notificationsService.getPreferences(req.user);
  }

  @Patch('preferences')
  updatePreferences(
    @Req() req: { user: TokenPayload },
    @Body() body: Partial<Omit<NotificationPreferences, 'employeeId'>>,
  ) {
    return this.notificationsService.updatePreferences(req.user, body);
  }

  @Post('mark-all-read')
  markAllRead(
    @Req() req: { user: TokenPayload },
    @Body() body?: { category?: string },
  ) {
    return this.notificationsService.markAllRead(req.user, body?.category);
  }

  @Post('broadcast')
  @Roles('gm', 'hr', 'sales_manager')
  broadcast(
    @Req() req: { user: TokenPayload },
    @Body()
    body: {
      title: string;
      message: string;
      priority?: NotificationPriority;
      category?: NotificationCategory;
      targetScope: 'all' | 'roles' | 'employees';
      roleKeys?: RoleKey[];
      employeeIds?: number[];
      actionUrl?: string;
    },
  ) {
    return this.notificationsService.broadcast(req.user, body);
  }

  @Patch(':id/read')
  setRead(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
    @Body() body?: { isRead?: boolean },
  ) {
    return this.notificationsService.setReadState(
      id,
      req.user,
      body?.isRead ?? true,
    );
  }

  @Patch(':id/pin')
  setPinned(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
    @Body() body: { isPinned: boolean },
  ) {
    return this.notificationsService.setPinnedState(
      id,
      req.user,
      Boolean(body?.isPinned),
    );
  }

  @Patch(':id/archive')
  setArchived(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
    @Body() body: { isArchived: boolean },
  ) {
    return this.notificationsService.setArchivedState(
      id,
      req.user,
      Boolean(body?.isArchived),
    );
  }

  @Delete('clear-read')
  clearRead(@Req() req: { user: TokenPayload }) {
    return this.notificationsService.clearRead(req.user);
  }

  @Delete(':id')
  deleteOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.notificationsService.deleteOne(id, req.user);
  }
}
