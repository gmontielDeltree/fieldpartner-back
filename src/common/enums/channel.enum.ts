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
 * The licenciador accepts every role of a Cat B/C account (KAN-60: all the users of a cooperative
 * use it; only its ADMIN writes). The one exception is not a role: the administrator of a seat
 * of `/licence-seats` is a USER of that account and stays out (AuthBusiness.loginUserAllowedIn).
 */
export const CHANNEL_ALLOWED_ROLES: Partial<Record<Channel, UserRole[]>> = {
  [Channel.Backoffice]: [UserRole.GENERAL_ADMIN],
};
