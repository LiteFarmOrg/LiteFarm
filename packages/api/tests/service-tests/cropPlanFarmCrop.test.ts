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

import knex from '../../src/util/knex.js';
import {
  createFarmCrop,
  FarmCropData,
  findOrCreateFarmCrop,
  getCropVarietyIdForPlanting,
} from '../../src/services/cropPlan/farmCrop.js';
import { Crop, CropLifecycleType, Farm } from '../../src/models/types.js';
import { tableCleanup } from '../testEnvironment.js';
import mocks from '../mock.factories.js';
import { returnUserFarms } from '../utils/testDataSetup.js';

let user_id: string;
let farm_id: string;
let farm: Farm;
let crop: Crop;

beforeEach(async () => {
  const { mainFarm, user } = await returnUserFarms(1);
  farm = mainFarm;
  [crop] = await mocks.cropFactory({
    promisedFarm: Promise.resolve([farm]),
    createdUser: Promise.resolve([user]),
  });
  user_id = user.user_id;
  farm_id = farm.farm_id;
});

const addFarmCrop = (
  data: Omit<FarmCropData, 'farm_id' | 'crop_id'> = {
    lifecycle: CropLifecycleType.ANNUAL,
    can_be_cover_crop: false,
  },
) =>
  knex.transaction((trx) =>
    createFarmCrop(trx, user_id, { ...data, farm_id, crop_id: crop.crop_id }),
  );

afterEach(async () => {
  await tableCleanup(knex);
});

afterAll(async () => {
  await knex.destroy();
});

describe('createFarmCrop', () => {
  test('creates the farm crop and its hidden variety named after the crop', async () => {
    const farmCrop = await addFarmCrop({
      lifecycle: CropLifecycleType.PERENNIAL,
      can_be_cover_crop: true,
      days_to_harvest: 60,
      hs_code_id: 70700,
    });

    const farmCropRows = await knex('farm_crop').where({ farm_id, crop_id: crop.crop_id });
    expect(farmCropRows).toHaveLength(1);
    expect(farmCropRows[0].id).toBe(farmCrop.id);

    const varieties = await knex('crop_variety').where({ farm_id, crop_id: crop.crop_id });
    expect(varieties).toHaveLength(1);
    expect(varieties[0]).toMatchObject({
      represents_crop: true,
      crop_variety_name: crop.crop_common_name,
      lifecycle: 'PERENNIAL',
      can_be_cover_crop: true,
      harvest_days: 60,
      hs_code_id: '70700',
      needs_transplant: crop.needs_transplant,
      transplant_days: crop.transplant_days,
      created_by_user_id: user_id,
    });
  });
});

describe('crop_variety_represents_crop_unique', () => {
  test('refuses a second hidden variety on the same farm crop', async () => {
    await addFarmCrop();

    await expect(
      mocks.crop_varietyFactory(
        {
          promisedFarm: Promise.resolve([farm]),
          promisedCrop: Promise.resolve([crop]),
        },
        mocks.fakeCropVariety({ represents_crop: true }),
      ),
    ).rejects.toThrow('crop_variety_represents_crop_unique');
  });
});

describe('findOrCreateFarmCrop', () => {
  test('returns the existing farm crop and adds no second one', async () => {
    const [existing] = await mocks.farm_cropFactory({
      promisedFarm: Promise.resolve([farm]),
      promisedCrop: Promise.resolve([crop]),
    });

    const farmCrop = await knex.transaction((trx) =>
      findOrCreateFarmCrop(trx, user_id, {
        farm_id,
        crop_id: crop.crop_id,
        lifecycle: CropLifecycleType.ANNUAL,
      }),
    );

    expect(farmCrop.id).toBe(existing.id);
    expect(await knex('farm_crop').where({ farm_id })).toHaveLength(1);
  });
});

describe('getCropVarietyIdForPlanting', () => {
  let farmCropId: number;
  let hiddenVarietyId: string;

  const createVariety = async (varietyCrop: Crop) => {
    const [variety] = await mocks.crop_varietyFactory({
      promisedFarm: Promise.resolve([farm]),
      promisedCrop: Promise.resolve([varietyCrop]),
    });
    return variety.crop_variety_id as string;
  };

  const getCropVarietyId = (variety_id: string | null) =>
    knex.transaction((trx) => getCropVarietyIdForPlanting(trx, farmCropId, variety_id));

  beforeEach(async () => {
    const farmCrop = await addFarmCrop();
    farmCropId = farmCrop.id;
    [{ crop_variety_id: hiddenVarietyId }] = await knex('crop_variety').where({
      farm_id,
      crop_id: crop.crop_id,
      represents_crop: true,
    });
  });

  test('returns the hidden variety for no variety', async () => {
    expect(await getCropVarietyId(null)).toBe(hiddenVarietyId);
  });

  test('returns the id of a variety of the farm crop', async () => {
    const varietyId = await createVariety(crop);
    expect(await getCropVarietyId(varietyId)).toBe(varietyId);
  });

  test('throws for a variety of another crop', async () => {
    const [otherCrop] = await mocks.cropFactory({
      promisedFarm: Promise.resolve([farm]),
      createdUser: Promise.resolve([{ user_id }]),
    });
    const varietyId = await createVariety(otherCrop);
    await expect(getCropVarietyId(varietyId)).rejects.toThrow(
      'Variety does not belong to this farm crop',
    );
  });

  test('throws for a deleted variety', async () => {
    const varietyId = await createVariety(crop);
    await knex('crop_variety').where({ crop_variety_id: varietyId }).update({ deleted: true });
    await expect(getCropVarietyId(varietyId)).rejects.toThrow(
      'Variety does not belong to this farm crop',
    );
  });

  test('throws for the hidden variety passed as a variety', async () => {
    await expect(getCropVarietyId(hiddenVarietyId)).rejects.toThrow(
      'Variety does not belong to this farm crop',
    );
  });
});
