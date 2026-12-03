import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { InvoicesService } from './invoices.service';

@Controller('api/public/invoices')
export class PublicInvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get(':token')
  findByToken(@Param('token') token: string) {
    return this.invoicesService.findByPublicToken(token);
  }

  @Post(':token/feedback')
  submitFeedback(
    @Param('token') token: string,
    @Body()
    body: {
      employeeRating: number;
      productRating: number;
      deliveryRating: number;
      comment?: string;
    },
  ) {
    return this.invoicesService.submitPublicFeedback(token, body);
  }
}
