import { Controller, Get, Query } from '@nestjs/common';
import { ListSessionsQuery } from './dto/list-sessions.query';
import { SessionsService } from './sessions.service';

@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get('active')
  active(@Query() query: ListSessionsQuery) {
    return this.sessions.listOpen(query.search, query.status);
  }
}
