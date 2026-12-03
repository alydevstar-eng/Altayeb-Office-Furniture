import {
  Body,
  Controller,
  Delete,
  Get,
  type MessageEvent,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  Sse,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { filter, fromEvent, map, type Observable } from 'rxjs';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService, type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { WhatsAppService } from './whatsapp.service';

interface AuthedRequest extends Request {
  user: TokenPayload;
}

@Controller('api/whatsapp')
export class WhatsAppController {
  constructor(
    private readonly whatsapp: WhatsAppService,
    private readonly authService: AuthService,
  ) {}

  @Sse('events')
  streamEvents(@Query('token') token: string): Observable<MessageEvent> {
    if (!token) {
      throw new UnauthorizedException('Missing token');
    }
    const user = this.authService.verifyToken(token);
    const isMgr = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    return fromEvent<{
      employeeId?: number;
      sessionName?: string;
      remotePhone?: string;
      direction?: string;
      deleted?: boolean;
    }>(this.whatsapp.events, 'wa_update').pipe(
      filter((ev) => isMgr || ev.employeeId === user.sub),
      map((ev) => ({ data: ev })),
    );
  }

  @Get('health')
  @UseGuards(AuthGuard)
  getHealth() {
    return this.whatsapp.getHealthStatus();
  }

  @Get('session/me')
  @UseGuards(AuthGuard)
  getMySession(@Req() req: AuthedRequest) {
    return this.whatsapp.getSessionStatus(req.user);
  }

  @Post('session/start')
  @UseGuards(AuthGuard)
  startMySession(
    @Req() req: AuthedRequest,
    @Body() body?: { employeeId?: number },
  ) {
    return this.whatsapp.startEmployeeSession(req.user, body?.employeeId);
  }

  @Post('session/logout')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  logoutMySession(
    @Req() req: AuthedRequest,
    @Body() body?: { employeeId?: number; sessionName?: string },
  ) {
    return this.whatsapp.logoutSession(
      req.user,
      body?.employeeId,
      body?.sessionName,
    );
  }

  @Get('waha-sessions')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm', 'sales_manager')
  listWahaLiveSessions(@Req() req: AuthedRequest) {
    return this.whatsapp.listWahaLiveSessions(req.user);
  }

  @Post('sessions/link')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  linkSessionToEmployee(
    @Req() req: AuthedRequest,
    @Body() body: { employeeId: number; sessionName: string },
  ) {
    return this.whatsapp.linkSessionToEmployee(req.user, body);
  }

  @Patch('session/config')
  @UseGuards(AuthGuard)
  updateConfig(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      employeeId?: number;
      chatwootInboxId?: number | null;
      chatwootAgentId?: number | null;
    },
  ) {
    return this.whatsapp.updateSessionConfig(req.user, body);
  }

  @Get('sessions')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm', 'sales_manager')
  listAllSessions(@Req() req: AuthedRequest) {
    return this.whatsapp.listAllSessions(req.user);
  }

  @Get('sessions/:employeeId')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm', 'sales_manager')
  getEmployeeSession(
    @Req() req: AuthedRequest,
    @Param('employeeId', ParseIntPipe) employeeId: number,
  ) {
    return this.whatsapp.getSessionStatus(req.user, employeeId);
  }

  @Get('conversations')
  @UseGuards(AuthGuard)
  listConversations(
    @Req() req: AuthedRequest,
    @Query('employeeId') employeeId?: string,
    @Query('sessionName') sessionName?: string,
  ) {
    const parsed = employeeId ? Number(employeeId) : undefined;
    return this.whatsapp.listConversations(
      req.user,
      parsed && Number.isFinite(parsed) ? parsed : undefined,
      sessionName?.trim() || undefined,
    );
  }

  @Get('conversations/:phone/messages')
  @UseGuards(AuthGuard)
  getConversationMessages(
    @Req() req: AuthedRequest,
    @Param('phone') phone: string,
    @Query('employeeId') employeeId?: string,
    @Query('sessionName') sessionName?: string,
  ) {
    const parsed = employeeId ? Number(employeeId) : undefined;
    return this.whatsapp.getConversationMessages(
      req.user,
      phone,
      parsed && Number.isFinite(parsed) ? parsed : undefined,
      sessionName?.trim() || undefined,
    );
  }

  @Get('quick-replies')
  @UseGuards(AuthGuard)
  listQuickReplies(@Req() req: AuthedRequest) {
    return this.whatsapp.listQuickReplies(req.user);
  }

  @Post('quick-replies')
  @UseGuards(AuthGuard)
  createQuickReply(
    @Req() req: AuthedRequest,
    @Body() body: { title: string; content: string; isShared?: boolean },
  ) {
    return this.whatsapp.createQuickReply(req.user, body);
  }

  @Delete('quick-replies/:id')
  @UseGuards(AuthGuard)
  deleteQuickReply(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.whatsapp.deleteQuickReply(req.user, id);
  }

  @Get('calls')
  @UseGuards(AuthGuard)
  listCalls(
    @Req() req: AuthedRequest,
    @Query('employeeId') employeeId?: string,
    @Query('sessionName') sessionName?: string,
    @Query('customerId') customerId?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedEmp = employeeId ? Number(employeeId) : undefined;
    const parsedCust = customerId ? Number(customerId) : undefined;
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.whatsapp.listCalls(req.user, {
      employeeId: parsedEmp && Number.isFinite(parsedEmp) ? parsedEmp : undefined,
      sessionName: sessionName?.trim() || undefined,
      customerId: parsedCust && Number.isFinite(parsedCust) ? parsedCust : undefined,
      limit: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
  }

  @Get('sync/stats')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm', 'sales_manager')
  getSyncStats() {
    return this.whatsapp.getSyncStats();
  }

  @Post('sync/catchup')
  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm', 'sales_manager')
  triggerCatchUp(
    @Req() req: AuthedRequest,
    @Body() body?: { sessionName?: string },
  ) {
    return this.whatsapp.triggerCatchUp(req.user, body?.sessionName);
  }

  @Get('invoices/:invoiceId/pdf')
  async getInvoicePdf(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @Query('sig') sig: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const validSig = this.whatsapp.verifyInvoicePdfToken(invoiceId, sig);
    if (!validSig) {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedException('Missing signature or token');
      }
      this.authService.verifyToken(authHeader.slice(7).trim());
    }
    const { buffer, invoiceNumber } =
      await this.whatsapp.generateInvoicePdf(invoiceId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="Invoice-${invoiceNumber}.pdf"`,
    );
    res.send(buffer);
  }

  @Post('send-invoice')
  @UseGuards(AuthGuard)
  sendInvoicePdf(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      invoiceId: number;
      phone: string;
      caption?: string;
      employeeId?: number;
    },
  ) {
    return this.whatsapp.sendInvoicePdf(req.user, body);
  }

  @Get('quotations/:quotationId/pdf')
  async getQuotationPdf(
    @Param('quotationId', ParseIntPipe) quotationId: number,
    @Query('sig') sig: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const validSig = this.whatsapp.verifyQuotationPdfToken(quotationId, sig);
    if (!validSig) {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedException('Missing signature or token');
      }
      this.authService.verifyToken(authHeader.slice(7).trim());
    }
    const { buffer, quotationNumber } =
      await this.whatsapp.generateQuotationPdf(quotationId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="Quotation-${quotationNumber}.pdf"`,
    );
    res.send(buffer);
  }

  @Post('send-quotation')
  @UseGuards(AuthGuard)
  sendQuotationPdf(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      quotationId: number;
      phone: string;
      caption?: string;
      employeeId?: number;
    },
  ) {
    return this.whatsapp.sendQuotationPdf(req.user, body);
  }

  @Get('media-proxy')
  async proxyMedia(@Query('url') url: string, @Res() res: Response) {
    const { buffer, contentType } = await this.whatsapp.proxyWahaMedia(url);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buffer);
  }

  @Get('profile-picture')
  @UseGuards(AuthGuard)
  getProfilePicture(
    @Req() req: AuthedRequest,
    @Query('phone') phone: string,
    @Query('employeeId') employeeId?: string,
  ) {
    const parsed = employeeId ? Number(employeeId) : undefined;
    return this.whatsapp.getContactProfilePicture(
      req.user,
      phone,
      parsed && Number.isFinite(parsed) ? parsed : undefined,
    );
  }

  @Delete('conversations/:phone')
  @UseGuards(AuthGuard)
  deleteConversation(
    @Req() req: AuthedRequest,
    @Param('phone') phone: string,
    @Query('employeeId') employeeId?: string,
    @Query('sessionName') sessionName?: string,
  ) {
    const parsed = employeeId ? Number(employeeId) : undefined;
    return this.whatsapp.deleteConversation(
      req.user,
      phone,
      parsed && Number.isFinite(parsed) ? parsed : undefined,
      sessionName?.trim() || undefined,
    );
  }

  @Get('customers/search')
  @UseGuards(AuthGuard)
  searchCustomers(@Query('q') q: string) {
    return this.whatsapp.searchCustomers(q);
  }

  @Post('customers/create-and-link')
  @UseGuards(AuthGuard)
  createAndLinkCustomer(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      fullName: string;
      phone: string;
      companyName?: string;
      email?: string;
      employeeId?: number;
    },
  ) {
    return this.whatsapp.createAndLinkCustomer(req.user, body);
  }

  @Post('customers/link')
  @UseGuards(AuthGuard)
  linkExistingCustomer(
    @Req() req: AuthedRequest,
    @Body() body: { customerId: number; phone: string },
  ) {
    return this.whatsapp.linkExistingCustomer(req.user, body);
  }

  @Post('customers/:customerId/sync-avatar')
  @UseGuards(AuthGuard)
  syncCustomerAvatar(
    @Req() req: AuthedRequest,
    @Param('customerId', ParseIntPipe) customerId: number,
    @Body() body: { phone: string; employeeId?: number },
  ) {
    return this.whatsapp.syncCustomerAvatarFromWhatsApp(
      req.user,
      customerId,
      body.phone,
      body.employeeId,
    );
  }

  @Post('send')
  @UseGuards(AuthGuard)
  sendMessage(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      phone: string;
      text?: string;
      mediaUrl?: string;
      mediaType?: 'image' | 'video' | 'document';
      fileName?: string;
      employeeId?: number;
    },
  ) {
    return this.whatsapp.sendMessage(req.user, body);
  }

  // Public Webhook Receivers (called by WAHA & Chatwoot containers)
  @Post('webhook/waha')
  receiveWahaWebhook(@Body() payload: Record<string, unknown>) {
    return this.whatsapp.handleWahaWebhook(payload);
  }

  @Post('webhook/chatwoot')
  receiveChatwootWebhook(@Body() payload: Record<string, unknown>) {
    return this.whatsapp.handleChatwootWebhook(payload);
  }
}
