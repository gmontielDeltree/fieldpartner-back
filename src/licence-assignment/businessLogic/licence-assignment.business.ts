import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  AccountCategory,
  AccountStatus,
  CurrencyCode,
  LicenceAssignmentStatus,
  LicenceStatus,
  Prisma,
  UserRole,
  UserState,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CognitoService } from '../../cognito/cognito.service';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { LicenceAssignmentRepository, Licensor } from '../licence-assignment.repository';
import {
  AssignLicenceDto,
  LICENSEE_OPTIONAL_FIELDS,
  UpdateLicenceAssignmentDto,
} from '../dto/assign-licence.dto';
import {
  LicenceAssignmentDto,
  LicenceSeatsDto,
  toLicenceAssignment,
} from '../dto/licence-assignment.dto';
import {
  assertSeatInRange,
  assertWithinHectares,
  roundHectares,
  seatCode,
} from '../licence-assignment.rules';

type Tx = Prisma.TransactionClient;
type PoolLicence = Licensor['licences'][number];

const COOPERATIVE_CATEGORIES: AccountCategory[] = [AccountCategory.B, AccountCategory.C];

/** Optional licensee texts: what comes in the body, with '' stored as null. */
function optionalTexts(dto: Partial<Record<(typeof LICENSEE_OPTIONAL_FIELDS)[number], string>>) {
  const data: Record<string, string | null> = {};
  for (const field of LICENSEE_OPTIONAL_FIELDS) {
    if (dto[field] !== undefined) data[field] = dto[field] || null;
  }
  return data;
}

/** The producer account's name: its fantasy name, or the contact. */
const producerName = (fantasyName: string | null | undefined, contact: string) => fantasyName || contact;

/**
 * Seats of a cooperative (Cat B/C) assigned to producers (KAN-60, spec M103). Each assignment
 * creates the producer's own Cat A account + licence + first ADMIN (decision 2026-12-09).
 *
 * Every write locks the cooperative's account row first (`FOR UPDATE`): seat availability and
 * V3 (Σ hectares ≤ the cooperative's maxHectares) are checked and written in the same
 * transaction, so two simultaneous assignments cannot both pass. Lock order: cooperative →
 * producer (V5 on fields only locks the producer: no cycle).
 */
@Injectable()
export class LicenceAssignmentBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: LicenceAssignmentRepository,
    private readonly cognito: CognitoService,
  ) {}

  // ─── Reads ────────────────────────────────────────────────────────────────

  async listSeats(accountId: string): Promise<LicenceSeatsDto> {
    const licensor = await this.licensor(accountId);
    const licence = this.poolLicence(licensor);
    const seats = licence?.amountLicencesAllowed ?? 0;
    const label = licence?.licenceType.label ?? '';

    const rows = await this.repository.findAssigned(accountId);
    const usage = await this.repository.usageByAccount(rows.map((row) => row.licenseeAccount.id));
    const bySeat = new Map(rows.map((row) => [row.seatNumber, row]));

    // A seat beyond the licence (it was reduced after assigning) still shows its producer.
    const lastSeat = Math.max(seats, ...rows.map((row) => row.seatNumber));
    const assignedHectares = rows.reduce((sum, row) => sum + row.hectaresAllowed, 0);

    return {
      summary: {
        licenceId: licence?.id ?? null,
        licenceType: licence?.licenceType.label ?? null,
        startDate: licence?.startDate.toISOString() ?? null,
        endDate: licence?.endDate.toISOString() ?? null,
        seats,
        assigned: rows.length,
        available: Math.max(0, seats - rows.filter((row) => row.seatNumber <= seats).length),
        maxHectares: licensor.maxHectares,
        assignedHectares,
        availableHectares: Math.max(0, licensor.maxHectares - assignedHectares),
      },
      seats: Array.from({ length: lastSeat }, (_, index) => {
        const seatNumber = index + 1;
        const row = bySeat.get(seatNumber);
        return {
          seatNumber,
          code: row?.code ?? seatCode(label, seats, seatNumber),
          assignment: row ? toLicenceAssignment(row, usage.get(row.licenseeAccount.id)) : null,
        };
      }),
    };
  }

  async findSeat(accountId: string, seatNumber: number): Promise<LicenceAssignmentDto> {
    await this.licensor(accountId);
    const row = await this.repository.findAssignedSeat(accountId, seatNumber);
    if (!row) throw this.seatNotAssigned(seatNumber);
    const usage = await this.repository.usageByAccount([row.licenseeAccount.id]);
    return toLicenceAssignment(row, usage.get(row.licenseeAccount.id));
  }

  // ─── Writes ───────────────────────────────────────────────────────────────

  /**
   * Assigns a free seat: producer account (Cat A) + its licence + its first ADMIN + the
   * assignment. Cognito goes first (temporary password); if the database fails, the Cognito
   * user is deleted.
   */
  async assign(accountId: string, seatNumber: number, dto: AssignLicenceDto): Promise<LicenceAssignmentDto> {
    const licensor = await this.licensor(accountId);
    const licence = this.poolLicence(licensor);
    if (!licence || licence.status !== LicenceStatus.ACTIVE) {
      throw new BusinessException(
        BusinessErrorCode.LICENCE_NOT_ACTIVE,
        'La cuenta no tiene una licencia activa para asignar',
        HttpStatus.CONFLICT,
      );
    }
    const seats = licence.amountLicencesAllowed ?? 0;
    assertSeatInRange(seatNumber, seats);
    await this.assertCatalogs(accountId, dto.zoneId, dto.categoryId);

    // Fail fast before calling Cognito (both are checked again in the transaction).
    if (await this.repository.findAssignedSeat(accountId, seatNumber)) throw this.seatTaken(seatNumber);
    if (await this.repository.userEmailExists(dto.admin.email)) throw this.emailTaken(dto.admin.email);

    const { cognitoId } = await this.cognito.registerAdminUser({
      email: dto.admin.email,
      username: dto.admin.username,
      password: dto.admin.password,
      language: 'es',
    });

    try {
      const id = await this.prisma.$transaction(async (tx) => {
        await this.lockAccount(tx, accountId);
        if (await this.repository.findAssignedSeat(accountId, seatNumber, tx)) throw this.seatTaken(seatNumber);

        const used = await this.repository.assignedHectares(accountId, tx);
        assertWithinHectares(
          licensor.maxHectares,
          used,
          dto.hectaresAllowed,
          `La cuenta tiene ${licensor.maxHectares} ha licenciables y ya asignó ${used}: ` +
            `quedan ${Math.max(0, licensor.maxHectares - used)} ha`,
        );

        const producerId = await this.createProducer(tx, licensor, licence, dto, cognitoId);
        const assignment = await tx.licenceAssignment.create({
          data: {
            licensorAccountId: accountId,
            seatNumber,
            code: seatCode(licence.licenceType.label, seats, seatNumber),
            licenseeAccountId: producerId,
            zoneId: dto.zoneId,
            categoryId: dto.categoryId,
            hectaresAllowed: dto.hectaresAllowed,
            contact: dto.contact,
            email: dto.email,
            ...optionalTexts(dto),
          },
          select: { id: true },
        });
        return assignment.id;
      });
      return this.toDto(id);
    } catch (error) {
      // Database failed: remove the Cognito user so the email can be used again.
      await this.cognito.deleteUser(dto.admin.email);
      throw this.translateUnique(error, seatNumber, dto.admin.email);
    }
  }

  /**
   * Edits the licensee data, zone, category and hectares. New hectares are checked against the
   * cooperative (V3, without this seat's current ones) and may not go below what the producer
   * already uses (its active fields). The producer account follows: maxHectares, licence
   * amount and name.
   */
  async update(
    accountId: string,
    seatNumber: number,
    dto: UpdateLicenceAssignmentDto,
  ): Promise<LicenceAssignmentDto> {
    const licensor = await this.licensor(accountId);
    await this.assertCatalogs(accountId, dto.zoneId, dto.categoryId);

    const id = await this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, accountId);
      const row = await this.repository.findAssignedSeat(accountId, seatNumber, tx);
      if (!row) throw this.seatNotAssigned(seatNumber);
      const producerId = row.licenseeAccount.id;

      const hectares = dto.hectaresAllowed;
      if (hectares !== undefined && hectares !== row.hectaresAllowed) {
        const used = await this.repository.assignedHectares(accountId, tx, row.id);
        assertWithinHectares(
          licensor.maxHectares,
          used,
          hectares,
          `La cuenta tiene ${licensor.maxHectares} ha licenciables y las otras licencias ya tienen ${used}: ` +
            `a esta le pueden quedar hasta ${Math.max(0, licensor.maxHectares - used)} ha`,
        );
        await this.lockAccount(tx, producerId);
        const producerUsed = (await this.repository.usageByAccount([producerId], tx)).get(producerId)
          ?.hectaresUsed ?? 0;
        if (hectares < producerUsed) {
          throw new BusinessException(
            BusinessErrorCode.HECTARE_LIMIT_EXCEEDED,
            `El productor ya tiene ${roundHectares(producerUsed)} ha en sus campos: no se le pueden dejar ${hectares}`,
            HttpStatus.CONFLICT,
            { maxHectares: hectares, usedHectares: producerUsed, requestedHectares: 0, availableHectares: 0 },
          );
        }
      }

      const { hectaresAllowed, contact, email, zoneId, categoryId } = dto;
      const texts = optionalTexts(dto);
      await tx.licenceAssignment.update({
        where: { id: row.id },
        data: {
          ...(hectaresAllowed !== undefined && { hectaresAllowed }),
          ...(contact !== undefined && { contact }),
          ...(email !== undefined && { email }),
          ...(zoneId !== undefined && { zoneId }),
          ...(categoryId !== undefined && { categoryId }),
          ...texts,
        },
      });

      const nameChanged = contact !== undefined || 'fantasyName' in texts;
      await tx.account.update({
        where: { id: producerId },
        data: {
          ...(hectaresAllowed !== undefined && { maxHectares: hectaresAllowed }),
          ...(nameChanged && {
            denomination: producerName(
              'fantasyName' in texts ? texts.fantasyName : row.fantasyName,
              contact ?? row.contact,
            ),
          }),
        },
      });
      if (hectaresAllowed !== undefined) {
        await tx.licence.updateMany({
          where: { accountId: producerId },
          data: { amountLicencesAllowed: hectaresAllowed },
        });
      }
      return row.id;
    });
    return this.toDto(id);
  }

  /**
   * Frees the seat: the assignment becomes history (RELEASED) and the producer account INACTIVE
   * with its data intact; its users lose access on their next request (ACCOUNT_INACTIVE). A new
   * assignment of the seat creates a new producer (decision 2026-12-09).
   */
  async release(accountId: string, seatNumber: number): Promise<LicenceAssignmentDto> {
    await this.licensor(accountId);
    const id = await this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, accountId);
      const row = await this.repository.findAssignedSeat(accountId, seatNumber, tx);
      if (!row) throw this.seatNotAssigned(seatNumber);
      await tx.licenceAssignment.update({
        where: { id: row.id },
        data: { status: LicenceAssignmentStatus.RELEASED, releasedAt: new Date() },
      });
      await tx.account.update({
        where: { id: row.licenseeAccount.id },
        data: { status: AccountStatus.INACTIVE },
      });
      return row.id;
    });
    return this.toDto(id);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  /** 404 if the account does not exist; 403 if it is not a cooperative (Cat B/C). */
  private async licensor(accountId: string): Promise<Licensor> {
    const licensor = await this.repository.findLicensor(accountId);
    if (!licensor) throw new NotFoundException(`Account ${accountId} not found`);
    if (!COOPERATIVE_CATEGORIES.includes(licensor.category)) {
      throw new BusinessException(
        BusinessErrorCode.ACCOUNT_NOT_COOPERATIVE,
        'Las licencias se asignan desde cuentas B/C',
        HttpStatus.FORBIDDEN,
      );
    }
    return licensor;
  }

  /** The licence the seats come from: the active one (newest first), else the newest. */
  private poolLicence(licensor: Licensor): PoolLicence | null {
    return (
      licensor.licences.find((licence) => licence.status === LicenceStatus.ACTIVE) ??
      licensor.licences[0] ??
      null
    );
  }

  private async assertCatalogs(accountId: string, zoneId?: string, categoryId?: string): Promise<void> {
    const missing: string[] = [];
    if (zoneId && !(await this.repository.catalogBelongs('zone', zoneId, accountId))) missing.push('zoneId');
    if (categoryId && !(await this.repository.catalogBelongs('category', categoryId, accountId))) {
      missing.push('categoryId');
    }
    if (missing.length) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        'La zona o la categoría no son de esta cuenta',
        HttpStatus.BAD_REQUEST,
        { fields: missing },
      );
    }
  }

  private async lockAccount(tx: Tx, accountId: string): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "accounts" WHERE "id" = ${accountId} FOR UPDATE`;
  }

  /** Producer account (Cat A), its licence and its first ADMIN with every menu (as an account alta). */
  private async createProducer(
    tx: Tx,
    licensor: Licensor,
    licence: PoolLicence,
    dto: AssignLicenceDto,
    cognitoId: string,
  ): Promise<string> {
    const allMenus = await tx.menuModule.findMany({ select: { id: true } });
    const producer = await tx.account.create({
      data: {
        category: AccountCategory.A,
        denomination: producerName(dto.fantasyName, dto.contact),
        countryCode: licensor.countryCode,
        currency: licensor.currency as CurrencyCode,
        status: AccountStatus.ACTIVE,
        maxHectares: dto.hectaresAllowed,
        countLicences: 1,
        licences: {
          create: {
            licenceTypeId: licence.licenceTypeId,
            startDate: licence.startDate,
            endDate: licence.endDate,
            activeUsersAllowed: licence.licenceType.allowedUsersCount ?? licence.activeUsersAllowed,
            // "Unidad máxima" of a Cat A account: its hectares (spec M103 § 4.1).
            amountLicencesAllowed: dto.hectaresAllowed,
            countryCode: licensor.countryCode,
            status: LicenceStatus.ACTIVE,
            users: {
              create: {
                cognitoId,
                email: dto.admin.email,
                username: dto.admin.username,
                language: 'es',
                role: UserRole.ADMIN,
                isAdmin: true,
                currency: licensor.currency as CurrencyCode,
                state: UserState.PENDING,
                menuPermissions: {
                  createMany: { data: allMenus.map((menu) => ({ menuModuleId: menu.id })) },
                },
              },
            },
          },
        },
      },
      select: { id: true },
    });
    return producer.id;
  }

  private async toDto(id: string): Promise<LicenceAssignmentDto> {
    const row = await this.repository.findById(id);
    // Read right after the write that returned the id: only missing on a bug.
    if (!row) throw new Error(`Licence assignment ${id} not found after write`);
    const usage = await this.repository.usageByAccount([row.licenseeAccount.id]);
    return toLicenceAssignment(row, usage.get(row.licenseeAccount.id));
  }

  /** P2002 from a race: the seat (partial unique index) or the admin email. */
  private translateUnique(error: unknown, seatNumber: number, email: string): unknown {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return error;
    const target = JSON.stringify(error.meta?.target ?? '');
    return target.includes('email') ? this.emailTaken(email) : this.seatTaken(seatNumber);
  }

  private seatTaken(seatNumber: number) {
    return new BusinessException(
      BusinessErrorCode.SEAT_ALREADY_ASSIGNED,
      `La licencia ${seatNumber} ya está asignada: liberala antes de asignarla de nuevo`,
      HttpStatus.CONFLICT,
    );
  }

  private seatNotAssigned(seatNumber: number) {
    return new BusinessException(
      BusinessErrorCode.SEAT_NOT_ASSIGNED,
      `La licencia ${seatNumber} no está asignada`,
      HttpStatus.NOT_FOUND,
    );
  }

  private emailTaken(email: string) {
    return new BusinessException(
      BusinessErrorCode.EMAIL_ALREADY_REGISTERED,
      `El email ${email} ya tiene un usuario registrado`,
      HttpStatus.CONFLICT,
    );
  }
}
