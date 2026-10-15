import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';
import { TariffsService } from './tariffs.service';

@Controller('tariffs')
export class TariffsController {
  constructor(private readonly tariffs: TariffsService) {}

  @Get()
  list(@Query('active') active?: string) {
    return this.tariffs.list(active === 'true');
  }

  @Post()
  create(@Body() dto: CreateTariffDto) {
    return this.tariffs.create(dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTariffDto) {
    return this.tariffs.update(id, dto);
  }
}
