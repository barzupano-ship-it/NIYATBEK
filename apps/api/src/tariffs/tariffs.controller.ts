import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequireAnyPermission, RequirePermissions } from '../auth/permissions.decorator';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';
import { TariffsService } from './tariffs.service';

@Controller('tariffs')
export class TariffsController {
  constructor(private readonly tariffs: TariffsService) {}

  @RequireAnyPermission('TARIFFS', 'SELL')
  @Get()
  list(@Query('active') active?: string) {
    return this.tariffs.list(active === 'true');
  }

  @RequirePermissions('TARIFFS')
  @Post()
  create(@Body() dto: CreateTariffDto) {
    return this.tariffs.create(dto);
  }

  @RequirePermissions('TARIFFS')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTariffDto) {
    return this.tariffs.update(id, dto);
  }

  @RequirePermissions('TARIFFS')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.tariffs.remove(id);
  }
}
