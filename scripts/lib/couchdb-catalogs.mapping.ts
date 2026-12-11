/**
 * Pure mapping of the account catalogs of the legacy front (fieldpartner_frontend over CouchDB).
 * Every function takes one legacy document and returns the PostgreSQL data plus warnings; the
 * script does the lookups and the writes. Shapes from the code that writes them (neworigin/master):
 *
 *   deposits         { accountId, description, owner (name), isVirtual, isNegative, deposit, siloBag, silo,
 *                      hopper, siloBagId, taxId, address, zipCode, locality, province, country,
 *                      geolocation {lat,lng}, locations: string[], status 'Activo'|'Inactivo' }
 *   supplies         { accountId?, isDefault, countryId, type (TRANSLATED label), name, description, brand,
 *                      unitMeasurement (TRANSLATED label), cropId, labors[], doses as strings, stockByLot,
 *                      documentFile, documentFileName, senasaId, activePrincipal, … }
 *   social-entities  { accountId, tipoEntidad 'fisica'|'juridica'|'Contratista', nombreCompleto, documento,
 *                      razonSocial, cuit, categorias: string[] (category _ids, or names), idCategory?, … }
 *   labors-services  { accountId, service, description }
 *   vehicles         { accountId, vehicleType (name), make, model, patent, tara/net/gross (number|string),
 *                      fuelType 'Diesel'|'Nafta'|'Alcohol'|'Electrico', insurence…, maintenances[],
 *                      technialSpecifications[], photoVehicle, documentVehicleFile, insurencePolicyFile }
 *   costs-expenses   { costCode, costCenter, description }  — NO accountId: global in CouchDB, per account now
 *   origins-destinations { accountId, name, geolocation, procedencia, destino }
 *   companies        { accountId, companyId, name, fantasyName, socialReason, trybutaryCode, companyLogo (string |
 *                      {originalName, uniqueName}), fiscalSituation, email, phone, address, … }
 *   corporate-contract { accountId, idContract, description, status 'Activo'|'Inactivo', campaignId }
 *   companies-by-contract { contractId (= idContract), companyId, percentageOfParticipation, activity } — no accountId
 *   productive-units { accountId, idProductiveUnit, units (name), description }
 *   fields-by-product-unit { productiveUnitId (= idProductiveUnit), fieldId (= field `uuid`) } — no accountId
 */
import { EntityType, FuelType, Labor } from '@prisma/client';
import { bool, CouchDoc, dayOf, fileRef, first, norm, num, str, text } from './couchdb-common.mapping';

type Warn = string[];

// ── Deposits ─────────────────────────────────────────────────────────────────

export function planDeposit(doc: CouchDoc) {
  const geo = (doc.geolocation ?? {}) as Record<string, unknown>;
  let lat = num(geo.lat ?? doc.lat);
  let lng = num(geo.lng ?? doc.lng);
  // {0,0} (quick create) and the form default {-34,-35} are not real places.
  if ((lat === 0 && lng === 0) || (lat === -34 && lng === -35)) lat = lng = null;
  const locations = [...new Set((Array.isArray(doc.locations) ? doc.locations : []).map(str).filter(Boolean))];
  return {
    data: {
      description: str(doc.description) || str(doc.name) || 'Depósito sin nombre',
      owner: text(doc.owner),
      isVirtual: bool(doc.isVirtual),
      isNegative: bool(doc.isNegative),
      lat,
      lng,
      address: text(doc.address),
      zipCode: text(doc.zipCode),
      locality: text(doc.locality),
      province: text(doc.province),
      countryCode: text(doc.country)?.toUpperCase() ?? null,
      hasSiloBag: bool(doc.siloBag ?? doc.hasSiloBag),
      hasHopper: bool(doc.hopper ?? doc.hasHopper),
      hasSilo: bool(doc.silo ?? doc.hasSilo),
      hasDeposit: bool(doc.deposit ?? doc.hasDeposit),
      taxId: text(doc.taxId),
      siloBagId: text(doc.siloBagId),
      status: text(doc.status),
    },
    locations,
  };
}

// ── Supplies (inputs) ────────────────────────────────────────────────────────

const INPUT_TYPES: [string[], string | null][] = [
  [['semillas', 'semilla', 'sementes', 'semente', 'seeds', 'seed'], 'SEED'],
  [['fertilizantes', 'fertilizante', 'fertilizers', 'fertilizer'], 'FERTILIZER'],
  [['herbicidas', 'herbicida', 'herbicides', 'herbicide'], 'HERBICIDE'],
  [['insecticidas', 'insecticida', 'inseticidas', 'insecticides'], 'INSECTICIDE'],
  [['fungicidas', 'fungicida', 'fungicides'], 'FUNGICIDE'],
  [['adyuvantes', 'adyuvante', 'adjuvantes', 'adjuvants'], 'ADJUVANT'],
  [['inoculantes', 'inoculante', 'inoculants'], 'INOCULANT'],
  [['curasemillas', 'seed treatment'], 'SEED_TREATMENT'],
  [['repuestos', 'pecas de reposicao', 'spare parts'], 'SPARE_PARTS'],
  [['materiales', 'materiais', 'materials'], 'MATERIALS'],
  [['combustible', 'combustivel', 'fuel'], 'FUEL'],
  [['varios', 'varios', 'diversos', 'various', 'miscellaneous'], 'MISCELLANEOUS'],
];

/**
 * Input type code out of the translated label the front saved. "Fitosanitarios" has no code in the
 * catalog (only herbicide / insecticide / fungicide): it comes in without type and is reported.
 */
export function inputTypeCode(label: unknown): { code: string | null; generic: boolean } {
  const n = norm(label);
  if (!n) return { code: null, generic: false };
  for (const [labels, code] of INPUT_TYPES) if (labels.includes(n)) return { code, generic: false };
  return { code: null, generic: true };
}

const UNITS: Record<string, string> = {
  kilogramo: 'KILOGRAMO', kilogramos: 'KILOGRAMO', quilograma: 'KILOGRAMO', kilogram: 'KILOGRAMO', kg: 'KILOGRAMO',
  litros: 'LITROS', litro: 'LITROS', liters: 'LITROS', liter: 'LITROS', lt: 'LITROS', l: 'LITROS',
  tonelada: 'TONELADA', toneladas: 'TONELADA', ton: 'TONELADA', tn: 'TONELADA', t: 'TONELADA',
  unidad: 'UNIDAD', unidade: 'UNIDAD', unit: 'UNIDAD', unidades: 'UNIDAD',
  gramo: 'GRAMO', grama: 'GRAMO', gram: 'GRAMO', g: 'GRAMO',
  bolsas: 'BOLSAS', bolsa: 'BOLSAS', sacolas: 'BOLSAS', bags: 'BOLSAS',
  quintal: 'QUINTAL', quintales: 'QUINTAL', qq: 'QUINTAL',
  semillas: 'SEMILLAS', sementes: 'SEMILLAS', seeds: 'SEMILLAS',
};

/** Unit labels in the three languages → the Spanish uppercase label (unknown ones kept as typed). */
export const unitLabel = (v: unknown): string | null => (text(v) ? UNITS[norm(v)] ?? str(v) : null);

const LABORS: Record<string, Labor> = {
  preparado: Labor.PREPARATION, preparacion: Labor.PREPARATION, preparation: Labor.PREPARATION, preparo: Labor.PREPARATION,
  siembra: Labor.SOWING, sowing: Labor.SOWING, plantio: Labor.SOWING, semeadura: Labor.SOWING,
  aplicacion: Labor.APPLICATION, application: Labor.APPLICATION, aplicacao: Labor.APPLICATION,
  arrancado: Labor.UPROOTING, uprooting: Labor.UPROOTING, arranquio: Labor.UPROOTING,
  cosecha: Labor.HARVEST, harvest: Labor.HARVEST, colheita: Labor.HARVEST,
};

export const laborList = (v: unknown): Labor[] =>
  [...new Set((Array.isArray(v) ? v : []).map((l) => LABORS[norm(l)]).filter((l): l is Labor => Boolean(l)))];

export function planSupply(doc: CouchDoc, warnings: Warn) {
  const type = inputTypeCode(doc.type);
  if (type.generic) warnings.push(`tipo "${str(doc.type)}" sin equivalente en input_types → sin tipo`);
  const doc0 = text(doc.documentFile);
  return {
    typeCode: type.code,
    cropRef: text(doc.cropId),
    countryCode: text(doc.countryId)?.toUpperCase() ?? null,
    data: {
      name: str(doc.name) || str(doc.marca_comercial) || 'Insumo sin nombre',
      description: text(doc.description),
      brand: text(doc.brand),
      barCode: text(doc.barCode),
      unitMeasurement: unitLabel(doc.unitMeasurement ?? doc.unidad),
      stockByLot: bool(doc.stockByLot),
      activePrincipal: text(doc.activePrincipal),
      mermaVolatile: num(doc.mermaVolatile),
      minimumDose: num(doc.minimumDose),
      maximumDose: num(doc.maximumDose),
      recommendedDose: num(doc.recommendedDose),
      replenishmentPoint: num(doc.replenishmentPoint),
      labors: laborList(doc.labors),
      isDefault: bool(doc.isDefault),
      toxicityClass: text(doc.toxicityClass),
      formulationDenomination: text(doc.formulationDenomination),
      senasaId: text(doc.senasaId),
      documentFile: doc0,
      documentFileName: text(doc.documentFileName) ?? doc0,
    },
  };
}

// ── Third parties (social entities) ──────────────────────────────────────────

/** Hard-coded category ids of the old front (ContractorRepository). */
const KNOWN_CATEGORY_IDS: Record<string, string> = {
  '55ff1ae2': 'AGRONOMIST',
  '8456b733': 'CONTRACTOR',
  '1098d6cb': 'CONTRACTOR',
};
const CATEGORY_NAMES: Record<string, string> = {
  contratista: 'CONTRACTOR', contractor: 'CONTRACTOR', 'prestador de servicos': 'CONTRACTOR',
  'ingeniero agronomo': 'AGRONOMIST', 'ingeniero agrónomo': 'AGRONOMIST', agronomo: 'AGRONOMIST', agronomist: 'AGRONOMIST',
  'engenheiro agronomo': 'AGRONOMIST',
};

/**
 * EntityCategory codes of a third party. Legacy `categorias` hold the `_id` of a `categories` doc
 * (whose `idCategory` is the code), a name, or one of the hard-coded ids; old docs have a single
 * `idCategory`. Codes the catalog does not have are dropped (the API rejects them) and reported.
 */
export function entityCategories(
  doc: CouchDoc,
  couchCategories: Map<string, CouchDoc>,
  pgCategories: { code: string; descriptionES: string; descriptionPT: string; descriptionEN: string }[],
): { codes: string[]; unknown: string[] } {
  const raw = [...(Array.isArray(doc.categorias) ? doc.categorias : []), ...(Array.isArray(doc.categories) ? doc.categories : []), doc.idCategory]
    .map((v) => (v && typeof v === 'object' ? str((v as CouchDoc)._id) || str((v as CouchDoc).idCategory) : str(v)))
    .filter(Boolean);
  if (str(doc.tipoEntidad).toLowerCase() === 'contratista') raw.push('Contratista');
  const codes = new Set<string>();
  const unknown: string[] = [];
  const byCode = new Map(pgCategories.map((c) => [c.code.toUpperCase(), c.code]));
  const byDescription = (n: string) =>
    pgCategories.find((c) => [c.descriptionES, c.descriptionPT, c.descriptionEN].some((d) => norm(d) === n))?.code;
  for (const value of raw) {
    const couch = couchCategories.get(value);
    const candidates = [
      couch && str(couch.idCategory),
      couch && byDescription(norm(couch.description)),
      KNOWN_CATEGORY_IDS[value.slice(0, 8)],
      CATEGORY_NAMES[norm(value)],
      byDescription(norm(value)),
      value,
    ].filter((c): c is string => Boolean(c));
    const code = candidates.map((c) => byCode.get(c.toUpperCase())).find(Boolean);
    if (code) codes.add(code);
    else unknown.push(couch ? str(couch.description) || value : value);
  }
  return { codes: [...codes], unknown: [...new Set(unknown)] };
}

export function planSocialEntity(doc: CouchDoc) {
  const kind = norm(doc.tipoEntidad ?? doc.entityType);
  const entityType = kind === 'fisica' || kind === 'physical' ? EntityType.PHYSICAL : kind === 'juridica' || kind === 'legal' ? EntityType.LEGAL : null;
  const taxCode = text(doc.cuit ?? doc.taxCode)?.replace(/\s/g, '') ?? null;
  const document = text(doc.documento ?? doc.document)?.replace(/\s/g, '') ?? null;
  return {
    data: {
      entityType,
      fullName: text(first(doc.nombreCompleto, doc.fullName, entityType !== EntityType.LEGAL ? doc.nombre ?? doc.name : null)),
      businessName: text(first(doc.razonSocial, doc.businessName, entityType === EntityType.LEGAL ? doc.nombre ?? doc.name : null)),
      document,
      taxCode,
      phone: text(doc.telefono ?? doc.phone),
      email: text(doc.email),
      taxSituation: text(doc.taxSituation),
      mainContact: text(doc.contactoPrincipal),
      secondaryContact: text(doc.contactoSecundario),
      nameMainContact: text(doc.nameMainContact),
      secondaryContactName: text(doc.nameSecundaryContact),
      website: text(doc.sitioWeb ?? doc.website),
      address: text(doc.domicilio ?? doc.address),
      locality: text(doc.localidad ?? doc.locality),
      zipCode: text(first(doc.cp, doc.zipCode)),
      province: text(first(doc.provincia, doc.province)),
      countryCode: text(doc.pais ?? doc.countryCode)?.toUpperCase() ?? null,
      isActive: doc.estado === false ? false : true,
      isEmployee: bool(doc.esEmpleado ?? doc.isEmployee),
      fileNumber: text(doc.legajo),
      licenseNumber: text(doc.matricula),
      logoFile: fileRef(doc.logoBusiness ?? doc.logoFile),
    },
  };
}

/** Display name of a third party (the API needs fullName or businessName). */
export const entityName = (d: { fullName: string | null; businessName: string | null }) => d.fullName ?? d.businessName;

// ── Vehicles ─────────────────────────────────────────────────────────────────

const FUEL: Record<string, FuelType> = {
  diesel: FuelType.DIESEL, gasoil: FuelType.DIESEL, nafta: FuelType.GASOLINE, gasolina: FuelType.GASOLINE, gasoline: FuelType.GASOLINE,
  alcohol: FuelType.ALCOHOL, alcool: FuelType.ALCOHOL, etanol: FuelType.ALCOHOL, electrico: FuelType.ELECTRIC, eletrico: FuelType.ELECTRIC, electric: FuelType.ELECTRIC,
};

export function planVehicle(doc: CouchDoc, warnings: Warn) {
  const fuel = text(doc.fuelType);
  const fuelType = fuel ? FUEL[norm(fuel)] ?? null : null;
  if (fuel && !fuelType) warnings.push(`combustible "${fuel}" desconocido → vacío`);
  const maintenances = (Array.isArray(doc.maintenances) ? doc.maintenances : []).map((m: Record<string, unknown>) => ({
    date: dayOf(m.fechaCreado ?? m.date),
    km: num(m.kilometros ?? m.km),
    description: text(m.descripcion ?? m.description),
    observation: text(m.observacion ?? m.observation),
    nextMaintenanceDate: dayOf(m.fechaProximoMantenimiento ?? m.nextMaintenanceDate),
    done: bool(m.realizado ?? m.done),
  }));
  const specifications = (Array.isArray(doc.technialSpecifications ?? doc.technicalSpecifications) ? (doc.technialSpecifications ?? doc.technicalSpecifications) as Record<string, unknown>[] : [])
    .filter((s) => text(s?.name))
    .map((s) => ({ name: str(s.name), description: text(s.description) }));
  const json = (v: unknown) => fileRef(v) ?? undefined;
  return {
    data: {
      vehicleType: text(doc.vehicleType ?? (doc.tipo_vehiculo as CouchDoc | undefined)?.nombre),
      make: text(doc.make ?? doc.marca),
      model: text(doc.model ?? doc.modelo),
      modelYear: text(doc.modelYear ?? doc.anio),
      patent: text(doc.patent ?? doc.placa ?? doc.matricula)?.toUpperCase().replace(/\s/g, '') ?? null,
      tara: num(doc.tara),
      net: num(doc.net),
      gross: num(doc.gross),
      chassisNumber: text(doc.chassisNumber),
      fuelType,
      fuelCapacity: num(doc.fuelCapacity),
      connectivity: text(doc.connectivity),
      owner: text(doc.owner),
      lastMaintenance: dayOf(doc.lastMaintenance),
      insurer: text(doc.insurence ?? doc.insurer),
      coverageType: text(doc.coverageType),
      policyNumber: text(doc.policyNumber),
      insuranceStartDate: dayOf(doc.insurenceStartDate ?? doc.insuranceStartDate),
      insuranceDueDate: dayOf(doc.insurenceDueDate ?? doc.insuranceDueDate),
      location: text(doc.location),
      insurancePolicyFile: json(doc.insurencePolicyFile ?? doc.insurancePolicyFile),
      photoFile: json(doc.photoVehicle ?? doc.photoFile),
      documentFile: json(doc.documentVehicleFile ?? doc.documentFile),
    },
    maintenances,
    specifications,
  };
}

// ── Small catalogs ───────────────────────────────────────────────────────────

export const planLaborService = (doc: CouchDoc) => ({
  service: str(doc.service) || str(doc.name) || 'Servicio sin nombre',
  description: text(doc.description),
});

export const planCostExpense = (doc: CouchDoc) => ({
  costCode: str(doc.costCode),
  costCenter: str(doc.costCenter),
  description: str(doc.description),
});

export function planOriginDestination(doc: CouchDoc) {
  const geo = (doc.geolocation ?? {}) as Record<string, unknown>;
  return {
    name: str(doc.name) || 'Sin nombre',
    lat: num(geo.lat),
    lng: num(geo.lng),
    isOrigin: bool(doc.procedencia ?? doc.isOrigin),
    isDestination: bool(doc.destino ?? doc.isDestination),
  };
}

// ── Companies and corporate contracts ────────────────────────────────────────

/** A CUIT the backoffice left as its placeholder ("CUIT") or empty is not a CUIT. */
export const realTaxCode = (v: unknown): string | null => {
  const s = str(v).replace(/\s/g, '');
  return s && !['cuit', 'cnpj', 'ruc', 'rut', '-'].includes(s.toLowerCase()) ? s : null;
};

export function planCompany(doc: CouchDoc) {
  const logo = doc.companyLogo;
  return {
    key: str(doc.companyId) || doc._id,
    taxCode: realTaxCode(doc.trybutaryCode ?? doc.tributaryCode),
    data: {
      fantasyName: str(doc.fantasyName) || str(doc.name) || str(doc.socialReason) || 'Sociedad sin nombre',
      socialReason: str(doc.socialReason) || str(doc.fantasyName) || str(doc.name) || 'Sociedad sin nombre',
      fiscalSituation: text(doc.fiscalSituation),
      email: text(doc.email),
      phone: text(doc.phone),
      address: text(doc.address),
      locality: text(doc.locality),
      province: text(doc.province),
      zipCode: text(doc.zipCode),
      countryCode: text(doc.country)?.toUpperCase() ?? null,
      website: text(doc.website),
      secondaryContact: text(doc.secondaryContact),
      observation: text(doc.observation),
      companyLogo: typeof logo === 'string' ? text(logo) : fileRef(logo)?.uniqueName ?? null,
    },
  };
}

export interface ContractLine {
  companyKey: string;
  percentage: number;
  activity: string | null;
}

/**
 * Companies of a corporate contract with the API rules: each company once (repeats add up), more
 * than 0 %, and in total up to 100 %. A contract that goes over 100 % comes in WITHOUT companies
 * (to be re-entered) and is reported with the legacy percentages.
 */
export function contractLines(rows: CouchDoc[]): { lines: ContractLine[]; problem: string | null } {
  const byCompany = new Map<string, ContractLine>();
  for (const r of rows) {
    const companyKey = str(r.companyId);
    const percentage = num(r.percentageOfParticipation ?? r.participationPercentage) ?? 0;
    if (!companyKey || percentage <= 0) continue;
    const prev = byCompany.get(companyKey);
    byCompany.set(companyKey, { companyKey, percentage: (prev?.percentage ?? 0) + percentage, activity: prev?.activity ?? text(r.activity) });
  }
  const lines = [...byCompany.values()];
  const sum = lines.reduce((s, l) => s + l.percentage, 0);
  if (sum > 100 + 1e-9) {
    return { lines: [], problem: `participaciones suman ${sum} % (${lines.map((l) => `${l.percentage} %`).join(' + ')}) → sin sociedades` };
  }
  return { lines, problem: null };
}

export const contractActive = (v: unknown) => ['activo', 'activa', 'active', 'true'].includes(norm(v));
