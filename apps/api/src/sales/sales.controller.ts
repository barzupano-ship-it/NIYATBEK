import { Controller, Get, Post, Query } from '@nestjs/common';
import { RequirePermissions } from '../auth/permissions.decorator';
import { SalesService } from './sales.service';

@Controller()
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @RequirePermissions('ACCOUNTING')
  @Get('sales')
  list() {
    return this.sales.list();
  }

  @RequirePermissions('ACCOUNTING')
  @Get('accounting')
  accounting() {
    return this.sales.accounting();
  }

  @RequirePermissions('ACCOUNTING')
  @Get('stats')
  stats(@Query('period') period?: string) {
    return this.sales.stats(period || 'week');
  }

  @RequirePermissions('ACCOUNTING_RESET')
  @Post('accounting/reset')
  reset() {
    return this.sales.reset();
  }
}
