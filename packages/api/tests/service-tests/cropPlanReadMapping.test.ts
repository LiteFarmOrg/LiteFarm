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
  CropVarietyRow,
  FarmCropRow,
  ManagementPlanRow,
  mapCropVarietyToVariety,
  formatFarmCrop,
  mapManagementPlansToPlantings,
} from '../../src/services/cropPlan/readMapping.js';
import { PlantingManagementPlanRow } from '../../src/services/cropPlan/locations.js';

const TODAY = '2026-11-24';

const hiddenVariety: CropVarietyRow = {
  crop_variety_id: 'hidden-variety',
  farm_id: 'farm-12',
  crop_id: 51,
  crop_variety_name: 'Lettuce',
  harvest_days: 50,
  represents_crop: true,
};

const romaine: CropVarietyRow = {
  crop_variety_id: 'romaine',
  farm_id: 'farm-12',
  crop_id: 51,
  crop_variety_name: 'Romaine',
  harvest_days: 60,
  represents_crop: false,
};

const farmCrop: FarmCropRow = {
  id: 2,
  farm_id: 'farm-12',
  crop_id: 51,
  lifecycle: 'ANNUAL',
  can_be_cover_crop: false,
  days_to_harvest: 50,
  archived_at: null,
  crop: {
    crop_translation_key: 'LETTUCE',
    crop_photo_url: 'https://example.com/lettuce.webp',
    needs_transplant: false,
    transplant_days: null,
  },
};

const gardenRow: PlantingManagementPlanRow = {
  is_final_planting_management_plan: true,
  location_id: 'garden-1',
  pin_coordinate: null,
  share_percent: 100,
  transplant_task: null,
};

const managementPlan = (overrides: Partial<ManagementPlanRow> = {}): ManagementPlanRow => ({
  management_plan_id: 812,
  name: 'Lettuce spring 1',
  start_date: null,
  complete_date: null,
  abandon_date: null,
  sowing_date_precision: 'DAY',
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
    planting_management_plans: [gardenRow],
  },
  ...overrides,
});

describe('mapCropVarietyToVariety', () => {
  test('maps the hidden row to null', () => {
    expect(mapCropVarietyToVariety(hiddenVariety)).toBeNull();
  });

  test('maps a variety by the new names', () => {
    expect(mapCropVarietyToVariety(romaine)).toEqual({
      id: 'romaine',
      name: 'Romaine',
      days_to_harvest: 60,
    });
  });

  test('keeps a variety with no name as null', () => {
    expect(mapCropVarietyToVariety({ ...romaine, crop_variety_name: null })?.name).toBeNull();
  });
});

describe('formatFarmCrop', () => {
  test('leaves the hidden row out of the varieties', () => {
    expect(formatFarmCrop(farmCrop, [hiddenVariety, romaine]).varieties).toEqual([
      { id: 'romaine', name: 'Romaine', days_to_harvest: 60 },
    ]);
  });

  test('passes the translation key', () => {
    const result = formatFarmCrop(farmCrop, []);
    expect(result.crop_translation_key).toBe('LETTUCE');
  });

  test('is not archived when archived_at is empty', () => {
    const result = formatFarmCrop(farmCrop, []);
    expect(result.archived).toBe(false);
    expect(result.archived_at).toBeNull();
  });

  test('is archived when archived_at is set, and sends it as an ISO timestamp', () => {
    const result = formatFarmCrop(
      { ...farmCrop, archived_at: new Date('2026-10-20T17:30:00.000Z') },
      [],
    );
    expect(result.archived).toBe(true);
    expect(result.archived_at).toBe('2026-10-20T17:30:00.000Z');
  });

  test('passes the crop photo', () => {
    const result = formatFarmCrop(farmCrop, []);
    expect(result.crop_photo_url).toBe('https://example.com/lettuce.webp');
  });
});

describe('mapManagementPlansToPlantings', () => {
  test('maps the hidden row to variety_id: null', () => {
    expect(
      mapManagementPlansToPlantings([managementPlan()], [farmCrop], TODAY)[0].variety_id,
    ).toBeNull();
  });

  test('maps a variety to its id', () => {
    expect(
      mapManagementPlansToPlantings(
        [managementPlan({ crop_variety: romaine })],
        [farmCrop],
        TODAY,
      )[0].variety_id,
    ).toBe('romaine');
  });

  test('finds the farm crop through the farm and crop of the variety', () => {
    const tomato: FarmCropRow = { ...farmCrop, id: 1, crop_id: 34 };
    const otherFarmLettuce: FarmCropRow = { ...farmCrop, id: 3, farm_id: 'farm-13' };
    const [planting] = mapManagementPlansToPlantings(
      [managementPlan()],
      [tomato, otherFarmLettuce, farmCrop],
      TODAY,
    );
    expect(planting.farm_crop_id).toBe(2);
  });

  test('maps a plan to a planting', () => {
    expect(mapManagementPlansToPlantings([managementPlan()], [farmCrop], TODAY)[0]).toEqual({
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
        already_in_ground: false,
        is_seed: true,
        needs_transplant: false,
        for_cover: true,
        seed_date: new Date('2027-05-10'),
        plant_date: null,
        harvest_date: null,
        termination_date: new Date('2027-09-15'),
        planting_management_plans: [gardenRow],
      },
    });
    const [planting] = mapManagementPlansToPlantings([plan], [farmCrop], TODAY);
    expect(planting.harvest_date).toBeNull();
    expect(planting.termination_date).toBe('2027-09-15');
    expect(planting.cover_crop).toBe(true);
  });

  test('sends a Seedling plan with both dates in their own fields', () => {
    const plan = managementPlan();
    const [planting] = mapManagementPlansToPlantings(
      [
        {
          ...plan,
          crop_management_plan: {
            ...plan.crop_management_plan,
            is_seed: false,
            seed_date: new Date('2025-01-24'),
            plant_date: new Date('2025-02-25'),
          },
        },
      ],
      [farmCrop],
      TODAY,
    );
    expect(planting).toMatchObject({
      starting_from: 'SEEDLING',
      sowing_date: '2025-01-24',
      planting_date: '2025-02-25',
    });
  });

  test.each([
    [true, false, 'DIRECT_SEED'],
    [true, true, 'SEED_TRANSPLANT'],
    [false, false, 'SEEDLING'],
    [false, true, 'SEEDLING'],
    [null, false, 'NOT_SURE'],
    [null, true, 'NOT_SURE'],
  ] as const)(
    'is_seed %s and needs_transplant %s start from %s',
    (is_seed, needs_transplant, startingFrom) => {
      const plan = managementPlan();
      const [planting] = mapManagementPlansToPlantings(
        [
          {
            ...plan,
            crop_management_plan: { ...plan.crop_management_plan, is_seed, needs_transplant },
          },
        ],
        [farmCrop],
        TODAY,
      );
      expect(planting.starting_from).toBe(startingFrom);
    },
  );

  test('passes the seed supplier and certification answers from the plan', () => {
    const [planting] = mapManagementPlansToPlantings(
      [
        managementPlan({
          seed_supplier: 'West Coast Seeds',
          organic: true,
          treated: 'NOT_SURE',
          genetically_engineered: false,
          searched: true,
        }),
      ],
      [farmCrop],
      TODAY,
    );
    expect(planting).toMatchObject({
      seed_supplier: 'West Coast Seeds',
      organic: true,
      treated: 'NOT_SURE',
      genetically_engineered: false,
      searched: true,
    });
  });

  test('reads the planting rows from under crop_management_plan', () => {
    const plan = managementPlan();
    const [planting] = mapManagementPlansToPlantings(
      [
        {
          ...plan,
          crop_management_plan: {
            ...plan.crop_management_plan,
            planting_management_plans: [
              {
                ...gardenRow,
                is_final_planting_management_plan: false,
                location_id: 'greenhouse-1',
                share_percent: null,
              },
              { ...gardenRow, location_id: 'field-3' },
            ],
          },
        },
      ],
      [farmCrop],
      TODAY,
    );
    expect(planting.nursery?.location_id).toBe('greenhouse-1');
    expect(planting.final.location_id).toBe('field-3');
  });
});
