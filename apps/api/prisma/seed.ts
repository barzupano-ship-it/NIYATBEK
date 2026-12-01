import { config } from 'dotenv';
import path from 'path';
import { PrismaClient, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

config({ path: path.join(__dirname, '..', '.env') });

const prisma = new PrismaClient();

const tariffs: Array<{
  name: string;
  durationMinutes: number | null;
  price: string;
  debtPerMinute: string;
  isCustom: boolean;
  sortOrder: number;
}> = [
  { name: '15 минут', durationMinutes: 15, price: '150.00', debtPerMinute: '10.00', isCustom: false, sortOrder: 10 },
  { name: '30 минут', durationMinutes: 30, price: '250.00', debtPerMinute: '8.33', isCustom: false, sortOrder: 20 },
  { name: '1 час', durationMinutes: 60, price: '400.00', debtPerMinute: '6.67', isCustom: false, sortOrder: 30 },
  { name: '2 часа', durationMinutes: 120, price: '700.00', debtPerMinute: '5.83', isCustom: false, sortOrder: 40 },
  { name: '3 часа', durationMinutes: 180, price: '900.00', debtPerMinute: '5.00', isCustom: false, sortOrder: 50 },
  { name: '4 часа', durationMinutes: 240, price: '1100.00', debtPerMinute: '4.58', isCustom: false, sortOrder: 60 },
  { name: '8 часов', durationMinutes: 480, price: '1600.00', debtPerMinute: '3.33', isCustom: false, sortOrder: 70 },
  { name: 'Произвольная продолжительность', durationMinutes: null, price: '0.00', debtPerMinute: '10.00', isCustom: true, sortOrder: 80 },
];

async function main() {
  const adminEmail = 'niyatbek86-86@mail.ru';
  const passwordHash = await bcrypt.hash('niyatbek86-202627', 10);
  const adminPermissions = ['SELL', 'ACTIVE', 'TARIFFS', 'ACCOUNTING', 'ACCOUNTING_RESET', 'EMPLOYEES'];
  const adminData = {
    email: adminEmail,
    name: 'Администратор',
    passwordHash,
    role: 'ADMIN' as const,
    active: true,
    permissions: adminPermissions,
  };

  const legacy = await prisma.user.findUnique({ where: { email: 'admin@smartpark.local' } });
  if (legacy) {
    await prisma.user.update({
      where: { id: legacy.id },
      data: adminData,
    });
  } else {
    await prisma.user.upsert({
      where: { email: adminEmail },
      update: {
        name: adminData.name,
        passwordHash: adminData.passwordHash,
        role: adminData.role,
        active: adminData.active,
        permissions: adminData.permissions,
      },
      create: adminData,
    });
  }

  for (const tariff of tariffs) {
    const existing = await prisma.tariff.findFirst({ where: { name: tariff.name } });
    const data = {
      name: tariff.name,
      durationMinutes: tariff.durationMinutes,
      price: new Prisma.Decimal(tariff.price),
      debtPerMinute: new Prisma.Decimal(tariff.debtPerMinute),
      isCustom: tariff.isCustom,
      sortOrder: tariff.sortOrder,
      active: true,
    };
    if (existing) {
      await prisma.tariff.update({ where: { id: existing.id }, data });
    } else {
      await prisma.tariff.create({ data });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
