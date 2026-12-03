import { AccountCategory, UserRole } from '@prisma/client';

export enum Channel {
  FieldpartnerFront = 'fieldpartner_front',
  LicenceFront      = 'licence_front',
  Backoffice        = 'backoffice',
}

/**
 * Maps each channel to the account categories it is allowed to authenticate.
 * Add or restrict categories here as business rules evolve.
 */
export const CHANNEL_ALLOWED_CATEGORIES: Record<Channel, AccountCategory[]> = {
  [Channel.FieldpartnerFront]: [AccountCategory.A],
  [Channel.LicenceFront]:      [AccountCategory.B, AccountCategory.C],
  [Channel.Backoffice]:        [AccountCategory.A, AccountCategory.B, AccountCategory.C],
};

/**
 * Roles allowed to log in through each channel. A channel not listed here accepts any role.
 * The backoffice is the internal platform console: only GENERAL_ADMIN may enter.
 * The licenciador is for the administrators of the Cat B/C account (in the legacy only the
 * `licence-admin-users` could log in); the licensees' administrators are USERs of that account
 * (see LicenceSeatBusiness) and must not manage its seats.
 */
export const CHANNEL_ALLOWED_ROLES: Partial<Record<Channel, UserRole[]>> = {
  [Channel.Backoffice]:   [UserRole.GENERAL_ADMIN],
  [Channel.LicenceFront]: [UserRole.GENERAL_ADMIN, UserRole.ADMIN],
};
