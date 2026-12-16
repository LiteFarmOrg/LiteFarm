/*
 *  Copyright 2026 LiteFarm.org
 *  This file is part of LiteFarm.
 *
 *  LiteFarm is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation, either version 3 of the License, or
 *  (at your option) any later version.
 *
 *  LiteFarm is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 *  GNU General Public License for more details, see <https://www.gnu.org/licenses/>.
 */

import {
  CropVarietyRecord,
  FarmCropWithCrop,
  ManagementPlanGraph,
  mapCropVarietyToVariety,
  formatFarmCrop,
  mapManagementPlansToPlantings,
} from '../../src/services/cropPlan/readMapping.js';
import { PlantingManagementPlanGraph } from '../../src/services/cropPlan/locations.js';
import { SowingDatePrecision } from '../../src/services/cropPlan/types.js';
import { CropLifecycleType, IsTreated } from '../../src/models/types.js';

const TODAY = '2026-11-24';
const FARM_ID = 'farm-12';
const LETTUCE_CROP_ID = 51;

const hiddenVariety: CropVarietyRecord = {
  crop_variety_id: 'hidden-variety',
  farm_id: FARM_ID,
  crop_id: LETTUCE_CROP_ID,
  crop_variety_name: 'Lettuce',
  harvest_days: 50,
  crop_variety_photo_url: 'https://example.com/lettuce.webp',
  represents_crop: true,
};

const romaine: CropVarietyRecord = {
  crop_variety_id: 'romaine',
  farm_id: FARM_ID,
  crop_id: LETTUCE_CROP_ID,
  crop_variety_name: 'Romaine',
  harvest_days: 60,
  crop_variety_photo_url: 'https://example.com/romaine.webp',
  represents_crop: false,
};

const farmCrop: FarmCropWithCrop = {
  id: 2,
  farm_id: FARM_ID,
  crop_id: LETTUCE_CROP_ID,
  lifecycle: CropLifecycleType.ANNUAL,
  can_be_cover_crop: false,
  days_to_harvest: 50,
  hs_code_id: '0705110000',
  archived_at: null,
  crop: {
    crop_id: LETTUCE_CROP_ID,
    hs_code_id: '0705110000',
    crop_translation_key: 'LETTUCE',
    crop_photo_url: 'https://example.com/lettuce.webp',
    needs_transplant: false,
    transplant_days: null,
    farm_id: null,
    crop_genus: 'Lactuca',
    crop_specie: 'sativa',
    crop_group: 'Vegetables and melons',
  },
};

const finalRow: PlantingManagementPlanGraph = {
  is_final_planting_management_plan: true,
  location_id: 'garden-1',
  pin_coordinate: null,
  share_percent: 100,
  transplant_task: null,
};

type ManagementPlanOverrides = Partial<Omit<ManagementPlanGraph, 'crop_management_plan'>> & {
  crop_management_plan?: Partial<ManagementPlanGraph['crop_management_plan']>;
};

const managementPlan = ({
  crop_management_plan,
  ...overrides
}: ManagementPlanOverrides = {}): ManagementPlanGraph => ({
  management_plan_id: 812,
  name: 'Lettuce spring 1',
  start_date: null,
  complete_date: null,
  abandon_date: null,
  sowing_date_precision: SowingDatePrecision.DAY,
  approximate_age: null,
  seed_supplier: null,
  organic: null,
  treated: null,
  genetically_engineered: null,
  searched: null,
  crop_variety: hiddenVariety,
  crop_management_plan: {
    already_in_ground: false,
    is_seed: true,
    needs_transplant: false,
    for_cover: null,
    seed_date: new Date('2027-05-01'),
    plant_date: null,
    harvest_date: new Date('2027-06-20'),
    termination_date: null,
    planting_management_plans: [finalRow],
    ...crop_management_plan,
  },
  ...overrides,
});

const mapToPlanting = (plan: ManagementPlanGraph) =>
  mapManagementPlansToPlantings([plan], [farmCrop], TODAY)[0];

describe('mapCropVarietyToVariety', () => {
  test('maps the hidden variety to null', () => {
    expect(mapCropVarietyToVariety(hiddenVariety)).toBeNull();
  });

  test('maps a variety', () => {
    expect(mapCropVarietyToVariety(romaine)).toEqual({
      id: 'romaine',
      name: 'Romaine',
      days_to_harvest: 60,
      photo_url: 'https://example.com/romaine.webp',
    });
  });

  test('keeps a variety with an empty name as empty', () => {
    expect(mapCropVarietyToVariety({ ...romaine, crop_variety_name: '' })?.name).toBe('');
  });
});

describe('formatFarmCrop', () => {
  test('leaves the hidden row out of the varieties', () => {
    expect(formatFarmCrop(farmCrop, [hiddenVariety, romaine]).varieties).toEqual([
      {
        id: 'romaine',
        name: 'Romaine',
        days_to_harvest: 60,
        photo_url: 'https://example.com/romaine.webp',
      },
    ]);
  });

  test('maps a farm crop', () => {
    expect(formatFarmCrop(farmCrop, [])).toEqual({
      id: 2,
      crop_id: LETTUCE_CROP_ID,
      crop_translation_key: 'LETTUCE',
      crop_photo_url: 'https://example.com/lettuce.webp',
      lifecycle: 'ANNUAL',
      can_be_cover_crop: false,
      days_to_harvest: 50,
      hs_code_id: '0705110000',
      needs_transplant: false,
      transplant_days: null,
      archived_at: null,
      custom: false,
      genus: 'Lactuca',
      species: 'sativa',
      crop_group: 'Vegetables and melons',
      varieties: [],
    });
  });

  test('sends archived_at as an ISO timestamp', () => {
    const result = formatFarmCrop(
      { ...farmCrop, archived_at: new Date('2026-10-20T17:30:00.000Z') },
      [],
    );
    expect(result.archived_at).toBe('2026-10-20T17:30:00.000Z');
  });
});

describe('mapManagementPlansToPlantings', () => {
  test('maps a variety to its id', () => {
    expect(mapToPlanting(managementPlan({ crop_variety: romaine })).variety_id).toBe('romaine');
  });

  test('finds the farm crop through the farm and crop of the variety', () => {
    const tomato: FarmCropWithCrop = { ...farmCrop, id: 1, crop_id: 34 };
    const otherFarmLettuce: FarmCropWithCrop = { ...farmCrop, id: 3, farm_id: 'farm-13' };
    const [planting] = mapManagementPlansToPlantings(
      [managementPlan()],
      [tomato, otherFarmLettuce, farmCrop],
      TODAY,
    );
    expect(planting.farm_crop_id).toBe(farmCrop.id);
  });

  test('maps a plan with no variety to a planting', () => {
    expect(mapToPlanting(managementPlan())).toEqual({
      id: 812,
      farm_crop_id: 2,
      variety_id: null,
      name: 'Lettuce spring 1',
      status: 'PLANNED',
      cover_crop: false,
      starting_from: 'DIRECT_SEED',
      sowing_date: '2027-05-01',
      planting_date: null,
      sowing_date_precision: 'DAY',
      approximate_age: null,
      harvest_date: '2027-06-20',
      termination_date: null,
      seed_supplier: null,
      organic: null,
      treated: null,
      genetically_engineered: null,
      searched: null,
      nursery: null,
      final: { location_id: 'garden-1', share_percent: 100, pin: null },
    });
  });

  test('maps a cover crop with a termination date', () => {
    const plan = managementPlan({
      crop_management_plan: {
        for_cover: true,
        harvest_date: null,
        termination_date: new Date('2027-09-15'),
      },
    });
    const planting = mapToPlanting(plan);
    expect(planting.harvest_date).toBeNull();
    expect(planting.termination_date).toBe('2027-09-15');
    expect(planting.cover_crop).toBe(true);
  });

  test('sends a Seedling plan with both dates in their own fields', () => {
    const plan = managementPlan({
      crop_management_plan: {
        is_seed: false,
        seed_date: new Date('2025-01-24'),
        plant_date: new Date('2025-02-25'),
      },
    });
    const planting = mapToPlanting(plan);
    expect(planting).toMatchObject({
      starting_from: 'SEEDLING',
      sowing_date: '2025-01-24',
      planting_date: '2025-02-25',
    });
  });

  test.each([
    { is_seed: true, needs_transplant: false, starting_from: 'DIRECT_SEED' },
    { is_seed: true, needs_transplant: true, starting_from: 'SEED_TRANSPLANT' },
    { is_seed: false, needs_transplant: false, starting_from: 'SEEDLING' },
    { is_seed: false, needs_transplant: true, starting_from: 'SEEDLING' },
    { is_seed: null, needs_transplant: false, starting_from: 'NOT_SURE' },
    { is_seed: null, needs_transplant: true, starting_from: 'NOT_SURE' },
  ] as const)(
    'is_seed $is_seed and needs_transplant $needs_transplant start from $starting_from',
    ({ is_seed, needs_transplant, starting_from }) => {
      const plan = managementPlan({ crop_management_plan: { is_seed, needs_transplant } });
      const planting = mapToPlanting(plan);
      expect(planting.starting_from).toBe(starting_from);
    },
  );

  test('passes the seed supplier and certification answers from the plan', () => {
    const planting = mapToPlanting(
      managementPlan({
        seed_supplier: 'West Coast Seeds',
        organic: true,
        treated: IsTreated.NOT_SURE,
        genetically_engineered: false,
        searched: true,
      }),
    );
    expect(planting).toMatchObject({
      seed_supplier: 'West Coast Seeds',
      organic: true,
      treated: 'NOT_SURE',
      genetically_engineered: false,
      searched: true,
    });
  });
});
