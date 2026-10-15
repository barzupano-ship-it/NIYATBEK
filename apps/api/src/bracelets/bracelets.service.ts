import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Bracelet, BraceletStatus, Prisma } from '@prisma/client';
import { money } from '../common/money';
import { isUniqueViolation, uniqueTarget } from '../common/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { presentSession, sessionIncludeArgs, SessionRecord } from '../sessions/session.presenter';
import { SessionsService } from '../sessions/sessions.service';
import { TariffsService } from '../tariffs/tariffs.service';
import { CreateBraceletDto } from './dto/create-bracelet.dto';
import { UpdateBraceletDto } from './dto/update-bracelet.dto';

const braceletInclude = {
  tariff: true,
  sessions: {
    where: { returnedAt: null },
    include: sessionIncludeArgs,
    take: 1,
  },
} satisfies Prisma.BraceletInclude;

type BraceletRecord = Prisma.BraceletGetPayload<{ include: typeof braceletInclude }>;

@Injectable()
export class BraceletsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tariffs: TariffsService,
    private readonly sessions: SessionsService,
  ) {}

  async list(search?: string, status?: BraceletStatus) {
    await this.sessions.reconcileExpired();
    const now = new Date();
    const items = await this.prisma.bracelet.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { number: { contains: search.trim(), mode: 'insensitive' } },
                { uid: { contains: search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: braceletInclude,
      orderBy: { number: 'asc' },
      take: 500,
    });
    return { serverNow: now.toISOString(), items: items.map((item) => this.present(item, now)) };
  }

  async get(id: string) {
    await this.sessions.reconcileExpired();
    const now = new Date();
    const bracelet = await this.prisma.bracelet.findUnique({
      where: { id },
      include: {
        tariff: true,
        sessions: {
          include: sessionIncludeArgs,
          orderBy: { startedAt: 'desc' },
        },
      },
    });
    if (!bracelet) throw new NotFoundException('Браслет не найден');
    const open = bracelet.sessions.find((session) => session.returnedAt == null) ?? null;
    return {
      serverNow: now.toISOString(),
      ...this.present({ ...bracelet, sessions: open ? [open] : [] }, now),
      history: bracelet.sessions.map((session) => presentSession(session, now)),
    };
  }

  async create(dto: CreateBraceletDto) {
    const assignment = await this.tariffs.resolveAssignment(dto.tariffId, dto.customDurationMinutes, dto.customPrice);
    try {
      const created = await this.prisma.bracelet.create({
        data: {
          number: normalizeNumber(dto.number),
          uid: normalizeUid(dto.uid),
          comment: normalizeComment(dto.comment),
          status: BraceletStatus.READY,
          tariffId: assignment.tariff.id,
          assignedDurationMinutes: assignment.assignedDurationMinutes,
          assignedPrice: assignment.assignedPrice,
        },
        include: braceletInclude,
      });
      return this.present(created, new Date());
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async update(id: string, dto: UpdateBraceletDto) {
    const current = await this.prisma.bracelet.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Браслет не найден');
    const data: Prisma.BraceletUpdateInput = {};
    if (dto.uid !== undefined) data.uid = normalizeUid(dto.uid);
    if (dto.comment !== undefined) data.comment = normalizeComment(dto.comment);
    if (dto.tariffId) {
      if (current.status === BraceletStatus.ACTIVE) {
        throw new ConflictException('Нельзя менять назначенное время активной сессии');
      }
      const assignment = await this.tariffs.resolveAssignment(
        dto.tariffId,
        dto.customDurationMinutes,
        dto.customPrice,
      );
      data.tariff = { connect: { id: assignment.tariff.id } };
      data.assignedDurationMinutes = assignment.assignedDurationMinutes;
      data.assignedPrice = assignment.assignedPrice;
    }
    if (dto.blocked !== undefined) {
      data.status = await this.nextBlockedStatus(current, dto.blocked);
    }
    try {
      const updated = await this.prisma.bracelet.update({
        where: { id },
        data,
        include: braceletInclude,
      });
      return this.present(updated, new Date());
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  private async nextBlockedStatus(current: Bracelet, blocked: boolean): Promise<BraceletStatus> {
    if (blocked) {
      if (current.status === BraceletStatus.ACTIVE) {
        throw new ConflictException('Нельзя заблокировать браслет с активной сессией');
      }
      return BraceletStatus.BLOCKED;
    }
    if (current.status !== BraceletStatus.BLOCKED) return current.status;
    const open = await this.prisma.session.findFirst({
      where: { braceletId: current.id, returnedAt: null },
    });
    if (open?.status === 'ACTIVE') return BraceletStatus.ACTIVE;
    if (open?.status === 'EXPIRED') return BraceletStatus.EXPIRED;
    return BraceletStatus.READY;
  }

  private present(bracelet: BraceletRecord, now: Date) {
    const open = bracelet.sessions[0] as SessionRecord | undefined;
    return {
      id: bracelet.id,
      number: bracelet.number,
      uid: bracelet.uid,
      status: bracelet.status,
      comment: bracelet.comment,
      assignedDurationMinutes: bracelet.assignedDurationMinutes,
      assignedPrice: money(bracelet.assignedPrice) as string,
      tariff: bracelet.tariff
        ? {
            id: bracelet.tariff.id,
            name: bracelet.tariff.name,
            durationMinutes: bracelet.tariff.durationMinutes,
            price: money(bracelet.tariff.price) as string,
            isCustom: bracelet.tariff.isCustom,
          }
        : null,
      activeSession: open ? presentSession(open, now) : null,
      createdAt: bracelet.createdAt.toISOString(),
    };
  }

  private rethrowUnique(error: unknown): never {
    if (isUniqueViolation(error)) {
      const target = uniqueTarget(error).join(' ');
      if (target.toLowerCase().includes('uid')) {
        throw new ConflictException('UID уже привязан к другому браслету');
      }
      throw new ConflictException('Браслет с таким номером уже существует');
    }
    throw error;
  }
}

function normalizeNumber(value: string): string {
  return value.trim().toUpperCase();
}

function normalizeUid(value?: string | null): string | null {
  if (value == null) return null;
  const uid = value.trim().toUpperCase();
  if (uid.length === 0) return null;
  if (!/^[A-Z0-9:-]{4,64}$/.test(uid)) {
    throw new BadRequestException('UID может содержать буквы, цифры, двоеточие и дефис');
  }
  return uid;
}

function normalizeComment(value?: string | null): string | null {
  if (value == null) return null;
  const comment = value.trim();
  return comment.length === 0 ? null : comment;
}
