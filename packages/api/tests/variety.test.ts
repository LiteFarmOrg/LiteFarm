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

import chai from 'chai';

import chaiHttp from 'chai-http';
chai.use(chaiHttp);

import server from '../src/server.js';
import knex from '../src/util/knex.js';
import { tableCleanup } from './testEnvironment.js';

jest.mock('jsdom');
jest.mock('../src/middleware/acl/checkJwt.js', () =>
  jest.fn((req, _res, next) => {
    req.auth = {};
    req.auth.user_id = req.get('user_id');
    next();
  }),
);
import mocks from './mock.factories.js';
import { returnUserFarms } from './utils/testDataSetup.js';
import { createFarmCrop } from '../src/services/cropPlan/farmCrop.js';
import { FarmCropRecord } from '../src/services/cropPlan/readMapping.js';
import { HeadersParams } from './types.js';
import { Crop, CropLifecycleType, CropVariety, Farm, User } from '../src/models/types.js';

const HS_CODE_ID = '70200';

describe('Variety tests', () => {
  let farm: Farm;
  let owner: User;

  const addCatalogueCrop = async () => {
    const [crop]: Crop[] = await mocks.cropFactory(
      {
        promisedFarm: Promise.resolve([{ farm_id: null }]),
        createdUser: Promise.resolve([owner]),
      },
      mocks.fakeCrop({ needs_transplant: true, transplant_days: 30 }),
    );
    return crop;
  };

  const addFarmCrop = async (onFarm: Farm = farm) => {
    const crop = await addCatalogueCrop();
    const farmCrop: FarmCropRecord = await knex.transaction((trx) =>
      createFarmCrop(trx, owner.user_id, {
        farm_id: onFarm.farm_id,
        crop_id: crop.crop_id,
        lifecycle: CropLifecycleType.PERENNIAL,
        can_be_cover_crop: true,
        hs_code_id: HS_CODE_ID,
      }),
    );
    const hiddenRow: CropVariety = await knex('crop_variety')
      .where({ farm_id: onFarm.farm_id, crop_id: crop.crop_id, represents_crop: true })
      .first();
    return { crop, farmCrop, hiddenRow };
  };

  const addVariety = async (crop: Crop, data = {}, onFarm: Farm = farm) => {
    const [variety]: CropVariety[] = await mocks.crop_varietyFactory(
      { promisedFarm: Promise.resolve([onFarm]), promisedCrop: Promise.resolve([crop]) },
      mocks.fakeCropVariety(data),
    );
    return variety;
  };

  const addPlan = async (crop_variety_id: string, data = {}) => {
    const [plan] = await mocks.management_planFactory(
      {
        promisedFarm: Promise.resolve([farm]),
        promisedCrop: Promise.resolve([{}]),
        promisedCropVariety: Promise.resolve([
          { crop_variety_id, created_by_user_id: owner.user_id },
        ]),
      },
      mocks.fakeManagementPlan(data),
    );
    return plan;
  };

  const addWorker = async () => {
    const [{ user_id }] = await mocks.userFarmFactory({
      promisedFarm: Promise.resolve([farm]),
      roleId: 3,
    });
    return user_id;
  };

  const getVarietyRow = (crop_variety_id: string) =>
    knex('crop_variety').where({ crop_variety_id }).first();

  beforeEach(async () => {
    ({ mainFarm: farm, user: owner } = await returnUserFarms(1));
  });

  afterEach(async () => {
    await tableCleanup(knex);
  });

  afterAll(async () => {
    await knex.destroy();
  });

  describe('POST /varieties', () => {
    let crop: Crop;
    let farmCrop: FarmCropRecord;
    let hiddenRow: CropVariety;

    const postRequest = (
      data: object,
      { user_id = owner.user_id, farm_id = farm.farm_id }: Partial<HeadersParams> = {},
    ) =>
      chai
        .request(server)
        .post('/varieties')
        .set('user_id', user_id)
        .set('farm_id', farm_id)
        .send(data);

    beforeEach(async () => {
      ({ crop, farmCrop, hiddenRow } = await addFarmCrop());
    });

    test('Should add a variety', async () => {
      const res = await postRequest({
        farm_crop_id: farmCrop.id,
        name: ' Early Jersey ',
        days_to_harvest: 70,
        photo_url: ' https://example.com/early-jersey.webp ',
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        name: 'Early Jersey',
        days_to_harvest: 70,
        photo_url: 'https://example.com/early-jersey.webp',
      });
      expect(await getVarietyRow(res.body.id)).toMatchObject({
        farm_id: farm.farm_id,
        crop_id: crop.crop_id,
        represents_crop: false,
        supplier: null,
        organic: null,
      });
    });

    test('Should copy crop-level values onto the variety for legacy readers', async () => {
      const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

      expect(await getVarietyRow(res.body.id)).toMatchObject({
        lifecycle: CropLifecycleType.PERENNIAL,
        can_be_cover_crop: true,
        hs_code_id: HS_CODE_ID,
        needs_transplant: true,
        transplant_days: 30,
      });
    });

    test("Should use the crop's photo when none is sent", async () => {
      const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ photo_url: crop.crop_photo_url, days_to_harvest: null });
    });

    test('Should list the new variety in GET /farm_crops', async () => {
      const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

      const listRes = await chai
        .request(server)
        .get('/farm_crops')
        .set('user_id', owner.user_id)
        .set('farm_id', farm.farm_id);

      expect(listRes.body[0].varieties).toEqual([res.body]);
    });

    test('Should return 409 for an archived farm crop', async () => {
      await knex('farm_crop').where({ id: farmCrop.id }).update({ archived_at: new Date() });

      const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'Farm crop is archived' });
    });

    test('Should return 404 for a deleted farm crop', async () => {
      await knex('farm_crop').where({ id: farmCrop.id }).update({ deleted: true });

      const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Farm crop not found' });
    });

    test("Should return 403 for another farm's farm crop", async () => {
      const [otherFarm] = await mocks.farmFactory();
      const { farmCrop: otherFarmCrop } = await addFarmCrop(otherFarm);

      const res = await postRequest({ farm_crop_id: otherFarmCrop.id, name: 'Early Jersey' });

      expect(res.status).toBe(403);
    });

    test('Should let admin users add a variety', async () => {
      for (const roleId of [1, 2, 5]) {
        const [{ user_id }] = await mocks.userFarmFactory({
          promisedFarm: Promise.resolve([farm]),
          roleId,
        });

        const res = await postRequest(
          { farm_crop_id: farmCrop.id, name: `Early Jersey ${roleId}` },
          { user_id },
        );

        expect(res.status).toBe(201);
      }
    });

    test('Should return 403 for a worker', async () => {
      const user_id = await addWorker();

      const res = await postRequest(
        { farm_crop_id: farmCrop.id, name: 'Early Jersey' },
        { user_id },
      );

      expect(res.status).toBe(403);
    });

    test('Should return 403 for a member of another farm', async () => {
      const { user: otherOwner } = await returnUserFarms(1);

      const res = await postRequest(
        { farm_crop_id: farmCrop.id, name: 'Early Jersey' },
        { user_id: otherOwner.user_id },
      );

      expect(res.status).toBe(403);
    });

    describe('Duplicates', () => {
      test('Should return 409 for the name of a live variety in another case', async () => {
        await addVariety(crop, { crop_variety_name: 'Early Jersey' });

        const res = await postRequest({ farm_crop_id: farmCrop.id, name: '  early JERSEY ' });

        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: 'Variety already on crop' });
      });

      test('Should add the name of a deleted variety', async () => {
        await addVariety(crop, { crop_variety_name: 'Early Jersey', deleted: true });

        const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey' });

        expect(res.status).toBe(201);
      });

      test("Should add the crop's own name", async () => {
        const res = await postRequest({
          farm_crop_id: farmCrop.id,
          name: hiddenRow.crop_variety_name,
        });

        expect(res.status).toBe(201);
      });
    });

    describe('Should return 400 for invalid data', () => {
      test.each([
        ['no name', { name: undefined }, { error: 'name must be a non-empty string' }],
        ['blank name', { name: '  ' }, { error: 'name must be a non-empty string' }],
        [
          'negative days_to_harvest',
          { days_to_harvest: -1 },
          { error: 'days_to_harvest must be a non-negative integer' },
        ],
        [
          'non-integer days_to_harvest',
          { days_to_harvest: 1.5 },
          { error: 'days_to_harvest must be a non-negative integer' },
        ],
        [
          'empty-string photo_url',
          { photo_url: '' },
          { error: 'photo_url must be a non-empty string' },
        ],
      ])('%s', async (_, data, body) => {
        const res = await postRequest({ farm_crop_id: farmCrop.id, name: 'Early Jersey', ...data });

        expect(res.status).toBe(400);
        expect(res.body).toEqual(body);
      });

      test('no farm_crop_id', async () => {
        const res = await postRequest({ name: 'Early Jersey' });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: 'farm_crop_id must be an integer' });
      });
    });
  });

  describe('PATCH /varieties/:id', () => {
    let crop: Crop;
    let hiddenRow: CropVariety;
    let variety: CropVariety;

    const patchRequest = (
      id: string,
      data: object,
      { user_id = owner.user_id, farm_id = farm.farm_id }: Partial<HeadersParams> = {},
    ) =>
      chai
        .request(server)
        .patch(`/varieties/${id}`)
        .set('user_id', user_id)
        .set('farm_id', farm_id)
        .send(data);

    beforeEach(async () => {
      ({ crop, hiddenRow } = await addFarmCrop());
      variety = await addVariety(crop, { crop_variety_name: 'Early Jersey', harvest_days: 70 });
    });

    test('Should change the name and photo', async () => {
      const res = await patchRequest(variety.crop_variety_id, {
        name: ' Golden Acre ',
        photo_url: ' https://example.com/golden-acre.webp ',
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        id: variety.crop_variety_id,
        name: 'Golden Acre',
        days_to_harvest: 70,
        photo_url: 'https://example.com/golden-acre.webp',
      });
    });

    test("Should reset the photo to the crop's photo for a null photo_url", async () => {
      await knex('crop_variety')
        .where({ crop_variety_id: variety.crop_variety_id })
        .update({ crop_variety_photo_url: 'https://example.com/early-jersey.webp' });

      const res = await patchRequest(variety.crop_variety_id, { photo_url: null });

      expect(res.status).toBe(200);
      expect(res.body.photo_url).toBe(crop.crop_photo_url);
    });

    test('Should allow a change of case only', async () => {
      const res = await patchRequest(variety.crop_variety_id, { name: 'EARLY JERSEY' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('EARLY JERSEY');
    });

    test('Should return 409 for the name of another live variety', async () => {
      await addVariety(crop, { crop_variety_name: 'Golden Acre' });

      const res = await patchRequest(variety.crop_variety_id, { name: 'golden acre' });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: 'Variety already on crop' });
    });

    test('Should not move the variety to another farm crop', async () => {
      const { farmCrop: otherFarmCrop } = await addFarmCrop();

      const res = await patchRequest(variety.crop_variety_id, {
        name: 'Golden Acre',
        farm_crop_id: otherFarmCrop.id,
      });

      expect(res.status).toBe(200);
      expect(await getVarietyRow(variety.crop_variety_id)).toMatchObject({
        crop_id: crop.crop_id,
      });
    });

    test('Should return 404 for the hidden row', async () => {
      const res = await patchRequest(hiddenRow.crop_variety_id, { name: 'Golden Acre' });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Variety not found' });
    });

    test('Should return 404 for a deleted variety', async () => {
      await knex('crop_variety')
        .where({ crop_variety_id: variety.crop_variety_id })
        .update({ deleted: true });

      const res = await patchRequest(variety.crop_variety_id, { name: 'Golden Acre' });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Variety not found' });
    });

    test("Should return 403 for another farm's variety", async () => {
      const [otherFarm] = await mocks.farmFactory();
      const { crop: otherCrop } = await addFarmCrop(otherFarm);
      const otherVariety = await addVariety(otherCrop, {}, otherFarm);

      const res = await patchRequest(otherVariety.crop_variety_id, { name: 'Golden Acre' });

      expect(res.status).toBe(403);
    });

    test('Should let admin users edit a variety', async () => {
      for (const roleId of [1, 2, 5]) {
        const [{ user_id }] = await mocks.userFarmFactory({
          promisedFarm: Promise.resolve([farm]),
          roleId,
        });

        const res = await patchRequest(
          variety.crop_variety_id,
          { name: `Golden Acre ${roleId}` },
          { user_id },
        );

        expect(res.status).toBe(200);
        expect(res.body.name).toBe(`Golden Acre ${roleId}`);
      }
    });

    test('Should return 403 for a worker', async () => {
      const user_id = await addWorker();

      const res = await patchRequest(variety.crop_variety_id, { name: 'Golden Acre' }, { user_id });

      expect(res.status).toBe(403);
    });

    test('Should return 403 for a member of another farm', async () => {
      const { user: otherOwner } = await returnUserFarms(1);

      const res = await patchRequest(
        variety.crop_variety_id,
        { name: 'Golden Acre' },
        { user_id: otherOwner.user_id },
      );

      expect(res.status).toBe(403);
    });

    describe('Days to harvest', () => {
      test('Should change it when the variety has no plantings', async () => {
        const res = await patchRequest(variety.crop_variety_id, { days_to_harvest: 80 });

        expect(res.status).toBe(200);
        expect(res.body.days_to_harvest).toBe(80);
      });

      test('Should return 409 for a new value when the variety has a planting', async () => {
        await addPlan(variety.crop_variety_id);

        const res = await patchRequest(variety.crop_variety_id, { days_to_harvest: 80 });

        expect(res.status).toBe(409);
        expect(res.body).toEqual({
          error: "Days to harvest can't change while the variety has plantings",
        });
      });

      test('Should accept the same value when the variety has a planting', async () => {
        await addPlan(variety.crop_variety_id);

        const res = await patchRequest(variety.crop_variety_id, { days_to_harvest: 70 });

        expect(res.status).toBe(200);
      });

      test('Should return 400 for a non-integer when the variety has a planting', async () => {
        await addPlan(variety.crop_variety_id);

        const res = await patchRequest(variety.crop_variety_id, { days_to_harvest: '70' });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: 'days_to_harvest must be a non-negative integer' });
      });

      test('Should change it when the only planting is deleted', async () => {
        await addPlan(variety.crop_variety_id, { deleted: true });

        const res = await patchRequest(variety.crop_variety_id, { days_to_harvest: 80 });

        expect(res.status).toBe(200);
      });
    });

    describe('Should return 400 for invalid data', () => {
      test.each([
        ['blank name', { name: '  ' }, { error: 'name must be a non-empty string' }],
        [
          'negative days_to_harvest',
          { days_to_harvest: -1 },
          { error: 'days_to_harvest must be a non-negative integer' },
        ],
        [
          'non-integer days_to_harvest',
          { days_to_harvest: 1.5 },
          { error: 'days_to_harvest must be a non-negative integer' },
        ],
        [
          'empty-string photo_url',
          { photo_url: '' },
          { error: 'photo_url must be a non-empty string' },
        ],
      ])('%s', async (_, data, body) => {
        const res = await patchRequest(variety.crop_variety_id, data);

        expect(res.status).toBe(400);
        expect(res.body).toEqual(body);
      });
    });
  });
});
