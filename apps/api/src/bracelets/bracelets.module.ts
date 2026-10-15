import { Module } from '@nestjs/common';
import { SessionsModule } from '../sessions/sessions.module';
import { TariffsModule } from '../tariffs/tariffs.module';
import { BraceletsController } from './bracelets.controller';
import { BraceletsService } from './bracelets.service';

@Module({
  imports: [TariffsModule, SessionsModule],
  controllers: [BraceletsController],
  providers: [BraceletsService],
})
export class BraceletsModule {}
