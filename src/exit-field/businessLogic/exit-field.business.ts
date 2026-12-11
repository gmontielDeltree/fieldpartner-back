import { HttpStatus, Injectable } from '@nestjs/common';
import { IdempotencyRequest, runIdempotent } from '../../common/idempotency/idempotency';
import { InOutDirection, Prisma, StockItemType } from '@prisma/client';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { StockBusiness } from '../../stock/businessLogic/stock.business';
import { stockKeyOf } from '../../stock/businessLogic/stock.rules';
import { StockRepository } from '../../stock/stock.repository';
import { CreateExitFieldDto } from '../dto/create-exit-field.dto';
import { ExitFieldRow } from '../dto/exit-field.dto';
import { ExitFieldRepository } from '../exit-field.repository';
import { exitWeights, exitZafra } from './exit-field.rules';

type Tx = Prisma.TransactionClient;

/** Movement type of the outflow (`movement_types.name`, seed `mvt-exit`). */
export const EXIT_FIELD_MOVEMENT_TYPE = 'Salida de Campo';
/** `stock_movements.sourceType` of the outflow; `sourceId` is the exit id. */
export const EXIT_FIELD_SOURCE = 'FIELD_EXIT';
/** Grain moves in kg (the scale weights). */
const GRAIN_UNIT = 'kg';

const text = (value?: string | null) => (value ?? '').trim();
const ref = (value?: string | null) => text(value) || null;

const invalidReference = (label: string) =>
  new BusinessException(BusinessErrorCode.INVALID_REFERENCE, `${label} no existe en la cuenta`, HttpStatus.BAD_REQUEST);

/**
 * Field exits (KAN-72). Creating one is one transaction: the document and its grain outflow
 * "Salida de Campo" of the net weight, out of the deposit's row for campaign + zafra + crop
 * (through `StockBusiness.moveWithin`). Without stock, and without negative stock allowed in the
 * deposit, it is a 409 INSUFFICIENT_STOCK and nothing is written: the front no longer deletes
 * the document by hand when the stock rejects it.
 */
@Injectable()
export class ExitFieldBusiness {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exits: ExitFieldRepository,
    private readonly stock: StockBusiness,
    private readonly stocks: StockRepository,
  ) {}

  async create(accountId: string, userId: string | null, dto: CreateExitFieldDto, idem?: IdempotencyRequest): Promise<ExitFieldRow> {
    const weights = exitWeights(dto);
    const fieldId = ref(dto.fieldId);
    const lotId = ref(dto.lotId);

    return this.prisma.$transaction((tx) => runIdempotent(tx, accountId, idem, async () => {
      const campaign = await this.exits.campaignOf(accountId, dto.campaignId, tx);
      if (!campaign) throw invalidReference('La campaña indicada');
      const zafra = exitZafra(campaign.zafras, dto.zafra);
      await this.assertOrigin(accountId, fieldId, lotId, tx);
      await this.assertResources(accountId, dto, tx);
      const movementType = await this.stocks.movementTypeByName(EXIT_FIELD_MOVEMENT_TYPE, tx);
      if (!movementType) throw invalidReference(`El tipo de movimiento "${EXIT_FIELD_MOVEMENT_TYPE}"`);

      // Crop and deposit are checked against the account by the stock outflow below; if it
      // rejects them, the exit rolls back with it.
      const created = await this.exits.create(
        {
          accountId,
          creationDate: new Date(dto.creationDate),
          campaignId: campaign.id,
          zafra,
          fieldId,
          lotId,
          cropId: dto.cropId,
          depositId: dto.depositId,
          vehicleId: ref(dto.vehicleId),
          truckTrailerId: ref(dto.truckTrailerId),
          transportId: ref(dto.transportId),
          truckerId: ref(dto.truckerId),
          harvesterId: ref(dto.harvesterId),
          destination: ref(dto.destination),
          ticket: ref(dto.ticket),
          transportDocumentRef: ref(dto.transportDocumentRef),
          additionalInformation: ref(dto.additionalInformation),
          ...weights,
          userId,
        },
        tx,
      );

      await this.stock.moveWithin(
        tx,
        accountId,
        userId,
        [
          {
            key: stockKeyOf({
              itemType: StockItemType.CROP,
              cropId: dto.cropId,
              campaignId: campaign.id,
              zafra,
              depositId: dto.depositId,
            }),
            direction: InOutDirection.OUT,
            amount: weights.netWeight.toNumber(),
            unitMeasurement: GRAIN_UNIT,
            fieldId: fieldId ?? undefined,
            lotId: lotId ?? undefined,
          },
        ],
        {
          movementTypeId: movementType.id,
          operationDate: dto.creationDate,
          detail: `Salida de campo del ${dto.creationDate}`,
          voucher: ref(dto.ticket) ?? undefined,
          sourceType: EXIT_FIELD_SOURCE,
          sourceId: created.id,
        },
      );
      return created;
    }));
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /** Field and lot of the account, and the lot inside that field. */
  private async assertOrigin(accountId: string, fieldId: string | null, lotId: string | null, tx: Tx): Promise<void> {
    if (fieldId && !(await this.stocks.fieldOf(accountId, fieldId, tx))) throw invalidReference('El campo indicado');
    if (!lotId) return;
    const lot = await this.stocks.lotOf(accountId, lotId, tx);
    if (!lot) throw invalidReference('El lote indicado');
    if (fieldId && lot.fieldId !== fieldId) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        'El lote indicado no pertenece al campo',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** Vehicles and third parties of the exit belong to the account. */
  private async assertResources(accountId: string, dto: CreateExitFieldDto, tx: Tx): Promise<void> {
    const vehicles = distinct([dto.vehicleId, dto.truckTrailerId]);
    if (vehicles.length && (await this.exits.vehiclesOf(accountId, vehicles, tx)).length !== vehicles.length) {
      throw invalidReference('El vehículo indicado');
    }
    const parties = distinct([dto.transportId, dto.truckerId, dto.harvesterId]);
    if (parties.length && (await this.exits.socialEntitiesOf(accountId, parties, tx)).length !== parties.length) {
      throw invalidReference('El tercero indicado');
    }
  }
}

const distinct = (values: (string | null | undefined)[]): string[] =>
  [...new Set(values.map(ref).filter((v): v is string => !!v))];
