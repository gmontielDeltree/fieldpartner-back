import { HttpStatus, Injectable } from '@nestjs/common';
import { BusinessErrorCode, BusinessException } from '../../common/exceptions/business.exception';
import { ProductiveUnitRepository } from '../productive-unit.repository';

/**
 * The fields of a productive unit must be fields of the same account. An archived field can stay
 * in a unit that already had it, but it cannot be added.
 */
@Injectable()
export class ProductiveUnitBusiness {
  constructor(private readonly repository: ProductiveUnitRepository) {}

  async assertFields(accountId: string, fieldIds: string[] | undefined, currentFieldIds: string[] = []): Promise<void> {
    if (!fieldIds?.length) return;
    const wanted = [...new Set(fieldIds)];
    const found = new Map((await this.repository.fieldsOf(accountId, wanted)).map((f) => [f.id, f]));
    const unknown = wanted.filter((id) => !found.has(id));
    if (unknown.length) {
      throw new BusinessException(
        BusinessErrorCode.INVALID_REFERENCE,
        'Hay campos que no existen en la cuenta',
        HttpStatus.BAD_REQUEST,
        { fieldIds: unknown },
      );
    }
    const kept = new Set(currentFieldIds);
    const archived = wanted.filter((id) => found.get(id)?.archivedAt && !kept.has(id));
    if (archived.length) {
      throw new BusinessException(
        BusinessErrorCode.RECORD_ARCHIVED,
        'No se puede agregar un campo archivado',
        HttpStatus.BAD_REQUEST,
        { fieldIds: archived },
      );
    }
  }
}
