import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateSaleDto } from './dto/create-sale.dto';
import { SalesService } from './sales.service';

@Controller()
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get('sales')
  list(@Query('unlinked') unlinked?: string, @Query('braceletId') braceletId?: string) {
    return this.sales.list(unlinked === 'true', braceletId);
  }

  @Post('sales')
  create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthUser) {
    return this.sales.createTicket(dto, user.id);
  }

  @Get('accounting')
  accounting() {
    return this.sales.accounting();
  }
}
