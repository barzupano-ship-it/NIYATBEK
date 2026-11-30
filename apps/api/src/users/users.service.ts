import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { User } from '@prisma/client';
import {
  ALL_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  normalizePermissions,
} from '../auth/permissions';
import { isUniqueViolation } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  present(user: User) {
    const permissions = normalizePermissions(user.permissions, user.role);
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      active: user.active,
      permissions,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async list() {
    const items = await this.prisma.user.findMany({ orderBy: [{ role: 'asc' }, { name: 'asc' }] });
    return {
      items: items.map((item) => this.present(item)),
      permissionOptions: ALL_PERMISSIONS.map((key) => ({
        key,
        label:
          key === 'SELL'
            ? 'Продажа билетов'
            : key === 'ACTIVE'
              ? 'Активные билеты'
              : key === 'TARIFFS'
                ? 'Тарифы'
                : key === 'ACCOUNTING'
                  ? 'Бухгалтерия'
                  : key === 'ACCOUNTING_RESET'
                    ? 'Сброс бухгалтерии'
                    : 'Сотрудники и доступы',
      })),
    };
  }

  private resolvePermissions(role: string, permissions?: string[] | null) {
    if (role === 'ADMIN') return [...ALL_PERMISSIONS];
    if (permissions == null) return [...DEFAULT_STAFF_PERMISSIONS];
    return normalizePermissions(permissions, role);
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();
    if (!email.includes('@')) throw new BadRequestException('Некорректный email');
    try {
      const created = await this.prisma.user.create({
        data: {
          email,
          name: dto.name.trim(),
          passwordHash: await bcrypt.hash(dto.password, 10),
          role: dto.role,
          active: dto.active ?? true,
          permissions: this.resolvePermissions(dto.role, dto.permissions),
        },
      });
      return this.present(created);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Пользователь с таким email уже есть');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const current = await this.prisma.user.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Сотрудник не найден');

    if (current.id === actorId && dto.active === false) {
      throw new BadRequestException('Нельзя отключить свой собственный доступ');
    }
    if (current.id === actorId && dto.role && dto.role !== 'ADMIN') {
      throw new BadRequestException('Нельзя снять с себя роль администратора');
    }
    if (current.role === 'ADMIN' && (dto.role === 'STAFF' || dto.active === false)) {
      const admins = await this.prisma.user.count({
        where: { role: 'ADMIN', active: true, NOT: { id } },
      });
      if (admins < 1) {
        throw new BadRequestException('Должен остаться хотя бы один активный администратор');
      }
    }

    const nextRole = dto.role ?? current.role;
    try {
      const updated = await this.prisma.user.update({
        where: { id },
        data: {
          name: dto.name?.trim(),
          email: dto.email?.trim().toLowerCase(),
          role: dto.role,
          active: dto.active,
          permissions:
            dto.permissions !== undefined || dto.role !== undefined
              ? this.resolvePermissions(nextRole, dto.permissions ?? current.permissions)
              : undefined,
          passwordHash: dto.password ? await bcrypt.hash(dto.password, 10) : undefined,
        },
      });
      return this.present(updated);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Пользователь с таким email уже есть');
      }
      throw error;
    }
  }
}
