import { ActivityStatus, ActivityType } from '@prisma/client';
import {
  activityDate,
  activityType,
  campaignRef,
  cycleValuation,
  CycleSlot,
  decideStatus,
  executionsByActivity,
  harvestData,
  legacyState,
  lotRef,
  pickCycleFor,
  Refs,
  serviceLines,
  supplyLines,
  vehicleLines,
} from './couchdb-activities.mapping';
import { refId } from './couchdb-common.mapping';

/** Refs that know the ids in the sets (the importer resolves stableIds the same way). */
const known = (ids: string[]) => (ref: unknown) => {
  const id = refId(ref);
  return id && ids.includes(id) ? `pg-${id}` : null;
};
const refs: Refs = {
  input: known(['ins-1', 'ins-2']),
  deposit: known(['dep-1']),
  entity: known(['ent-1']),
  laborService: known(['srv-1']),
  vehicle: known(['veh-1']),
};

const labor = (extra: Record<string, unknown> = {}) => ({
  _id: 'actividad:2026-10-01:u1',
  uuid: 'u1',
  tipo: 'siembra',
  estado: 'pendiente',
  lote_uuid: 'lot-1',
  detalles: { fecha_ejecucion_tentativa: '2026-10-01T03:00:00.000Z', hectareas: 10 },
  ...extra,
});
const execution = (id: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  actividad_uuid: 'u1',
  estado: 'completada',
  detalles: { fecha_ejecucion: '2026-10-05T12:00:00.000Z', dosis: [{ insumo: { _id: 'ins-1' }, dosificacion: 1, deposito: { _id: 'dep-1' } }] },
  ...extra,
});

describe('CouchDB import: labors', () => {
  it('types in ES / EN / PT; notes and soil analyses belong to other modules', () => {
    expect(activityType('siembra')).toBe(ActivityType.SOWING);
    expect(activityType('harvesting')).toBe(ActivityType.HARVEST);
    expect(activityType('Aplicação')).toBe(ActivityType.APPLICATION);
    expect(activityType('preparado')).toBe(ActivityType.PREPARATION);
    expect(activityType('nota')).toBe('FIELD_NOTE');
    expect(activityType('analisis_suelo')).toBe('SOIL_ANALYSIS');
    expect(activityType('???')).toBeNull();
  });

  it('legacy states, Lit-era numbers included', () => {
    expect(legacyState(1)).toBe('done');
    expect(legacyState(0)).toBe('pending');
    expect(legacyState('completada')).toBe('done');
    expect(legacyState('en_proceso')).toBe('pending');
    expect(legacyState(undefined)).toBe('pending');
    expect(legacyState('planificada')).toBe('planned');
    expect(legacyState('rara')).toBe('unknown');
  });

  describe('decideStatus (state of an imported labor)', () => {
    it('1. with an ejecucion doc → EXECUTED, even if the labor still says pendiente (pre-2025-11)', () => {
      const d = decideStatus(labor(), [execution('ejecucion:2026-10-01:x')]);
      expect(d.status).toBe(ActivityStatus.EXECUTED);
      expect(d.execution?.synthesized).toBe(false);
      expect(d.warnings.join()).toContain('tiene ejecución');
    });
    it('1. several executions (not idempotent before 2026-05) → the latest full one, reported', () => {
      const older = execution('ejecucion:a', { detalles: { fecha_ejecucion: '2026-01-01', dosis: [] } });
      const newer = execution('ejecucion:b');
      const stub = { _id: 'ejecucion:2026-12-01T00:00:00Z:u1', actividad_uuid: 'u1', estado: 'ejecutada', detalles: { fecha_ejecucion: '2026-12-01' } };
      const d = decideStatus(labor({ estado: 'completada' }), [older, stub, newer]);
      expect(d.execution?.source._id).toBe('ejecucion:b');
      expect(d.warnings.join()).toContain('3 ejecuciones');
    });
    it('1. only a "confirm execution" stub → EXECUTED with the labor\'s own lines', () => {
      const stub = { _id: 'ejecucion:s', actividad_uuid: 'u1', estado: 'ejecutada', detalles: { fecha_ejecucion: '2026-10-02' } };
      const d = decideStatus(labor({ estado: 'completada' }), [stub]);
      expect(d).toMatchObject({ status: ActivityStatus.EXECUTED, execution: { synthesized: true } });
    });
    it('2. completada in place (has detalles.fecha_ejecucion, no ejecucion doc) → EXECUTED synthesized', () => {
      const doc = labor({ estado: 'completada', detalles: { fecha_ejecucion: '2026-10-03', hectareas: 10 } });
      const d = decideStatus(doc, []);
      expect(d.status).toBe(ActivityStatus.EXECUTED);
      expect(d.execution).toEqual({ source: doc, synthesized: true });
    });
    it('3. completada with no execution at all → DEGRADED to SCHEDULED and reported (never EXECUTED without execution)', () => {
      const d = decideStatus(labor({ estado: 'completada' }), []);
      expect(d.status).toBe(ActivityStatus.SCHEDULED);
      expect(d.execution).toBeNull();
      expect(d.warnings.join()).toContain('SCHEDULED');
    });
    it('3. Lit-era estado 1 without execution → SCHEDULED too', () => {
      expect(decideStatus(labor({ estado: 1 }), []).status).toBe(ActivityStatus.SCHEDULED);
    });
    it('4. pendiente / 0 → SCHEDULED without warnings; 5. planificada → PLANNED; unknown → SCHEDULED reported', () => {
      expect(decideStatus(labor(), [])).toEqual({ status: ActivityStatus.SCHEDULED, execution: null, warnings: [] });
      expect(decideStatus(labor({ estado: 0 }), []).status).toBe(ActivityStatus.SCHEDULED);
      expect(decideStatus(labor({ estado: 'planificada' }), []).status).toBe(ActivityStatus.PLANNED);
      expect(decideStatus(labor({ estado: 'rara' }), []).warnings.join()).toContain('desconocido');
    });
    it('executions are paired by actividad_uuid, whatever the _id format', () => {
      const map = executionsByActivity([execution('ejecucion:20240101:zzz'), execution('ejecucion:2026-10-01T10:00:00Z:u1'), { _id: 'ejecucion:x' }]);
      expect(map.get('u1')).toHaveLength(2);
      expect(map.size).toBe(1);
    });
  });

  describe('references and dates', () => {
    it('lot: lote_uuid → loteUuid → loteId', () => {
      expect(lotRef({ _id: 'a', lote_uuid: 'L1', loteId: 'L2' })).toBe('L1');
      expect(lotRef({ _id: 'a', loteUuid: 'L3' })).toBe('L3');
      expect(lotRef({ _id: 'a', loteId: 'L2' })).toBe('L2');
      expect(lotRef({ _id: 'a' })).toBeNull();
    });
    it('campaign: the snapshot object first, else campanaId', () => {
      const snap = { _id: 'campaign:1', name: 'X' };
      expect(campaignRef({ _id: 'a', 'campaña': snap, campanaId: 'otra' })).toBe(snap);
      expect(campaignRef({ _id: 'a', campanaId: 'campaign:2' })).toBe('campaign:2');
    });
    it('date: tentative date, else the date in the _id (ISO and Lit-era YYYYMMDD)', () => {
      expect(activityDate(labor())?.toISOString()).toBe('2026-10-01T00:00:00.000Z');
      expect(activityDate({ _id: 'actividad:20231127:u', detalles: {} })?.toISOString()).toBe('2023-11-27T00:00:00.000Z');
      expect(activityDate({ _id: 'actividad:Tue Dec 03 2026:u' })).toBeNull();
    });
  });

  describe('lines', () => {
    it('supplies: dose fallbacks dosificacion → dosis → total/ha, totals computed, unknown inputs dropped', () => {
      const { lines, dropped } = supplyLines(
        [
          { insumo: { _id: 'ins-1', name: 'Glifosato' }, dosificacion: '2', total: '20', deposito: { _id: 'dep-1' }, ubicacion: 'General', nro_lote: '7' },
          { selectedOption: { _id: 'ins-2' }, dosis: 1.5, precio_estimado: 10 },
          { insumo: { _id: 'ins-2' }, total: 30, hectareas: 15 },
          { insumo: { _id: 'nope', name: 'Viejo' }, dosificacion: 1 },
          { insumo: { _id: 'ins-1' } },
        ],
        10,
        refs,
      );
      expect(lines.map((l) => [l.inputId, l.dosePerHa.toNumber(), l.totalQuantity.toNumber(), l.totalCost.toNumber(), l.depositId])).toEqual([
        ['pg-ins-1', 2, 20, 0, 'pg-dep-1'],
        ['pg-ins-2', 1.5, 15, 150, null],
        ['pg-ins-2', 2, 30, 0, null],
      ]);
      expect(lines[0]).toMatchObject({ location: 'General', lotNumber: '7' });
      expect(dropped).toEqual(['insumo "Viejo" no importado', 'insumo "ins-1" sin dosis ni total']);
    });
    it('services: catalog service or its name as text; default-labor is not an id; units default to ha', () => {
      const lines = serviceLines(
        [
          { servicio: { _id: 'srv-1', service: 'Pulverización' }, unidades: 10, contratista: { _id: 'ent-1' } },
          { servicio: { _id: 'gone', service: 'Siembra directa' }, precio_unidad: 5 },
          { laborId: 'default-labor', laborNombre: 'Fertilización', costoPorHectarea: 2 },
          { servicio: '' },
        ],
        8,
        refs,
      );
      expect(lines.map((l) => [l.laborServiceId, l.description, l.contractorId, l.units.toNumber(), l.totalCost.toNumber()])).toEqual([
        ['pg-srv-1', null, 'pg-ent-1', 10, 0],
        [null, 'Siembra directa', null, 8, 40],
        [null, 'Fertilización', null, 8, 16],
      ]);
    });
    it('vehicles by vehiculoId with their hours', () => {
      expect(vehicleLines([{ vehiculoId: 'veh-1', horas: '3,5' }, { vehiculoId: 'x' }], refs)).toEqual([{ position: 0, vehicleId: 'pg-veh-1', hours: 3.5 }]);
    });
    it('harvest: t/ha × ha × 1000 kg; incomplete data is flagged', () => {
      const h = harvestData({ _id: 'e', detalles: { rinde_obtenido: '3.2', deposito: { _id: 'dep-1' } } }, 10, refs);
      expect(h).toEqual({ harvestYield: 3.2, harvestKg: 32000, harvestDepositId: 'pg-dep-1', missing: false });
      expect(harvestData({ _id: 'e', detalles: {} }, 10, refs).missing).toBe(true);
    });
  });

  it('cycle valuation: multiply / divide, prices by legacy id without default-labor', () => {
    const v = cycleValuation({ _id: 'c', rindeHistorico: 35, operacMonAlt: 'dividir', valorizada: true, valorizacionInsumos: { 'ins-1': '12,5' }, valorizacionServicios: { 'default-labor': 3, 'srv-1': 4 } });
    expect(v).toMatchObject({ historicalYield: 35, alternativeOperation: 'DIVIDE', isValued: true, supplyPrices: [{ ref: 'ins-1', price: 12.5 }], servicePrices: [{ ref: 'srv-1', price: 4 }] });
  });

  describe('pickCycleFor (findOrCreateWithin rule + one harvest per cycle)', () => {
    const key = { campaignId: 'c', lotId: 'l', zafra: '', cropId: 'soy' };
    const d = (s: string) => new Date(s);
    const slot = (id: string, extra: Partial<CycleSlot> = {}): CycleSlot => ({ id, ...key, startDate: null, endDate: null, hasHarvest: false, ...extra });
    it('the cycle whose dates hold the labor, else the first one', () => {
      const cycles = [slot('a', { startDate: d('2026-01-01'), endDate: d('2026-03-01') }), slot('b', { startDate: d('2026-09-01'), endDate: d('2027-03-01') })];
      expect(pickCycleFor(cycles, key, d('2026-10-10'), ActivityType.SOWING)?.id).toBe('b');
      expect(pickCycleFor(cycles, key, d('2026-06-10'), ActivityType.SOWING)?.id).toBe('a');
    });
    it('other keys do not match → null (the importer creates a cycle without dates)', () => {
      expect(pickCycleFor([slot('a')], { ...key, zafra: 'fina_invierno' }, d('2026-10-10'), ActivityType.SOWING)).toBeNull();
    });
    it('a second harvest never lands on a cycle that already has one', () => {
      expect(pickCycleFor([slot('a', { hasHarvest: true }), slot('b')], key, null, ActivityType.HARVEST)?.id).toBe('b');
      expect(pickCycleFor([slot('a', { hasHarvest: true })], key, null, ActivityType.HARVEST)).toBeNull();
      expect(pickCycleFor([slot('a', { hasHarvest: true })], key, null, ActivityType.APPLICATION)?.id).toBe('a');
    });
  });
});
