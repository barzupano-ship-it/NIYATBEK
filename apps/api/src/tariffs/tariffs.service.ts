import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Tariff } from '@prisma/client';
import { MIN_DURATION_MINUTES, toNumber } from '../common/duration';
import { decimal, decimalDuration, money } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';

@Injectable()
export class TariffsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(activeOnly = false) {
    const items = await this.prisma.tariff.findMany({
      where: activeOnly ? { active: true } : undefined,
      orderBy: { sortOrder: 'asc' },
    });
    return items.map((item) => this.present(item));
  }

  async create(dto: CreateTariffDto) {
    this.assertShape(dto.isCustom, dto.durationMinutes);
    const debtPerMinute =
      dto.debtPerMinute ??
      (!dto.isCustom && dto.durationMinutes ? Number((dto.price / dto.durationMinutes).toFixed(4)) : 0);
    const created = await this.prisma.tariff.create({
      data: {
        name: dto.name.trim(),
        durationMinutes: dto.isCustom ? null : decimalDuration(dto.durationMinutes!),
        price: decimal(dto.price),
        debtPerMinute: decimal(debtPerMinute, 4),
        isCustom: dto.isCustom,
        active: dto.active ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
    return this.present(created);
  }

  async update(id: string, dto: UpdateTariffDto) {
    const current = await this.prisma.tariff.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Тариф не найден');
    const isCustom = dto.isCustom ?? current.isCustom;
    const durationMinutes =
      dto.durationMinutes === undefined ? toNumber(current.durationMinutes) : dto.durationMinutes;
    this.assertShape(isCustom, isCustom ? undefined : durationMinutes);
    const updated = await this.prisma.tariff.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        isCustom,
        durationMinutes: isCustom ? null : decimalDuration(durationMinutes!),
        price: dto.price === undefined ? undefined : decimal(dto.price),
        debtPerMinute: dto.debtPerMinute === undefined ? undefined : decimal(dto.debtPerMinute, 4),
        active: dto.active,
        sortOrder: dto.sortOrder,
      },
    });
    return this.present(updated);
  }

  async remove(id: string) {
    const current = await this.prisma.tariff.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Тариф не найден');
    await this.prisma.tariff.delete({ where: { id } });
    return { ok: true, id };
  }

  async resolveAssignment(tariffId: string, customDurationMinutes?: number, customPrice?: number) {
    const tariff = await this.prisma.tariff.findUnique({ where: { id: tariffId } });
    if (!tariff || !tariff.active) {
      throw new BadRequestException('Выберите действующий тариф');
    }
    if (tariff.isCustom) {
      if (!customDurationMinutes || customDurationMinutes < MIN_DURATION_MINUTES) {
        throw new BadRequestException('Укажите продолжительность');
      }
      const price = customPrice ?? Number(tariff.price);
      if (price < 0) throw new BadRequestException('Некорректная цена тарифа');
      return {
        tariff,
        assignedDurationMinutes: customDurationMinutes,
        assignedPrice: decimal(price),
      };
    }
    const duration = toNumber(tariff.durationMinutes);
    if (!Number.isFinite(duration) || duration < MIN_DURATION_MINUTES) {
      throw new BadRequestException('У тарифа не задана продолжительность');
    }
    return {
      tariff,
      assignedDurationMinutes: duration,
      assignedPrice: tariff.price,
    };
  }

  private assertShape(isCustom: boolean, durationMinutes?: number | null) {
    const value = toNumber(durationMinutes);
    if (!isCustom && (!Number.isFinite(value) || value < MIN_DURATION_MINUTES)) {
      throw new BadRequestException('Укажите продолжительность тарифа');
    }
  }

  present(tariff: Tariff) {
    return {
      id: tariff.id,
      name: tariff.name,
      durationMinutes: tariff.durationMinutes == null ? null : toNumber(tariff.durationMinutes),
      price: money(tariff.price) as string,
      debtPerMinute: String(Number(toNumber(tariff.debtPerMinute).toFixed(4))),
      isCustom: tariff.isCustom,
      active: tariff.active,
      sortOrder: tariff.sortOrder,
    };
  }
}

export type TariffView = ReturnType<TariffsService['present']>;

export function priceToDecimal(value: Prisma.Decimal | number): Prisma.Decimal {
  return value instanceof Prisma.Decimal ? value : decimal(value);
}
