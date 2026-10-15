import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { ActivateBraceletDto } from '../sessions/dto/activate-bracelet.dto';
import { ExtendSessionDto } from '../sessions/dto/extend-session.dto';
import { SessionsService } from '../sessions/sessions.service';
import { BraceletsService } from './bracelets.service';
import { CreateBraceletDto } from './dto/create-bracelet.dto';
import { ListBraceletsQuery } from './dto/list-bracelets.query';
import { UpdateBraceletDto } from './dto/update-bracelet.dto';

@Controller('bracelets')
export class BraceletsController {
  constructor(
    private readonly bracelets: BraceletsService,
    private readonly sessions: SessionsService,
  ) {}

  @Post()
  create(@Body() dto: CreateBraceletDto) {
    return this.bracelets.create(dto);
  }

  @Get()
  list(@Query() query: ListBraceletsQuery) {
    return this.bracelets.list(query.search, query.status);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.bracelets.get(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBraceletDto) {
    return this.bracelets.update(id, dto);
  }

  @Post(':id/activate')
  @HttpCode(200)
  activate(@Param('id') id: string, @Body() dto: ActivateBraceletDto, @CurrentUser() user: AuthUser) {
    return this.sessions.activate(id, user.id, dto.saleId);
  }

  @Post(':id/extend')
  @HttpCode(200)
  extend(@Param('id') id: string, @Body() dto: ExtendSessionDto, @CurrentUser() user: AuthUser) {
    return this.sessions.extend(id, user.id, dto);
  }

  @Post(':id/return')
  @HttpCode(200)
  returnToReady(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.sessions.returnToReady(id, user.id);
  }
}
