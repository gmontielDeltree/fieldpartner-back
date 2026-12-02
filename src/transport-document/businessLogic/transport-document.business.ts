import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { TransportDocumentRepository } from '../transport-document.repository';
import { CreateTransportDocumentDto } from '../dto/create-transport-document.dto';
import { UpdateTransportDocumentDto } from '../dto/update-transport-document.dto';
import { TransportDocumentRow } from '../dto/transport-document.dto';
import { assertDeliverable, assertEditable, transportWeights } from './transport-document.rules';

type Tx = Prisma.TransactionClient;

const text = (value?: string | null) => (value ?? '').trim();
const ref = (value?: string | null) => text(value) || null;
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const optionalDay = (value?: string | null) => (value ? day(value) : null);

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

/** Free-text columns of the form (CUITs, zip codes, names…): trimmed, empty as null. */
const TEXT_KEYS = [
  'ctgNumber',
  'tariff',
  'generatorTaxCode',
  'generatorZipCode',
  'exitFieldZipCode',
  'onccaOperatorNumber',
  'onccaPlantNumber',
  'primarySenderTaxCode',
  'secondarySenderTaxCode',
  'secondarySender2TaxCode',
  'matTaxCode',
  'primarySaleBrokerTaxCode',
  'secondarySaleBrokerTaxCode',
  'deliveryRepresentativeTaxCode',
  'receiverRepresentativeTaxCode',
  'buyerTaxCode',
  'quotaAssignerTaxCode',
  'quotaNumber',
  'recipientTaxCode',
  'recipientField',
  'recipientLot',
  'destinationTaxCode',
  'destinationAddress',
  'destinationLocality',
  'destinationZipCode',
  'destinationProvince',
  'transporterTaxCode',
  'transporterBusinessName',
  'driverTaxCode',
  'driverBusinessName',
  'freightType',
  'packaging',
  'quality',
  'freightPayerTaxCode',
  'freightIntermediaryTaxCode',
  'observations',
  'fileName',
  'entityCategoryCode',
] as const;

const VEHICLE_KEYS = ['vehicleChassisId', 'vehicleTrailer1Id', 'vehicleTrailer2Id'] as const;

/** The columns of the DTO that come, ready to write (weights apart: they go through the rules). */
const columnsOf = (dto: UpdateTransportDocumentDto): Prisma.TransportDocumentUncheckedUpdateInput => {
  const data: Prisma.TransportDocumentUncheckedUpdateInput = {};
  if (dto.documentNumber !== undefined) data.documentNumber = text(dto.documentNumber);
  if (dto.issueDate !== undefined) data.issueDate = day(dto.issueDate);
  for (const key of ['expirationDate', 'quotaDate', 'departureDate'] as const) {
    if (dto[key] !== undefined) data[key] = optionalDay(dto[key]);
  }
  for (const key of [...TEXT_KEYS, ...VEHICLE_KEYS]) {
    if (dto[key] !== undefined) data[key] = ref(dto[key]);
  }
  for (const key of ['companyId', 'exitFieldId', 'contractId'] as const) {
    if (dto[key] !== undefined) data[key] = dto[key];
  }
  for (const key of ['estimatedKg', 'kmToTravel', 'referenceRate', 'rateTT'] as const) {
    if (dto[key] !== undefined) data[key] = dto[key];
  }
  if (dto.isField !== undefined) data.isField = dto.isField;
  return data;
};

/**
 * Transport documents (cartas de porte, KAN-73). The number is unique per account (P2002 → 409),
 * the net kg is gross − tare, and a DELIVERED document (in a deposit certificate) is locked: the
 * edit and the delivery lock the row, so a certificate and an edit of the same document cannot
 * cross.
 */
@Injectable()
export class TransportDocumentBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: TransportDocumentRepository,
  ) {}

  async create(accountId: string, dto: CreateTransportDocumentDto): Promise<TransportDocumentRow> {
    if (!text(dto.documentNumber)) throw this.numberRequired();
    const weights = transportWeights(dto.grossKg, dto.tareKg ?? 0);
    return this.prisma.$transaction(async (tx) => {
      await this.assertReferences(accountId, dto, tx);
      return this.documents.create(
        {
          ...(columnsOf(dto) as Prisma.TransportDocumentUncheckedCreateInput),
          accountId,
          documentNumber: text(dto.documentNumber),
          issueDate: day(dto.issueDate),
          companyId: dto.companyId,
          exitFieldId: dto.exitFieldId,
          contractId: dto.contractId,
          estimatedKg: dto.estimatedKg,
          ...weights,
        },
        tx,
      );
    });
  }

  /** `accountId` undefined = any account (GENERAL_ADMIN); another account's document is a 404. */
  async update(id: string, accountId: string | undefined, dto: UpdateTransportDocumentDto): Promise<TransportDocumentRow> {
    if (dto.documentNumber !== undefined && !text(dto.documentNumber)) throw this.numberRequired();
    return this.prisma.$transaction(async (tx) => {
      const before = await this.documents.lock(id, accountId, tx);
      if (!before) throw new NotFoundException(`Transport document ${id} not found`);
      assertEditable(before);
      await this.assertReferences(before.accountId, dto, tx);

      const weights =
        dto.grossKg !== undefined || dto.tareKg !== undefined
          ? transportWeights(dto.grossKg ?? before.grossKg, dto.tareKg ?? before.tareKg)
          : {};
      return this.documents.update(id, { ...columnsOf(dto), ...weights }, tx);
    });
  }

  /** Marks the documents DELIVERED, all or none (the deposit certificate includes them). */
  async deliver(accountId: string, ids: string[]): Promise<TransportDocumentRow[]> {
    return this.prisma.$transaction(async (tx) => {
      await this.deliverWithin(tx, accountId, ids);
      return this.documents.findMany([...new Set(ids)], tx);
    });
  }

  /** Same, inside the caller's transaction (the deposit certificate of phase 4). */
  async deliverWithin(tx: Tx, accountId: string, ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    const rows = await this.documents.lockMany(accountId, unique, tx);
    assertDeliverable(unique, rows);
    await this.documents.markDelivered(unique, tx);
  }

  // ── internals ─────────────────────────────────────────────────────────────

  private numberRequired() {
    return new BusinessException(
      BusinessErrorCode.VALIDATION_ERROR,
      'El número de carta de porte es obligatorio',
      HttpStatus.BAD_REQUEST,
    );
  }

  /** Company, field exit, contract, vehicles and category, those that come. */
  private async assertReferences(accountId: string, dto: UpdateTransportDocumentDto, tx: Tx): Promise<void> {
    if (dto.companyId !== undefined && !(await this.documents.companyExists(accountId, dto.companyId, tx))) {
      throw invalidReference('La sociedad indicada');
    }
    if (dto.exitFieldId !== undefined && !(await this.documents.exitFieldExists(accountId, dto.exitFieldId, tx))) {
      throw invalidReference('La salida de campo indicada');
    }
    if (dto.contractId !== undefined && !(await this.documents.contractExists(accountId, dto.contractId, tx))) {
      throw invalidReference('El contrato de venta indicado');
    }
    const vehicles = [...new Set(VEHICLE_KEYS.map((key) => ref(dto[key])).filter((v): v is string => !!v))];
    if (vehicles.length && (await this.documents.vehiclesOf(accountId, vehicles, tx)).length !== vehicles.length) {
      throw invalidReference('El vehículo indicado');
    }
    const category = ref(dto.entityCategoryCode);
    if (category && !(await this.documents.entityCategoryExists(category, tx))) {
      throw new BusinessException(BusinessErrorCode.INVALID_REFERENCE, 'La categoría indicada no existe', HttpStatus.BAD_REQUEST);
    }
  }
}
