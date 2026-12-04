import { Transform } from 'class-transformer';

/**
 * Emails are stored, sent to Cognito and looked up trimmed and in lower case: the login searches
 * the user that way, so an email saved with capitals could never log in.
 */
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** DTO decorator: trims and lower-cases an email before it is validated. */
export const NormalizeEmail = (): PropertyDecorator =>
  Transform(({ value }) => (typeof value === 'string' ? normalizeEmail(value) : value));
