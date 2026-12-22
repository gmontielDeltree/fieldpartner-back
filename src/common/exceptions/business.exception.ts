import { HttpException, HttpStatus } from '@nestjs/common';

export enum BusinessErrorCode {
  // ── Auth ──────────────────────────────────────────────────────────────────
  INVALID_CREDENTIALS        = 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED              = 'TOKEN_EXPIRED',
  TOKEN_INVALID              = 'TOKEN_INVALID',
  /** Single session (fieldpartner_front): a newer login replaced this one. */
  SESSION_REPLACED           = 'SESSION_REPLACED',
  USER_NOT_CONFIRMED         = 'USER_NOT_CONFIRMED',
  USER_ALREADY_CONFIRMED     = 'USER_ALREADY_CONFIRMED',
  PASSWORD_RESET_REQUIRED    = 'PASSWORD_RESET_REQUIRED',
  EMAIL_NOT_VERIFIED         = 'EMAIL_NOT_VERIFIED',
  INVALID_CODE               = 'INVALID_CODE',
  CODE_EXPIRED               = 'CODE_EXPIRED',
  TOO_MANY_ATTEMPTS          = 'TOO_MANY_ATTEMPTS',
  /** NEW_PASSWORD_REQUIRED: the challenge session expired or was already used; log in again. */
  CHALLENGE_EXPIRED          = 'CHALLENGE_EXPIRED',

  // ── Account ───────────────────────────────────────────────────────────────
  ACCOUNT_INACTIVE           = 'ACCOUNT_INACTIVE',
  ACCOUNT_SUSPENDED          = 'ACCOUNT_SUSPENDED',
  ACCOUNT_NOT_FOUND          = 'ACCOUNT_NOT_FOUND',
  ACCOUNT_CHANNEL_NOT_ALLOWED = 'ACCOUNT_CHANNEL_NOT_ALLOWED',
  /** The account status change is not in the allowed table (CANCELLED is terminal, nobody goes back to PENDING). */
  INVALID_ACCOUNT_STATE_TRANSITION = 'INVALID_ACCOUNT_STATE_TRANSITION',
  /** The account is CANCELLED (terminal): its licence can no longer change. */
  ACCOUNT_CANCELLED          = 'ACCOUNT_CANCELLED',
  /** KAN-74/60: the operation is only for a cooperative (Cat B/C account, the licensor). */
  ACCOUNT_NOT_COOPERATIVE    = 'ACCOUNT_NOT_COOPERATIVE',

  // ── Licence assignments (KAN-60) ──────────────────────────────────────────
  /** The seat number is outside 1…amountLicencesAllowed of the cooperative's licence. */
  SEAT_OUT_OF_RANGE          = 'SEAT_OUT_OF_RANGE',
  /** The seat already has a producer: release it first. */
  SEAT_ALREADY_ASSIGNED      = 'SEAT_ALREADY_ASSIGNED',
  /** Editing or releasing a seat with no producer. */
  SEAT_NOT_ASSIGNED          = 'SEAT_NOT_ASSIGNED',
  /** The cooperative has no active licence to assign seats from. */
  LICENCE_NOT_ACTIVE         = 'LICENCE_NOT_ACTIVE',
  /**
   * V3/V5: the hectares would exceed the maximum (the cooperative's licensable hectares, or the
   * producer's allowed hectares). `details`: { maxHectares, usedHectares, requestedHectares }.
   */
  HECTARE_LIMIT_EXCEEDED     = 'HECTARE_LIMIT_EXCEEDED',

  // ── User / Registration ───────────────────────────────────────────────────
  USER_NOT_FOUND             = 'USER_NOT_FOUND',
  USER_INACTIVE              = 'USER_INACTIVE',
  /** KAN-68: an administrator cannot deactivate itself. */
  CANNOT_DEACTIVATE_SELF     = 'CANNOT_DEACTIVATE_SELF',
  /** KAN-68: the user's state does not allow the change (e.g. reactivating a SUSPENDED user). */
  INVALID_USER_STATE         = 'INVALID_USER_STATE',
  EMAIL_ALREADY_REGISTERED   = 'EMAIL_ALREADY_REGISTERED',
  PASSWORD_POLICY_VIOLATION  = 'PASSWORD_POLICY_VIOLATION',

  // ── Licence ───────────────────────────────────────────────────────────────
  LICENCE_EXPIRED            = 'LICENCE_EXPIRED',
  LICENCE_LIMIT_EXCEEDED     = 'LICENCE_LIMIT_EXCEEDED',
  /** Licenciador: releasing a seat that is not assigned. */
  LICENCE_SEAT_NOT_ASSIGNED  = 'LICENCE_SEAT_NOT_ASSIGNED',
  /** Licenciador: the seat changed while it was being assigned (another assignment won). */
  LICENCE_SEAT_CHANGED       = 'LICENCE_SEAT_CHANGED',
  /** Licenciador: the user administers a seat; its state is changed from the licenciador (assign/release). */
  LICENCE_SEAT_ADMIN         = 'LICENCE_SEAT_ADMIN',
  /** Stored licence status change not allowed (ACTIVE ↔ SUSPENDED, ACTIVE ↔ INACTIVE). */
  INVALID_LICENCE_STATE_TRANSITION = 'INVALID_LICENCE_STATE_TRANSITION',
  /** The new end date is not after today, or not after the start date. */
  LICENCE_END_DATE_INVALID   = 'LICENCE_END_DATE_INVALID',
  /** Fewer seats than the users that already hold one (ACTIVE). */
  LICENCE_SEATS_IN_USE       = 'LICENCE_SEATS_IN_USE',

  // ── Fields / lots (KAN-65) ────────────────────────────────────────────────
  GEOMETRY_INVALID           = 'GEOMETRY_INVALID',
  LOT_OUTSIDE_FIELD          = 'LOT_OUTSIDE_FIELD',
  LOT_OVERLAP                = 'LOT_OVERLAP',
  FIELD_LOTS_OUTSIDE         = 'FIELD_LOTS_OUTSIDE',
  LOT_LAYOUT_LOCKED          = 'LOT_LAYOUT_LOCKED',
  LOT_LAYOUT_IN_USE          = 'LOT_LAYOUT_IN_USE',
  RECORD_ARCHIVED            = 'RECORD_ARCHIVED',

  // ── Stock (KAN-71) ────────────────────────────────────────────────────────
  /** The outflow would leave the stock below zero and the deposit does not allow it. */
  INSUFFICIENT_STOCK         = 'INSUFFICIENT_STOCK',
  /** A supply line without its input, a grain line without its crop, or both. */
  INVALID_STOCK_ITEM         = 'INVALID_STOCK_ITEM',
  /** A transfer to the same deposit and location it comes from. */
  SAME_LOCATION              = 'SAME_LOCATION',

  // ── Withdrawal orders (KAN-72) ────────────────────────────────────────────
  /** A withdrawal of more than the line has pending (or a line born more withdrawn than asked). */
  WITHDRAWAL_EXCEEDS_PENDING = 'WITHDRAWAL_EXCEEDS_PENDING',
  /** The order is already completed: nothing left to withdraw. */
  WITHDRAWAL_ORDER_COMPLETED = 'WITHDRAWAL_ORDER_COMPLETED',
  /** The order is the reservation of a scheduled labor: it is managed from the labor (KAN-76). */
  WITHDRAWAL_ORDER_OF_ACTIVITY = 'WITHDRAWAL_ORDER_OF_ACTIVITY',

  // ── Field exits (KAN-72) ──────────────────────────────────────────────────
  /** The campaign has zafras and the exit does not say which one. */
  ZAFRA_REQUIRED             = 'ZAFRA_REQUIRED',
  /** Tare above gross, or nothing left to take out (net weight 0). */
  INVALID_WEIGHT             = 'INVALID_WEIGHT',

  // ── Corporate contracts (KAN-73) ──────────────────────────────────────────
  /** The companies of a corporate contract add up to more than 100 %. */
  PARTICIPATION_EXCEEDED     = 'PARTICIPATION_EXCEEDED',

  // ── Cereal sale contracts (KAN-73) ────────────────────────────────────────
  /** The delivery dates of a sale contract add up to more kg than the contract. */
  DELIVERY_EXCEEDS_CONTRACT  = 'DELIVERY_EXCEEDS_CONTRACT',
  /** The contract already has deliveries: its campaign, zafra and crop no longer change. */
  CONTRACT_HAS_DELIVERIES    = 'CONTRACT_HAS_DELIVERIES',

  // ── Transport documents (KAN-73) ──────────────────────────────────────────
  /** The transport document is in a deposit certificate (DELIVERED): it can no longer change. */
  TRANSPORT_DOCUMENT_DELIVERED = 'TRANSPORT_DOCUMENT_DELIVERED',

  // ── Campaign expenses (KAN-73) ────────────────────────────────────────────
  /** The campaign is CLOSED: its expenses can no longer be created, edited or deleted. */
  CAMPAIGN_CLOSED            = 'CAMPAIGN_CLOSED',
  /** The campaign still has PLANNED or SCHEDULED labors: it cannot be closed (front rule, KAN-76). */
  CAMPAIGN_HAS_PENDING_ACTIVITIES = 'CAMPAIGN_HAS_PENDING_ACTIVITIES',
  /** A zafra removed from the campaign is still used by crop cycles or sale contracts. */
  CAMPAIGN_ZAFRA_IN_USE      = 'CAMPAIGN_ZAFRA_IN_USE',

  // ── Activities and crop cycles (KAN-76) ───────────────────────────────────
  /** The cycle's dates overlap another cycle of the same lot in the campaign. */
  CYCLE_OVERLAPS             = 'CYCLE_OVERLAPS',
  /** A cycle has at most one HARVEST labor. */
  CYCLE_ALREADY_HAS_HARVEST  = 'CYCLE_ALREADY_HAS_HARVEST',
  /** The cycle has labors scheduled or executed: it cannot be deleted. */
  CYCLE_HAS_ACTIVITIES       = 'CYCLE_HAS_ACTIVITIES',
  /** The labor is executed: it can no longer change. */
  ACTIVITY_EXECUTED          = 'ACTIVITY_EXECUTED',
  /** The destination campaign already has a plan. */
  CAMPAIGN_HAS_PLAN          = 'CAMPAIGN_HAS_PLAN',
  /** The labor's withdrawal order already has withdrawals: its supplies cannot change. */
  ACTIVITY_ORDER_STARTED     = 'ACTIVITY_ORDER_STARTED',
  /** Only a SCHEDULED labor (in the lot agenda) is executed. */
  ACTIVITY_NOT_SCHEDULED     = 'ACTIVITY_NOT_SCHEDULED',
  /** A supply of an execution without the deposit it comes out of. */
  SUPPLY_WITHOUT_DEPOSIT     = 'SUPPLY_WITHOUT_DEPOSIT',
  /** A harvest without crop, hectares, yield or grain deposit. */
  HARVEST_DATA_REQUIRED      = 'HARVEST_DATA_REQUIRED',

  // ── General ───────────────────────────────────────────────────────────────
  INVALID_COUNTRY_CODE       = 'INVALID_COUNTRY_CODE',
  RECORD_NOT_FOUND           = 'RECORD_NOT_FOUND',
  DUPLICATE_ENTRY            = 'DUPLICATE_ENTRY',
  /** Deleting a record that other records still use (FK RESTRICT): 409, nothing is deleted. */
  RECORD_IN_USE              = 'RECORD_IN_USE',
  /** Deleting a global catalog entry (country, crop, input type…) that data still uses: 409. */
  CATALOG_IN_USE             = 'CATALOG_IN_USE',
  INVALID_REFERENCE          = 'INVALID_REFERENCE',
  VALIDATION_ERROR           = 'VALIDATION_ERROR',
  INTERNAL_ERROR             = 'INTERNAL_ERROR',
  /** The same Idempotency-Key was used before for another request body. */
  IDEMPOTENCY_KEY_REUSED     = 'IDEMPOTENCY_KEY_REUSED',
}

/**
 * Business-layer exception that carries a machine-readable `code` the frontend
 * can map to localized UI messages, retry logic, or specific error screens.
 *
 * Usage:
 *   throw new BusinessException(
 *     BusinessErrorCode.ACCOUNT_INACTIVE,
 *     'La cuenta está inactiva',
 *     HttpStatus.FORBIDDEN,
 *   );
 */
export class BusinessException extends HttpException {
  constructor(
    public readonly code: BusinessErrorCode,
    message: string,
    httpStatus: HttpStatus = HttpStatus.BAD_REQUEST,
    /** Optional machine-readable context (e.g. the lots that block an operation). */
    public readonly details?: unknown,
  ) {
    super({ code, message, ...(details !== undefined && { details }) }, httpStatus);
  }
}
