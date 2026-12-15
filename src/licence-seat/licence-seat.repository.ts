import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  LICENCE_SEAT_SELECT,
  LicenceSeatRow,
  SEAT_ACCOUNT_SELECT,
  SeatAccount,
} from './dto/licence-seat.dto';

@Injectable()
export class LicenceSeatRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAccount(accountId: string): Promise<SeatAccount | null> {
    return this.prisma.account.findUnique({ where: { id: accountId }, select: SEAT_ACCOUNT_SELECT });
  }

  findSeats(licenceId: string): Promise<LicenceSeatRow[]> {
    return this.prisma.licenceSeat.findMany({
      where: { licenceId },
      select: LICENCE_SEAT_SELECT,
      orderBy: { seatNumber: 'asc' },
    });
  }

  findSeat(licenceId: string, seatNumber: number): Promise<LicenceSeatRow | null> {
    return this.prisma.licenceSeat.findUnique({
      where: { licenceId_seatNumber: { licenceId, seatNumber } },
      select: LICENCE_SEAT_SELECT,
    });
  }
}
