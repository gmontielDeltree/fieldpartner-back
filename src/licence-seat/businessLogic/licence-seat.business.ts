import { BadRequestException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LicenceSeatStatus, Prisma, UserRole, UserState } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { CognitoService } from '../../cognito/cognito.service';
import { PrismaService } from '../../prisma/prisma.service';
import { LicenceSeatRepository } from '../licence-seat.repository';
import { AssignLicenceSeatDto, LICENSEE_FIELDS, LicenseeField } from '../dto/assign-licence-seat.dto';
import {
  LICENCE_SEAT_SELECT,
  LicenceSeatDto,
  LicenceSeatRow,
  LicenceSeatSummaryDto,
  SeatAccount,
  SeatLicence,
  toLicenceSeat,
} from '../dto/licence-seat.dto';
import { currentLicence, isLicenceInForce, seatCode, seatCount, textOrNull } from './licence-seat.rules';

type Tx = Prisma.TransactionClient;

interface SeatContext {
  account: SeatAccount;
  licence: SeatLicence;
}

/**
 * Seats of a Cat B/C licence, managed from the licenciador (CouchDB `licences-use`, legacy
 * `/licence-usage` of fieldpartner-auth).
 *
 * - A licence has `amountLicencesAllowed` seats, numbered 1..N. A seat without a row, or RELEASED,
 *   is available.
 * - Assigning stores the licensee, its zone and category, and creates the licensee's administrator
 *   (Cognito AdminCreateUser with a temporary password + a PENDING user of the licence with every
 *   menu, as the legacy did). The administrator is a USER of the Cat B/C account: it must not
 *   manage nor read the account's seats (the login keeps it out of the licenciador, see
 *   AuthBusiness.loginUserAllowedIn).
 * - KAN-60 (`/licence-assignments`, src/licence-assignment) covers the same seats with another
 *   model (each assignment creates the producer's own Cat A account) and is the team's reference.
 *   Both are kept working; they do not see each other's seats.
 *   Editing with the same email keeps it; another email deactivates it and creates the new one.
 * - Releasing deactivates the administrator and clears the licensee. The released seat keeps the link
 *   to its former administrator (INACTIVE): assigning the seat again to the same email reactivates
 *   that user instead of failing because the email exists, and /users does not reactivate it on its
 *   own (UsersBusiness).
 *
 * Writes lock the licence (`FOR UPDATE`) so two assignments of the same licence are serialized.
 * Cognito goes first on creation and is compensated (deleted) if the database fails; disabling a
 * replaced or released administrator in Cognito runs after the commit and is best-effort: the
 * database already blocks it (INACTIVE → login and every request are rejected).
 */
@Injectable()
export class LicenceSeatBusiness {
  private readonly logger = new Logger(LicenceSeatBusiness.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repository: LicenceSeatRepository,
    private readonly cognito: CognitoService,
  ) {}

  /** Every seat of the account's licence, with the counts the licenciador's dashboard shows. */
  async summary(accountId: string): Promise<LicenceSeatSummaryDto> {
    const { account, licence } = await this.context(accountId);
    const rows = await this.repository.findSeats(licence.id);
    const byNumber = new Map(rows.map((row) => [row.seatNumber, row]));
    const total = seatCount(licence);
    const seats = Array.from({ length: total }, (_, index) =>
      toLicenceSeat(index + 1, seatCode(account.id, licence, index + 1), byNumber.get(index + 1)),
    );
    const assigned = seats.filter((seat) => seat.assigned).length;
    return {
      account: {
        id: account.id,
        denomination: account.denomination,
        countryCode: account.countryCode,
        category: account.category,
        status: account.status,
      },
      licence: {
        id: licence.id,
        status: licence.status,
        startDate: licence.startDate.toISOString(),
        endDate: licence.endDate.toISOString(),
        inForce: isLicenceInForce(licence),
        activeUsersAllowed: licence.activeUsersAllowed,
        amountLicencesAllowed: total,
        licenceType: licence.licenceType,
      },
      total,
      assigned,
      available: total - assigned,
      seats,
    };
  }

  async findOne(accountId: string, seatNumber: number): Promise<LicenceSeatDto> {
    const { account, licence } = await this.context(accountId);
    this.assertSeatExists(licence, seatNumber);
    const row = await this.repository.findSeat(licence.id, seatNumber);
    return toLicenceSeat(seatNumber, seatCode(account.id, licence, seatNumber), row);
  }

  async assign(accountId: string, seatNumber: number, dto: AssignLicenceSeatDto): Promise<LicenceSeatDto> {
    const { account, licence } = await this.context(accountId);
    this.assertSeatExists(licence, seatNumber);
    if (!isLicenceInForce(licence)) {
      throw new BusinessException(
        BusinessErrorCode.LICENCE_EXPIRED,
        'La licencia de la cuenta no está vigente: no se pueden asignar lugares',
        HttpStatus.CONFLICT,
      );
    }
    await this.assertReferences(account.id, dto);

    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();
    const before = await this.repository.findSeat(licence.id, seatNumber);
    const currentAdmin = before?.status === LicenceSeatStatus.ASSIGNED ? before.adminUser : null;
    const keepsAdmin = currentAdmin?.email === email;
    // The seat was released and comes back to the same administrator: reactivate it (PENDING).
    const formerAdmin = before?.status === LicenceSeatStatus.RELEASED ? before.adminUser : null;
    const reactivatesAdmin = formerAdmin?.email === email;

    let createdCognitoUser = false;
    let reenabledCognitoUser = false;
    let cognitoId: string | undefined;
    if (reactivatesAdmin) {
      // Cognito first, as in POST /users/:id/reactivate; undone below if the database fails.
      await this.cognito.adminEnableUser(email);
      reenabledCognitoUser = true;
    } else if (!keepsAdmin) {
      if (!dto.password) {
        throw new BadRequestException(
          'La contraseña es obligatoria para crear el usuario administrador de la licencia',
        );
      }
      if (await this.prisma.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new BusinessException(
          BusinessErrorCode.EMAIL_ALREADY_REGISTERED,
          `El email ${email} ya tiene un usuario registrado`,
          HttpStatus.CONFLICT,
        );
      }
      ({ cognitoId } = await this.cognito.registerAdminUser({
        email,
        username,
        password: dto.password,
        language: 'es',
      }));
      createdCognitoUser = true;
    }

    let seat: LicenceSeatRow;
    try {
      seat = await this.prisma.$transaction(async (tx) => {
        await this.lockLicence(tx, licence.id);
        const locked = await this.lockedSeat(tx, licence.id, seatNumber);
        if ((locked?.adminUserId ?? null) !== (before?.adminUser?.id ?? null)) {
          throw new BusinessException(
            BusinessErrorCode.LICENCE_SEAT_CHANGED,
            'La licencia cambió mientras se asignaba: volvé a cargarla',
            HttpStatus.CONFLICT,
          );
        }

        let adminUserId = currentAdmin?.id ?? null;
        if (keepsAdmin && currentAdmin) {
          if (currentAdmin.username !== username) {
            await tx.user.update({ where: { id: currentAdmin.id }, data: { username } });
          }
        } else if (reactivatesAdmin && formerAdmin) {
          // Back to PENDING: its next login takes a place of the licence, like any reactivation.
          await tx.user.update({ where: { id: formerAdmin.id }, data: { state: UserState.PENDING, username } });
          adminUserId = formerAdmin.id;
        } else {
          if (currentAdmin) await this.deactivateUser(tx, currentAdmin.id);
          adminUserId = await this.createAdmin(tx, account, licence, { cognitoId: cognitoId as string, email, username });
        }

        const wasAssigned = before?.status === LicenceSeatStatus.ASSIGNED;
        const data = {
          status: LicenceSeatStatus.ASSIGNED,
          adminUserId,
          zoneId: dto.zoneId,
          cooperativeCategoryId: dto.cooperativeCategoryId,
          ...this.licenseeData(dto),
          assignedAt: wasAssigned && before?.assignedAt ? before.assignedAt : new Date(),
          releasedAt: null,
        };
        return tx.licenceSeat.upsert({
          where: { licenceId_seatNumber: { licenceId: licence.id, seatNumber } },
          create: { accountId: account.id, licenceId: licence.id, seatNumber, ...data },
          update: data,
          select: LICENCE_SEAT_SELECT,
        });
      });
    } catch (error) {
      // DB failed — remove the Cognito user to avoid orphaned registrations (or block it again).
      if (createdCognitoUser) await this.cognito.deleteUser(email);
      if (reenabledCognitoUser) await this.cognito.adminDisableUser(email).catch(() => undefined);
      throw error;
    }

    if (currentAdmin && !keepsAdmin) await this.closeInCognito(currentAdmin.email);
    return toLicenceSeat(seatNumber, seatCode(account.id, licence, seatNumber), seat);
  }

  /** Frees an assigned seat: its administrator is deactivated and the licensee cleared. */
  async release(accountId: string, seatNumber: number): Promise<LicenceSeatDto> {
    const { account, licence } = await this.context(accountId);
    this.assertSeatExists(licence, seatNumber);

    const { seat, adminEmail } = await this.prisma.$transaction(async (tx) => {
      await this.lockLicence(tx, licence.id);
      const locked = await this.lockedSeat(tx, licence.id, seatNumber);
      if (!locked || locked.status !== LicenceSeatStatus.ASSIGNED) {
        throw new BusinessException(
          BusinessErrorCode.LICENCE_SEAT_NOT_ASSIGNED,
          'La licencia no está asignada',
          HttpStatus.CONFLICT,
        );
      }
      let email: string | null = null;
      if (locked.adminUserId) {
        email = await this.deactivateUser(tx, locked.adminUserId);
      }
      const released = await tx.licenceSeat.update({
        where: { id: locked.id },
        data: {
          status: LicenceSeatStatus.RELEASED,
          // Kept (INACTIVE): reassigning the seat to the same email reactivates it.
          zoneId: null,
          cooperativeCategoryId: null,
          ...Object.fromEntries(LICENSEE_FIELDS.map((field) => [field, null])),
          assignedAt: null,
          releasedAt: new Date(),
        },
        select: LICENCE_SEAT_SELECT,
      });
      return { seat: released, adminEmail: email };
    });

    if (adminEmail) await this.closeInCognito(adminEmail);
    return toLicenceSeat(seatNumber, seatCode(account.id, licence, seatNumber), seat);
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  private async context(accountId: string): Promise<SeatContext> {
    const account = await this.repository.findAccount(accountId);
    if (!account) {
      throw new BusinessException(BusinessErrorCode.ACCOUNT_NOT_FOUND, 'La cuenta no existe', HttpStatus.NOT_FOUND);
    }
    const licence = currentLicence(account.licences);
    if (!licence) throw new BadRequestException('La cuenta no tiene una licencia asociada');
    return { account, licence };
  }

  private assertSeatExists(licence: SeatLicence, seatNumber: number): void {
    if (!Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > seatCount(licence)) {
      throw new NotFoundException(`La licencia no tiene el lugar ${seatNumber}`);
    }
  }

  /** The zone and the category must be of the same account (no IDOR by id). */
  private async assertReferences(accountId: string, dto: AssignLicenceSeatDto): Promise<void> {
    const [zone, category] = await Promise.all([
      this.prisma.zone.findFirst({ where: { id: dto.zoneId, accountId }, select: { id: true } }),
      this.prisma.cooperativeCategory.findFirst({
        where: { id: dto.cooperativeCategoryId, accountId },
        select: { id: true },
      }),
    ]);
    const invalid = [!zone && 'zoneId', !category && 'cooperativeCategoryId'].filter(Boolean) as string[];
    if (invalid.length) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        invalid.includes('zoneId')
          ? 'La zona seleccionada no existe en esta cuenta'
          : 'La categoría seleccionada no existe en esta cuenta',
        HttpStatus.BAD_REQUEST,
        { fields: invalid },
      );
    }
  }

  private licenseeData(dto: AssignLicenceSeatDto): Record<LicenseeField, string | null> {
    return Object.fromEntries(LICENSEE_FIELDS.map((field) => [field, textOrNull(dto[field])])) as Record<
      LicenseeField,
      string | null
    >;
  }

  private async lockLicence(tx: Tx, licenceId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "licences" WHERE id = ${licenceId} FOR UPDATE`;
  }

  private lockedSeat(tx: Tx, licenceId: string, seatNumber: number) {
    return tx.licenceSeat.findUnique({
      where: { licenceId_seatNumber: { licenceId, seatNumber } },
      select: { id: true, status: true, adminUserId: true },
    });
  }

  /** The licensee's administrator: a PENDING USER of the licence with every menu. */
  private async createAdmin(
    tx: Tx,
    account: SeatAccount,
    licence: SeatLicence,
    user: { cognitoId: string; email: string; username: string },
  ): Promise<string> {
    const menus = await tx.menuModule.findMany({ select: { id: true } });
    const created = await tx.user.create({
      data: {
        licenceId: licence.id,
        cognitoId: user.cognitoId,
        email: user.email,
        username: user.username,
        language: 'es',
        role: UserRole.USER,
        isAdmin: true,
        currency: account.currency,
        photoName: '',
        state: UserState.PENDING,
        menuPermissions: { createMany: { data: menus.map((menu) => ({ menuModuleId: menu.id })) } },
      },
      select: { id: true },
    });
    return created.id;
  }

  /** INACTIVE (frees its place on the licence) and without session. Returns its email. */
  private async deactivateUser(tx: Tx, userId: string): Promise<string> {
    const user = await tx.user.update({
      where: { id: userId },
      data: { state: UserState.INACTIVE, activeSessionId: null },
      select: { email: true },
    });
    return user.email;
  }

  /** Blocks the user in Cognito and closes its sessions; best-effort (the DB already blocks it). */
  private async closeInCognito(email: string): Promise<void> {
    try {
      await this.cognito.adminDisableUser(email);
      await this.cognito.globalSignOut(email);
    } catch (error) {
      this.logger.warn(
        `Could not disable a released licence administrator in Cognito: ${(error as Error)?.name ?? 'error'}`,
      );
    }
  }
}
