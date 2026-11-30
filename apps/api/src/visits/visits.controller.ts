import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { VisitStatus } from '@prisma/client';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { RequirePermissions } from '../auth/permissions.decorator';
import { CloseVisitDto } from './dto/close-visit.dto';
import { ExtendVisitDto } from './dto/extend-visit.dto';
import { SellTicketDto } from './dto/sell-ticket.dto';
import { VisitsService } from './visits.service';

@Controller()
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @RequirePermissions('ACTIVE')
  @Get('visits/active')
  listActive(@Query('search') search?: string, @Query('status') status?: VisitStatus) {
    return this.visits.listActive(search, status);
  }

  @RequirePermissions('SELL')
  @Post('visits/sell')
  sell(@Body() dto: SellTicketDto, @CurrentUser() user: AuthUser) {
    return this.visits.sell(dto, user.id);
  }

  @RequirePermissions('ACTIVE')
  @Post('visits/:id/extend')
  extend(@Param('id') id: string, @Body() dto: ExtendVisitDto, @CurrentUser() user: AuthUser) {
    return this.visits.extend(id, dto, user.id);
  }

  @RequirePermissions('ACTIVE')
  @Post('visits/:id/close')
  close(@Param('id') id: string, @Body() dto: CloseVisitDto, @CurrentUser() user: AuthUser) {
    return this.visits.close(id, user.id, dto);
  }
}
