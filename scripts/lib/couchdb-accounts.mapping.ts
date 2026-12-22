/**
 * Pure mapping of the legacy accounts, licences and users (fieldpartner-auth over CouchDB):
 *   licences (catalog)            → licence_types
 *   accounts                      → accounts (same id: the legacy `accountId` UUID)
 *   licences-use (`licenceId == accountId`) + accounts dates → licences (one per account)
 *   licence-users, licence-admin-users → users (linked by cognitoId; nothing is created in Cognito)
 *
 * Shapes (fieldpartner-auth `origin/master`, backoffice `origin/master`):
 *   accounts { accountId, denomination, country (AR…), currency (ARS…), category (A|B|C or the long
 *     label of the form), licenceType ('Licencia'|'Campo'|'Hectarea'), licence (= licences.id),
 *     amountLicencesAllowed, startDateLicence, endDateLicence (yyyy-MM-dd),
 *     status ('Activa'|'Inactiva'|'Suspendida'|'Cancelada'|'Active'…), licenceNumber?, isLicenceMultipleCountry }
 *   licences { id (typed by hand), description, licenceType, systemType, maximumUnitAllowed (number|string), allowedUsersCount? }
 *   licence-users { accountId, licenceId, cognitoId, email (as typed), username, rol ('ADM'|'USER'),
 *     isAdmin, isInternal, state ('Active'|'Inactive'|'Suspended'|'Cancelled'), language, currency, photoName }
 *   licence-admin-users { accountId, cognitoId, email, username, state, language (sometimes the country code) }
 */
import { AccountCategory, AccountStatus, CurrencyCode, LicenceStatus, UserRole, UserState } from '@prisma/client';
import { CouchDoc, currency, dayOf, norm, num, str, text } from './couchdb-common.mapping';

// ── Account ──────────────────────────────────────────────────────────────────

const ACCOUNT_STATUS: Record<string, AccountStatus> = {
  activa: AccountStatus.ACTIVE,
  activo: AccountStatus.ACTIVE,
  active: AccountStatus.ACTIVE,
  inactiva: AccountStatus.INACTIVE,
  inactivo: AccountStatus.INACTIVE,
  inactive: AccountStatus.INACTIVE,
  inact: AccountStatus.INACTIVE,
  suspendida: AccountStatus.SUSPENDED,
  suspendido: AccountStatus.SUSPENDED,
  suspended: AccountStatus.SUSPENDED,
  cancelada: AccountStatus.CANCELLED,
  cancelado: AccountStatus.CANCELLED,
  cancelled: AccountStatus.CANCELLED,
  canceled: AccountStatus.CANCELLED,
  pendiente: AccountStatus.PENDING,
  pending: AccountStatus.PENDING,
};

/** Unknown statuses become PENDING (cannot log in) and are reported. */
export function accountStatus(v: unknown): { status: AccountStatus; known: boolean } {
  const s = ACCOUNT_STATUS[norm(v)];
  return s ? { status: s, known: true } : { status: AccountStatus.PENDING, known: false };
}

/**
 * Category letter. The backoffice saved the long label of the form when nobody touched the field;
 * the legacy backend then took the non-A path, so it is imported as B and reported.
 */
export function accountCategory(v: unknown): { category: AccountCategory; known: boolean } {
  const s = str(v).toUpperCase();
  if (s === 'A' || s === 'B' || s === 'C') return { category: s as AccountCategory, known: true };
  return { category: AccountCategory.B, known: false };
}

/** Licence unit label of `licence_types`: C = Campo, L = Licencia, H = Hectárea. */
export function licenceLabel(licenceType: unknown): 'C' | 'L' | 'H' | null {
  const n = norm(licenceType);
  if (n.startsWith('camp')) return 'C';
  if (n.startsWith('hect')) return 'H';
  if (n.startsWith('lic')) return 'L';
  return null;
}

export interface CountryInfo {
  code: string;
  currency: string;
  language: string;
}

export interface AccountPlan {
  id: string;
  data: {
    category: AccountCategory;
    denomination: string;
    countryCode: string;
    currency: CurrencyCode;
    status: AccountStatus;
    licenceNumber: string | null;
    isLicenceMultipleCountry: boolean;
  };
  warnings: string[];
}

export function planAccount(doc: CouchDoc, countries: Map<string, CountryInfo>): AccountPlan | { skip: string } {
  const id = str(doc.accountId);
  if (!id) return { skip: `cuenta ${doc._id} sin accountId` };
  const warnings: string[] = [];
  const countryCode = str(doc.country).toUpperCase();
  const country = countries.get(countryCode);
  if (!country) warnings.push(`país "${str(doc.country)}" no está en countries`);
  const cur = currency(doc.currency) ?? currency(country?.currency);
  if (!cur) return { skip: `moneda "${str(doc.currency)}" no soportada (ARS, USD, BRL, CLP, EUR)` };
  if (!currency(doc.currency)) warnings.push(`moneda "${str(doc.currency)}" no soportada → ${cur} (la del país)`);
  const status = accountStatus(doc.status);
  if (!status.known) warnings.push(`estado "${str(doc.status)}" desconocido → PENDING (no entra hasta activarla)`);
  const category = accountCategory(doc.category);
  if (!category.known) warnings.push(`categoría "${str(doc.category)}" → B (el back viejo la trataba como no-A)`);
  return {
    id,
    data: {
      category: category.category,
      denomination: str(doc.denomination) || str(doc.accountReference) || id,
      countryCode: countryCode || 'AR',
      currency: cur,
      status: status.status,
      licenceNumber: text(doc.licenceNumber),
      isLicenceMultipleCountry: doc.isLicenceMultipleCountry === true,
    },
    warnings,
  };
}

// ── Licence ──────────────────────────────────────────────────────────────────

export interface LicencePlan {
  startDate: Date;
  endDate: Date;
  status: LicenceStatus;
  activeUsersAllowed: number;
  amountLicencesAllowed: number | null;
  countryCode: string | null;
  warnings: string[];
}

/**
 * The account's licence. Dates and status come from its own `licences-use` doc (`licenceId ==
 * accountId`, kept in sync by the legacy backend) or the account. The new login counts ACTIVE users
 * against `activeUsersAllowed`: it is raised to the users that are already active, so nobody who
 * could log in before is locked out by the import (reported).
 */
export function planLicence(
  account: CouchDoc,
  usage: CouchDoc | undefined,
  catalog: CouchDoc | undefined,
  activeUsers: number,
  today: Date,
): LicencePlan {
  const warnings: string[] = [];
  const src = usage ?? account;
  const start = dayOf(src.startDateLicence) ?? dayOf(account.startDateLicence);
  const end = dayOf(src.endDateLicence) ?? dayOf(account.endDateLicence);
  const startDate = start ?? today;
  let endDate = end ?? startDate;
  if (!start || !end) warnings.push('licencia sin fechas de vigencia → vence el día de inicio (cargarlas en el backoffice)');
  if (endDate < startDate) {
    warnings.push('licencia con fin anterior al inicio → fin = inicio');
    endDate = startDate;
  }

  const accountStatusValue = accountStatus(src.status ?? account.status).status;
  let status: LicenceStatus;
  if (accountStatusValue === AccountStatus.SUSPENDED) status = LicenceStatus.SUSPENDED;
  else if (accountStatusValue !== AccountStatus.ACTIVE) status = LicenceStatus.INACTIVE;
  else if (endDate < today) status = LicenceStatus.EXPIRED;
  else status = LicenceStatus.ACTIVE;

  const amount = num(src.amountLicencesAllowed) ?? num(account.amountLicencesAllowed) ?? num(catalog?.maximumUnitAllowed);
  const label = licenceLabel(account.licenceType ?? catalog?.licenceType);
  const declared = num(catalog?.allowedUsersCount) ?? (label === 'L' ? amount : null);
  let seats = declared ?? 0;
  if (seats < activeUsers) {
    if (declared !== null) warnings.push(`licencia para ${declared} usuarios con ${activeUsers} activos → se sube a ${activeUsers}`);
    seats = activeUsers;
  }
  if (seats < 1) seats = 1;
  return {
    startDate,
    endDate,
    status,
    activeUsersAllowed: Math.round(seats),
    amountLicencesAllowed: amount === null ? null : Math.round(amount),
    countryCode: text(account.country)?.toUpperCase() ?? null,
    warnings,
  };
}

/** The `licences-use` doc of the account itself (the seat docs of A097 have another licenceId). */
export const accountUsage = (usages: CouchDoc[], accountId: string) =>
  usages.find((u) => str(u.accountId) === accountId && str(u.licenceId) === accountId) ??
  usages.find((u) => str(u.accountId) === accountId && !text(u.assignedAdminId));

// ── Users ────────────────────────────────────────────────────────────────────

const USER_STATE: Record<string, UserState> = {
  active: UserState.ACTIVE,
  activo: UserState.ACTIVE,
  activa: UserState.ACTIVE,
  // Legacy "Inactive" is mostly "email not confirmed yet": PENDING keeps Cognito as the judge and the
  // first login activates it (and takes a seat). A user disabled on purpose must be deactivated again.
  inactive: UserState.PENDING,
  inactivo: UserState.PENDING,
  inactiva: UserState.PENDING,
  suspended: UserState.SUSPENDED,
  suspendido: UserState.SUSPENDED,
  cancelled: UserState.CANCELLED,
  canceled: UserState.CANCELLED,
  cancelado: UserState.CANCELLED,
  pending: UserState.PENDING,
};

export function userState(v: unknown): { state: UserState; known: boolean } {
  const s = USER_STATE[norm(v)];
  return s ? { state: s, known: true } : { state: UserState.PENDING, known: false };
}

/** isInternal (backoffice staff) → GENERAL_ADMIN; rol ADM or isAdmin → ADMIN; else USER. */
export function userRole(doc: CouchDoc, source: 'licence-users' | 'licence-admin-users'): UserRole {
  if (doc.isInternal === true) return UserRole.GENERAL_ADMIN;
  if (source === 'licence-admin-users') return UserRole.ADMIN;
  if (norm(doc.rol) === 'adm' || doc.isAdmin === true) return UserRole.ADMIN;
  return UserRole.USER;
}

export interface UserCandidate {
  source: 'licence-users' | 'licence-admin-users';
  doc: CouchDoc;
  accountId: string;
  cognitoId: string;
  email: string;
}

export interface UserPlan {
  cognitoId: string;
  accountId: string;
  data: {
    email: string;
    username: string;
    state: UserState;
    role: UserRole;
    language: string;
    isAdmin: boolean;
    isInternal: boolean;
    currency: CurrencyCode | null;
    photoName: string | null;
  };
  warnings: string[];
}

const rank = (c: UserCandidate) =>
  (userState(c.doc.state).state === UserState.ACTIVE ? 0 : 4) +
  (userRole(c.doc, c.source) === UserRole.USER ? 2 : 0) +
  (c.source === 'licence-users' ? 0 : 1);

/**
 * One user per cognitoId and per email (both unique in PostgreSQL, and a user belongs to one
 * licence). The legacy "associate user" flow copied the same person into several accounts: the
 * import keeps one — active first, then admin, then licence-users, then the lowest `_id` — and
 * reports the others. Users without cognitoId cannot log in and are left out.
 */
export function pickUsers(candidates: UserCandidate[]): { chosen: UserCandidate[]; dropped: { candidate: UserCandidate; why: string }[] } {
  const dropped: { candidate: UserCandidate; why: string }[] = [];
  const sorted = [...candidates].sort((a, b) => rank(a) - rank(b) || a.doc._id.localeCompare(b.doc._id));
  const byCognito = new Map<string, UserCandidate>();
  const byEmail = new Map<string, UserCandidate>();
  const chosen: UserCandidate[] = [];
  for (const c of sorted) {
    if (!c.cognitoId) {
      dropped.push({ candidate: c, why: 'sin cognitoId (no puede entrar; darlo de alta desde la app)' });
      continue;
    }
    if (!c.email) {
      dropped.push({ candidate: c, why: 'sin email' });
      continue;
    }
    const same = byCognito.get(c.cognitoId);
    if (same) {
      if (same.accountId !== c.accountId || same.source !== c.source) {
        dropped.push({ candidate: c, why: `ya se importa en la cuenta ${same.accountId} (${same.source}); un usuario pertenece a una sola cuenta` });
      }
      continue;
    }
    const sameEmail = byEmail.get(c.email);
    if (sameEmail) {
      dropped.push({ candidate: c, why: `email repetido con otro cognitoId (se queda el de la cuenta ${sameEmail.accountId})` });
      continue;
    }
    byCognito.set(c.cognitoId, c);
    byEmail.set(c.email, c);
    chosen.push(c);
  }
  return { chosen, dropped };
}

export function userCandidate(doc: CouchDoc, source: UserCandidate['source']): UserCandidate {
  return { source, doc, accountId: str(doc.accountId), cognitoId: str(doc.cognitoId), email: str(doc.email).toLowerCase() };
}

export function planUser(c: UserCandidate, country: CountryInfo | undefined, accountCurrency: CurrencyCode): UserPlan {
  const warnings: string[] = [];
  const doc = c.doc;
  if (str(doc.email) !== c.email) warnings.push(`email "${str(doc.email)}" se guarda en minúsculas`);
  const state = userState(doc.state);
  if (!state.known) warnings.push(`estado "${str(doc.state)}" desconocido → PENDING`);
  // licence-admin-users created with the account stored the country code as language.
  let language = norm(doc.language);
  if (!['es', 'pt', 'en'].includes(language)) {
    const fallback = country?.language || 'es';
    if (language) warnings.push(`idioma "${str(doc.language)}" → ${fallback}`);
    language = fallback;
  }
  const role = userRole(doc, c.source);
  if (doc.isAdmin === true && role === UserRole.USER) warnings.push('isAdmin sin rol ADM → USER');
  return {
    cognitoId: c.cognitoId,
    accountId: c.accountId,
    data: {
      email: c.email,
      username: str(doc.username) || c.email.split('@')[0],
      state: state.state,
      role,
      language,
      isAdmin: role !== UserRole.USER,
      isInternal: doc.isInternal === true,
      currency: currency(doc.currency) ?? accountCurrency,
      photoName: text(doc.photoName),
    },
    warnings,
  };
}

// ── Licence types (catalog) ──────────────────────────────────────────────────

export interface LicenceTypePlan {
  legacyId: string;
  data: { label: string; description: string | null; maximumUnitAllowed: number | null; allowedUsersCount: number | null };
  systemLabel: string | null;
}

/** `licences` catalog → licence_types (label from licenceType; the old form saved numbers as text). */
export function planLicenceType(doc: CouchDoc): LicenceTypePlan | { skip: string } {
  const legacyId = str(doc.id) || doc._id;
  const label = licenceLabel(doc.licenceType);
  if (!label) return { skip: `licencia ${legacyId}: tipo "${str(doc.licenceType)}" desconocido` };
  const max = num(doc.maximumUnitAllowed);
  const users = num(doc.allowedUsersCount);
  return {
    legacyId,
    data: {
      label,
      description: text(doc.description) ?? legacyId,
      maximumUnitAllowed: max === null ? null : Math.round(max),
      allowedUsersCount: users === null ? null : Math.round(users),
    },
    systemLabel: text(doc.systemType),
  };
}
