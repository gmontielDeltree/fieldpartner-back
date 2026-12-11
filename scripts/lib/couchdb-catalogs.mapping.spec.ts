import { EntityType, FuelType, Labor } from '@prisma/client';
import {
  contractLines,
  entityCategories,
  inputTypeCode,
  laborList,
  planCompany,
  planDeposit,
  planSocialEntity,
  planSupply,
  planVehicle,
  realTaxCode,
  unitLabel,
} from './couchdb-catalogs.mapping';

const pgCategories = [
  { code: 'CONTRACTOR', descriptionES: 'Contratista', descriptionPT: 'Prestador de serviços', descriptionEN: 'Contractor' },
  { code: 'AGRONOMIST', descriptionES: 'Ingeniero agrónomo', descriptionPT: 'Engenheiro agrônomo', descriptionEN: 'Agronomist' },
];

describe('CouchDB import: account catalogs', () => {
  it('deposit: storage flags, locations without repeats, fake coordinates dropped', () => {
    const p = planDeposit({ _id: 'd', description: 'Galpón', silo: true, siloBag: 'X', locations: ['General', 'General', ' Fondo '], geolocation: { lat: -34, lng: -35 }, country: 'ar' });
    expect(p.data).toMatchObject({ description: 'Galpón', hasSilo: true, hasSiloBag: true, hasHopper: false, lat: null, lng: null, countryCode: 'AR' });
    expect(p.locations).toEqual(['General', 'Fondo']);
    expect(planDeposit({ _id: 'q', description: 'Rápido', geolocation: { lat: 0, lng: 0 }, locations: [] }).data.lat).toBeNull();
  });

  describe('supplies', () => {
    it('type from the translated label (ES / PT / EN)', () => {
      expect(inputTypeCode('Semillas').code).toBe('SEED');
      expect(inputTypeCode('Sementes').code).toBe('SEED');
      expect(inputTypeCode('Fertilizers').code).toBe('FERTILIZER');
      expect(inputTypeCode('Combustível').code).toBe('FUEL');
      expect(inputTypeCode('Fitosanitarios')).toEqual({ code: null, generic: true });
    });
    it('unit labels to the Spanish uppercase one; unknown kept', () => {
      expect(unitLabel('Litros')).toBe('LITROS');
      expect(unitLabel('Quilograma')).toBe('KILOGRAMO');
      expect(unitLabel('Bags')).toBe('BOLSAS');
      expect(unitLabel('Bidón 20 l')).toBe('Bidón 20 l');
      expect(unitLabel('')).toBeNull();
    });
    it('labors in Spanish to the enum', () => expect(laborList(['Siembra', 'Cosecha', 'raro'])).toEqual([Labor.SOWING, Labor.HARVEST]));
    it('doses saved as strings become numbers; Lit-era marca_comercial as name', () => {
      const w: string[] = [];
      const p = planSupply({ _id: 's', type: 'Fitosanitarios', name: '', marca_comercial: 'Glifo', recommendedDose: '2,5', documentFile: 'supply_1.pdf' }, w);
      expect(p.data).toMatchObject({ name: 'Glifo', recommendedDose: 2.5, documentFile: 'supply_1.pdf', documentFileName: 'supply_1.pdf' });
      expect(w.join()).toContain('Fitosanitarios');
    });
  });

  describe('third parties', () => {
    const couchCategories = new Map([
      ['cat-1', { _id: 'cat-1', idCategory: 'CONTRACTOR', description: 'Contratista' }],
      ['cat-2', { _id: 'cat-2', idCategory: 'PROVEEDOR', description: 'Proveedor' }],
    ]);
    it('category _ids, names, hard-coded ids and the old single idCategory', () => {
      expect(entityCategories({ _id: 'e', categorias: ['cat-1'] }, couchCategories, pgCategories).codes).toEqual(['CONTRACTOR']);
      expect(entityCategories({ _id: 'e', categorias: ['Ingeniero Agronomo'] }, couchCategories, pgCategories).codes).toEqual(['AGRONOMIST']);
      expect(entityCategories({ _id: 'e', categorias: ['55ff1ae2-aaaa'] }, couchCategories, pgCategories).codes).toEqual(['AGRONOMIST']);
      expect(entityCategories({ _id: 'e', idCategory: 'cat-1' }, couchCategories, pgCategories).codes).toEqual(['CONTRACTOR']);
      expect(entityCategories({ _id: 'e', tipoEntidad: 'Contratista' }, couchCategories, pgCategories).codes).toEqual(['CONTRACTOR']);
    });
    it('categories the catalog does not have are dropped and reported', () => {
      expect(entityCategories({ _id: 'e', categorias: ['cat-2', 'cat-1'] }, couchCategories, pgCategories)).toEqual({ codes: ['CONTRACTOR'], unknown: ['Proveedor'] });
    });
    it('person and company shapes', () => {
      expect(planSocialEntity({ _id: 'p', tipoEntidad: 'fisica', nombreCompleto: 'Juan Pérez', documento: '20 123', esEmpleado: true, provincia: 'BA' }).data).toMatchObject({
        entityType: EntityType.PHYSICAL, fullName: 'Juan Pérez', document: '20123', isEmployee: true, province: 'BA',
      });
      expect(planSocialEntity({ _id: 'c', tipoEntidad: 'juridica', razonSocial: 'Agro SA', cuit: '30-1', province: 'Córdoba', logoBusiness: { originalName: 'a', uniqueName: 'b' } }).data).toMatchObject({
        entityType: EntityType.LEGAL, businessName: 'Agro SA', taxCode: '30-1', province: 'Córdoba', logoFile: { originalName: 'a', uniqueName: 'b' },
      });
    });
  });

  it('vehicle: misspelled legacy fields, numbers as text, Spanish fuel, maintenances', () => {
    const w: string[] = [];
    const p = planVehicle({
      _id: 'v', vehicleType: 'Camión', patent: 'ab 123 cd', tara: '8.500', fuelType: 'Nafta', insurence: 'La Segunda', insurenceDueDate: '2027-01-31',
      technialSpecifications: [{ name: 'Ejes', description: '3' }, { name: '' }],
      maintenances: [{ id: 'm', fechaCreado: '2026-05-01', kilometros: '120000', descripcion: 'Service', realizado: true }],
      photoVehicle: { originalName: 'f.jpg', uniqueName: 'photo_1.jpg' },
    }, w);
    expect(p.data).toMatchObject({ patent: 'AB123CD', tara: 8500, fuelType: FuelType.GASOLINE, insurer: 'La Segunda', photoFile: { uniqueName: 'photo_1.jpg' } });
    expect(p.data.insuranceDueDate?.toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(p.specifications).toEqual([{ name: 'Ejes', description: '3' }]);
    expect(p.maintenances[0]).toMatchObject({ km: 120000, description: 'Service', done: true });
    expect(planVehicle({ _id: 'x', fuelType: 'Hidrógeno' }, w).data.fuelType).toBeNull();
    expect(w.join()).toContain('Hidrógeno');
  });

  it('company: the backoffice placeholder "CUIT" is not a CUIT; logo as string or object', () => {
    expect(realTaxCode('CUIT')).toBeNull();
    expect(realTaxCode(' 30-71234567-8 ')).toBe('30-71234567-8');
    expect(planCompany({ _id: 'c', companyId: 'k', name: 'Admin', fantasyName: '', socialReason: 'Agro SA', companyLogo: { originalName: 'a', uniqueName: 'logo.png' } })).toMatchObject({
      key: 'k', data: { fantasyName: 'Admin', socialReason: 'Agro SA', companyLogo: 'logo.png' },
    });
  });

  describe('corporate contract lines (API: once per company, > 0, up to 100 %)', () => {
    it('repeats add up and zeros are dropped', () => {
      const { lines, problem } = contractLines([
        { _id: '1', companyId: 'a', percentageOfParticipation: 30 },
        { _id: '2', companyId: 'a', percentageOfParticipation: '20' },
        { _id: '3', companyId: 'b', percentageOfParticipation: 0 },
      ]);
      expect(problem).toBeNull();
      expect(lines).toEqual([{ companyKey: 'a', percentage: 50, activity: null }]);
    });
    it('over 100 % → no companies, reported with the legacy percentages', () => {
      const { lines, problem } = contractLines([
        { _id: '1', companyId: 'a', percentageOfParticipation: 70 },
        { _id: '2', companyId: 'b', participationPercentage: 50 },
      ]);
      expect(lines).toEqual([]);
      expect(problem).toContain('120 %');
    });
  });
});
