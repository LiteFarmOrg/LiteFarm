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
  findOrCreateFarmCrop,
  getCropVarietyIdForPlanting,
} from '../../src/services/cropPlan/farmCrop.js';
import { tableCleanup } from '../testEnvironment.js';
import mocks from '../mock.factories.js';

let user_id: string;
let farm_id: string;
let crop: { crop_id: number; crop_common_name: string };

beforeEach(async () => {
  const [user] = await mocks.usersFactory();
  const [farm] = await mocks.farmFactory();
  [crop] = await mocks.cropFactory({
    promisedFarm: Promise.resolve([farm]),
    createdUser: Promise.resolve([user]),
  });
  user_id = user.user_id;
  farm_id = farm.farm_id;
});

afterEach(async () => {
  await tableCleanup(knex);
});

afterAll(async () => {
  await knex.destroy();
});

describe('createFarmCrop', () => {
  test('creates the farm crop and its hidden variety named after the crop', async () => {
    const farmCrop = await knex.transaction((trx) =>
      createFarmCrop(trx, user_id, farm_id, crop.crop_id, {
        lifecycle: 'PERENNIAL',
        can_be_cover_crop: true,
        days_to_harvest: 60,
      }),
    );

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
      created_by_user_id: user_id,
    });
  });

  test('names the hidden variety after the name override', async () => {
    await knex.transaction((trx) =>
      createFarmCrop(trx, user_id, farm_id, crop.crop_id, { name_override: 'Heirloom tomato' }),
    );

    const [variety] = await knex('crop_variety').where({ farm_id, crop_id: crop.crop_id });
    expect(variety.crop_variety_name).toBe('Heirloom tomato');
  });

  test('rolls back both rows when the transaction fails', async () => {
    await expect(
      knex.transaction(async (trx) => {
        await createFarmCrop(trx, user_id, farm_id, crop.crop_id);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await knex('farm_crop').where({ farm_id })).toHaveLength(0);
    expect(await knex('crop_variety').where({ farm_id })).toHaveLength(0);
  });

  test('a second hidden variety on the same farm crop is refused', async () => {
    await knex.transaction((trx) => createFarmCrop(trx, user_id, farm_id, crop.crop_id));

    await expect(
      mocks.crop_varietyFactory(
        {
          promisedFarm: Promise.resolve([{ farm_id }]),
          promisedCrop: Promise.resolve([{ ...crop, created_by_user_id: user_id }]),
        },
        mocks.fakeCropVariety({ represents_crop: true }),
      ),
    ).rejects.toThrow('crop_variety_represents_crop_unique');
  });
});

describe('findOrCreateFarmCrop', () => {
  test('returns the existing farm crop and adds no second one', async () => {
    const [existing] = await mocks.farm_cropFactory({
      promisedFarm: Promise.resolve([{ farm_id }]),
      promisedCrop: Promise.resolve([{ ...crop, created_by_user_id: user_id }]),
    });

    const farmCrop = await knex.transaction((trx) =>
      findOrCreateFarmCrop(trx, user_id, farm_id, crop.crop_id),
    );

    expect(farmCrop.id).toBe(existing.id);
    expect(await knex('farm_crop').where({ farm_id })).toHaveLength(1);
  });
});

describe('getCropVarietyIdForPlanting', () => {
  let farmCropId: number;
  let hiddenVarietyId: string;

  const varietyOf = async (cropRow: { crop_id: number }) => {
    const [variety] = await mocks.crop_varietyFactory({
      promisedFarm: Promise.resolve([{ farm_id }]),
      promisedCrop: Promise.resolve([{ ...cropRow, created_by_user_id: user_id }]),
    });
    return variety.crop_variety_id as string;
  };

  const getId = (variety_id: string | null) =>
    knex.transaction((trx) => getCropVarietyIdForPlanting(trx, farmCropId, variety_id));

  beforeEach(async () => {
    const farmCrop = await knex.transaction((trx) =>
      createFarmCrop(trx, user_id, farm_id, crop.crop_id),
    );
    farmCropId = farmCrop.id;
    [{ crop_variety_id: hiddenVarietyId }] = await knex('crop_variety').where({
      farm_id,
      crop_id: crop.crop_id,
      represents_crop: true,
    });
  });

  test('returns the hidden variety for no variety', async () => {
    expect(await getId(null)).toBe(hiddenVarietyId);
  });

  test('returns the id of a variety of the farm crop', async () => {
    const varietyId = await varietyOf(crop);
    expect(await getId(varietyId)).toBe(varietyId);
  });

  test('throws for a variety of another crop', async () => {
    const [otherCrop] = await mocks.cropFactory({
      promisedFarm: Promise.resolve([{ farm_id }]),
      createdUser: Promise.resolve([{ user_id }]),
    });
    const varietyId = await varietyOf(otherCrop);
    await expect(getId(varietyId)).rejects.toThrow('Variety does not belong to this farm crop');
  });

  test('throws for a deleted variety', async () => {
    const varietyId = await varietyOf(crop);
    await knex('crop_variety').where({ crop_variety_id: varietyId }).update({ deleted: true });
    await expect(getId(varietyId)).rejects.toThrow('Variety does not belong to this farm crop');
  });

  test('throws for the hidden variety passed as a variety', async () => {
    await expect(getId(hiddenVarietyId)).rejects.toThrow(
      'Variety does not belong to this farm crop',
    );
  });
});
