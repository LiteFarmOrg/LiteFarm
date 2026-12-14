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
import { createUserFarmIds, returnUserFarms } from './utils/testDataSetup.js';
import { createFarmCrop } from '../src/services/cropPlan/farmCrop.js';
import { HeadersParams } from './types.js';
import { Crop, CropLifecycleType, Farm, User } from '../src/models/types.js';
import { FarmCropWithCounts } from '../src/services/cropPlan/types.js';

const PAST = '2000-01-01';
const FUTURE = '2100-01-01';

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

describe('Farm crop tests', () => {
  let farm: Farm;
  let owner: User;

  const getRequest = ({
    user_id = owner.user_id,
    farm_id = farm.farm_id,
  }: Partial<HeadersParams> = {}) =>
    chai.request(server).get('/farm_crop').set('user_id', user_id).set('farm_id', farm_id);

  const addFarmCrop = async (onFarm: Farm = farm) => {
    const [crop]: Crop[] = await mocks.cropFactory({
      promisedFarm: Promise.resolve([onFarm]),
      createdUser: Promise.resolve([owner]),
    });
    const farmCrop = await knex.transaction((trx) =>
      createFarmCrop(trx, owner.user_id, {
        farm_id: onFarm.farm_id,
        crop_id: crop.crop_id,
        lifecycle: CropLifecycleType.ANNUAL,
      }),
    );
    const noVariety = await knex('crop_variety')
      .where({ farm_id: onFarm.farm_id, crop_id: crop.crop_id, represents_crop: true })
      .first();
    return { crop, farmCrop, noVariety };
  };

  const addVariety = async (crop: Crop, data = {}) => {
    const [variety] = await mocks.crop_varietyFactory(
      { promisedFarm: Promise.resolve([farm]), promisedCrop: Promise.resolve([crop]) },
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
      mocks.fakeManagementPlan({ start_date: null, ...data }),
    );
    await knex('crop_management_plan').insert({
      management_plan_id: plan.management_plan_id,
      already_in_ground: false,
    });
    return plan;
  };

  const addPlantingRow = async (management_plan_id: number) => {
    const [row] = await knex('planting_management_plan')
      .insert({ management_plan_id, is_final_planting_management_plan: true })
      .returning('*');
    return row;
  };

  const addTask = async (data = {}) => {
    const [task] = await mocks.taskFactory(
      { promisedUser: Promise.resolve([owner]) },
      mocks.fakeTask(data),
    );
    return task;
  };

  const addHarvestTask = async (planting_management_plan_id: string, data = {}) => {
    const task = await addTask(data);
    await mocks.harvest_taskFactory({ promisedTask: Promise.resolve([task]) });
    await mocks.management_tasksFactory({
      promisedTask: Promise.resolve([task]),
      promisedPlantingManagementPlan: Promise.resolve([{ planting_management_plan_id }]),
    });
    return task;
  };

  const addActivePlanWithHarvestTask = async (taskData = {}) => {
    const { noVariety } = await addFarmCrop();
    const plan = await addPlan(noVariety.crop_variety_id, { start_date: PAST });
    const row = await addPlantingRow(plan.management_plan_id);
    return addHarvestTask(row.planting_management_plan_id, taskData);
  };

  const findFarmCrop = (body: FarmCropWithCounts[], crop: Crop) =>
    body.find(({ crop_id }) => crop_id === crop.crop_id);

  beforeEach(async () => {
    ({ mainFarm: farm, user: owner } = await returnUserFarms(1));
  });

  afterEach(async () => {
    await tableCleanup(knex);
  });

  afterAll(async () => {
    await knex.destroy();
  });

  describe('GET /farm_crop', () => {
    describe('Access', () => {
      test('All roles should be able to get the farm crops', async () => {
        const { farmCrop } = await addFarmCrop();

        for (const roleId of [1, 2, 3, 5]) {
          const [{ user_id }] = await mocks.userFarmFactory({
            promisedFarm: Promise.resolve([farm]),
            roleId,
          });

          const res = await getRequest({ user_id });

          expect(res.status).toBe(200);
          expect(res.body).toEqual([expect.objectContaining({ id: farmCrop.id })]);
        }
      });

      test('Should return 403 for a user with no role on the farm', async () => {
        const [stranger] = await mocks.usersFactory();

        const res = await getRequest({ user_id: stranger.user_id });

        expect(res.status).toBe(403);
      });
    });

    describe('Farm crops', () => {
      test("Should return the farm's crops and not another farm's", async () => {
        const { crop, farmCrop } = await addFarmCrop();
        const [otherFarm] = await mocks.farmFactory();
        await addFarmCrop(otherFarm);

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);
        expect(res.body[0]).toMatchObject({
          id: farmCrop.id,
          crop_id: crop.crop_id,
          crop_translation_key: crop.crop_translation_key,
          crop_photo_url: crop.crop_photo_url,
          archived: false,
          archived_at: null,
        });
      });

      test('Should not return a deleted farm crop', async () => {
        const { farmCrop } = await addFarmCrop();
        await knex('farm_crop').where({ id: farmCrop.id }).update({ deleted: true });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
      });

      test('Should return an archived farm crop marked archived', async () => {
        const { farmCrop } = await addFarmCrop();
        await knex('farm_crop').where({ id: farmCrop.id }).update({ archived_at: new Date() });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body).toHaveLength(1);
        expect(res.body[0].id).toBe(farmCrop.id);
        expect(res.body[0].archived).toBe(true);
        expect(res.body[0].archived_at).not.toBeNull();
      });

      test('Should return an empty list for a farm with no farm crops', async () => {
        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
      });
    });

    describe('Varieties', () => {
      test('Should list varieties without the no-variety row or a deleted variety', async () => {
        const { crop } = await addFarmCrop();
        const variety = await addVariety(crop, { harvest_days: 42 });
        await addVariety(crop, { deleted: true });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].varieties).toEqual([
          { id: variety.crop_variety_id, name: variety.crop_variety_name, days_to_harvest: 42 },
        ]);
      });
    });

    describe('Counts', () => {
      test('Should count plantings by status', async () => {
        const { crop, noVariety } = await addFarmCrop();
        const variety = await addVariety(crop);
        await addPlan(noVariety.crop_variety_id, { start_date: FUTURE });
        await addPlan(noVariety.crop_variety_id, { start_date: PAST });
        await addPlan(variety.crop_variety_id, { start_date: PAST, complete_date: PAST });
        await addPlan(variety.crop_variety_id, { start_date: PAST, abandon_date: PAST });
        await addPlan(noVariety.crop_variety_id, { start_date: PAST, deleted: true });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].counts).toEqual({ active: 1, planned: 1, past: 2, needs_update: 0 });
      });

      test('Should count a plan on its own crop only, and a crop with no plans as all 0', async () => {
        const { crop: plannedCrop, noVariety } = await addFarmCrop();
        const { crop: emptyCrop } = await addFarmCrop();
        await addPlan(noVariety.crop_variety_id, { start_date: PAST });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(findFarmCrop(res.body, plannedCrop)?.counts).toEqual({
          active: 1,
          planned: 0,
          past: 0,
          needs_update: 0,
        });
        expect(findFarmCrop(res.body, emptyCrop)?.counts).toEqual({
          active: 0,
          planned: 0,
          past: 0,
          needs_update: 0,
        });
      });
    });

    describe('Needs update', () => {
      test('Should count an Active plan with an open Harvest task due 31 days ago', async () => {
        await addActivePlanWithHarvestTask({ due_date: daysAgo(31) });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].counts).toEqual({ active: 1, planned: 0, past: 0, needs_update: 1 });
      });

      test.each([
        ['completed', { due_date: daysAgo(31), complete_date: daysAgo(1) }],
        ['abandoned', { due_date: daysAgo(31), abandon_date: daysAgo(1) }],
        ['deleted', { due_date: daysAgo(31), deleted: true }],
        ['due 10 days ago', { due_date: daysAgo(10) }],
      ])('Should not count a plan whose Harvest task is %s', async (_label, taskData) => {
        await addActivePlanWithHarvestTask(taskData);

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].counts.needs_update).toBe(0);
      });

      test('Should count a plan with an open Seeding task', async () => {
        const { noVariety } = await addFarmCrop();
        const plan = await addPlan(noVariety.crop_variety_id, { start_date: FUTURE });
        const row = await addPlantingRow(plan.management_plan_id);
        const task = await addTask({ due_date: daysAgo(31) });
        await mocks.plant_taskFactory(
          { promisedTask: Promise.resolve([task]) },
          { planting_management_plan_id: row.planting_management_plan_id },
        );

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].counts).toEqual({ active: 0, planned: 1, past: 0, needs_update: 1 });
      });

      test('Should count a plan with an open Transplant task', async () => {
        const { noVariety } = await addFarmCrop();
        const plan = await addPlan(noVariety.crop_variety_id, { start_date: PAST });
        const nurseryRow = await addPlantingRow(plan.management_plan_id);
        const finalRow = await addPlantingRow(plan.management_plan_id);
        const task = await addTask({ due_date: daysAgo(31) });
        await mocks.transplant_taskFactory({
          promisedTask: Promise.resolve([task]),
          promisedMgtPlan: Promise.resolve([finalRow]),
          promisedPrevMgtPlan: Promise.resolve([nurseryRow]),
        });

        const res = await getRequest();

        expect(res.status).toBe(200);
        expect(res.body[0].counts).toEqual({ active: 1, planned: 0, past: 0, needs_update: 1 });
      });
    });
  });

  describe('GET /farm_crop/:id', () => {
    const getOneRequest = (
      id: number,
      { user_id = owner.user_id, farm_id = farm.farm_id }: Partial<HeadersParams> = {},
    ) =>
      chai.request(server).get(`/farm_crop/${id}`).set('user_id', user_id).set('farm_id', farm_id);

    test('Should return a catalogue crop with its details and varieties', async () => {
      const [crop]: Crop[] = await mocks.cropFactory(
        {
          promisedFarm: Promise.resolve([{ farm_id: null }]),
          createdUser: Promise.resolve([owner]),
        },
        mocks.fakeCrop({
          crop_genus: 'Solanum',
          crop_specie: 'lycopersicum',
          crop_group: 'Vegetables and melons',
        }),
      );
      const farmCrop = await knex.transaction((trx) =>
        createFarmCrop(trx, owner.user_id, {
          farm_id: farm.farm_id,
          crop_id: crop.crop_id,
          lifecycle: CropLifecycleType.ANNUAL,
        }),
      );
      const variety = await addVariety(crop, { harvest_days: 42 });

      const res = await getOneRequest(farmCrop.id);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: farmCrop.id,
        crop_id: crop.crop_id,
        crop_translation_key: crop.crop_translation_key,
        crop_photo_url: crop.crop_photo_url,
        custom: false,
        genus: 'Solanum',
        species: 'lycopersicum',
        crop_group: 'Vegetables and melons',
        varieties: [
          { id: variety.crop_variety_id, name: variety.crop_variety_name, days_to_harvest: 42 },
        ],
      });
      expect(res.body).not.toHaveProperty('counts');
    });

    test('Should mark a custom crop custom', async () => {
      const { farmCrop } = await addFarmCrop();

      const res = await getOneRequest(farmCrop.id);

      expect(res.status).toBe(200);
      expect(res.body.custom).toBe(true);
    });

    test('Should return an archived farm crop', async () => {
      const { farmCrop } = await addFarmCrop();
      await knex('farm_crop').where({ id: farmCrop.id }).update({ archived_at: new Date() });

      const res = await getOneRequest(farmCrop.id);

      expect(res.status).toBe(200);
      expect(res.body.archived).toBe(true);
    });

    test('Should return 404 for a deleted farm crop', async () => {
      const { farmCrop } = await addFarmCrop();
      await knex('farm_crop').where({ id: farmCrop.id }).update({ deleted: true });

      const res = await getOneRequest(farmCrop.id);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'Farm crop not found' });
    });

    test("Should return 403 for another farm's farm crop", async () => {
      const [otherFarm] = await mocks.farmFactory();
      const { farmCrop } = await addFarmCrop(otherFarm);

      const res = await getOneRequest(farmCrop.id);

      expect(res.status).toBe(403);
    });

    test('Should return 200 for a worker', async () => {
      const { farmCrop } = await addFarmCrop();
      const [{ user_id }] = await mocks.userFarmFactory({
        promisedFarm: Promise.resolve([farm]),
        roleId: 3,
      });

      const res = await getOneRequest(farmCrop.id, { user_id });

      expect(res.status).toBe(200);
    });
  });

  describe('POST /farm_crop', () => {
    const HS_CODE_ID = '70200';

    const postRequest = (
      data: object,
      { user_id = owner.user_id, farm_id = farm.farm_id }: Partial<HeadersParams> = {},
    ) =>
      chai
        .request(server)
        .post('/farm_crop')
        .set('user_id', user_id)
        .set('farm_id', farm_id)
        .send(data);

    const addCatalogueCrop = async (data = {}) => {
      const [crop]: Crop[] = await mocks.cropFactory(
        {
          promisedFarm: Promise.resolve([{ farm_id: null }]),
          createdUser: Promise.resolve([owner]),
        },
        mocks.fakeCrop({ hs_code_id: HS_CODE_ID, ...data }),
      );
      return crop;
    };

    const fields = { lifecycle: 'ANNUAL', can_be_cover_crop: false, days_to_harvest: 80 };

    const farmCropRows = () => knex('farm_crop').where({ farm_id: farm.farm_id });
    const varietyRows = () => knex('crop_variety').where({ farm_id: farm.farm_id });
    const customCropRows = () => knex('crop').where({ farm_id: farm.farm_id });

    describe('Catalogue crop', () => {
      test('Should add the farm crop and its no-variety row', async () => {
        const crop = await addCatalogueCrop();

        const res = await postRequest({ crop_id: crop.crop_id, ...fields });

        expect(res.status).toBe(201);
        const [farmCrop] = await farmCropRows();
        expect(farmCrop).toMatchObject({
          crop_id: crop.crop_id,
          lifecycle: 'ANNUAL',
          can_be_cover_crop: false,
          days_to_harvest: 80,
          hs_code_id: HS_CODE_ID,
        });
        const varieties = await varietyRows();
        expect(varieties).toHaveLength(1);
        expect(varieties[0]).toMatchObject({
          crop_id: crop.crop_id,
          represents_crop: true,
          crop_variety_name: crop.crop_common_name,
          crop_variety_photo_url: crop.crop_photo_url,
          harvest_days: 80,
          hs_code_id: HS_CODE_ID,
        });
        expect(res.body).toMatchObject({
          id: farmCrop.id,
          crop_id: crop.crop_id,
          crop_translation_key: crop.crop_translation_key,
          crop_photo_url: crop.crop_photo_url,
          lifecycle: 'ANNUAL',
          can_be_cover_crop: false,
          days_to_harvest: 80,
          hs_code_id: HS_CODE_ID,
          archived: false,
          custom: false,
          genus: crop.crop_genus,
          species: crop.crop_specie,
          crop_group: crop.crop_group,
          varieties: [],
        });
        expect(res.body).not.toHaveProperty('counts');

        const list = await getRequest();
        expect(findFarmCrop(list.body, crop)).toMatchObject({ id: farmCrop.id });
      });
    });

    describe('Custom crop', () => {
      test('Should add a crop row, the farm crop and its no-variety row', async () => {
        const crop_photo_url = 'https://example.com/ground-cherry.webp';

        const res = await postRequest({ name: ' Ground cherry ', crop_photo_url, ...fields });

        expect(res.status).toBe(201);
        const [crop] = await customCropRows();
        expect(crop).toMatchObject({
          crop_common_name: 'Ground cherry',
          crop_translation_key: 'Ground cherry',
          user_added: true,
          crop_photo_url,
        });
        const [farmCrop] = await farmCropRows();
        expect(farmCrop).toMatchObject({ crop_id: crop.crop_id, hs_code_id: null });
        const varieties = await varietyRows();
        expect(varieties).toHaveLength(1);
        expect(varieties[0]).toMatchObject({
          crop_id: crop.crop_id,
          represents_crop: true,
          crop_variety_photo_url: crop_photo_url,
        });
        expect(res.body).toMatchObject({
          crop_id: crop.crop_id,
          custom: true,
          genus: null,
          species: null,
          crop_group: null,
          varieties: [],
        });
      });

      test('Should give the default photo when none is sent', async () => {
        const res = await postRequest({ name: 'Ground cherry', ...fields });

        expect(res.status).toBe(201);
        const [crop] = await customCropRows();
        expect(crop.crop_photo_url).toContain('default');
      });
    });

    describe('Crop not found', () => {
      test("Should refuse a custom crop by crop_id, this farm's or another farm's", async () => {
        const [otherFarm] = await mocks.farmFactory();
        for (const onFarm of [farm, otherFarm]) {
          const [crop]: Crop[] = await mocks.cropFactory({
            promisedFarm: Promise.resolve([onFarm]),
            createdUser: Promise.resolve([owner]),
          });

          const res = await postRequest({ crop_id: crop.crop_id, ...fields });

          expect(res.status).toBe(400);
          expect(res.body).toEqual({ error: 'Crop not found' });
        }
      });
    });

    describe('Duplicates', () => {
      test('Should refuse a catalogue crop already on the farm', async () => {
        const crop = await addCatalogueCrop();
        await postRequest({ crop_id: crop.crop_id, ...fields });

        const res = await postRequest({ crop_id: crop.crop_id, ...fields });

        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: 'Crop already on farm' });
        expect(await farmCropRows()).toHaveLength(1);
      });

      test('Should refuse a custom name differing only in case and spaces', async () => {
        await postRequest({ name: 'Ground cherry', ...fields });

        const res = await postRequest({ name: '  GROUND CHERRY ', ...fields });

        expect(res.status).toBe(409);
        expect(await customCropRows()).toHaveLength(1);
      });

      test("Should refuse a custom name equal to a catalogue farm crop's name", async () => {
        const crop = await addCatalogueCrop({ crop_common_name: 'Tomato' });
        await postRequest({ crop_id: crop.crop_id, ...fields });

        const res = await postRequest({ name: 'tomato', ...fields });

        expect(res.status).toBe(409);
        expect(await customCropRows()).toHaveLength(0);
      });

      test('Should refuse a crop whose farm crop is archived', async () => {
        const crop = await addCatalogueCrop();
        await postRequest({ crop_id: crop.crop_id, ...fields });
        await farmCropRows().update({ archived_at: new Date() });

        const res = await postRequest({ crop_id: crop.crop_id, ...fields });

        expect(res.status).toBe(409);
      });

      test('Should add a new farm crop when the earlier one was deleted', async () => {
        const crop = await addCatalogueCrop();
        const first = await postRequest({ crop_id: crop.crop_id, ...fields });
        await farmCropRows().update({ deleted: true });
        await varietyRows().update({ deleted: true });

        const res = await postRequest({ crop_id: crop.crop_id, ...fields });

        expect(res.status).toBe(201);
        expect(res.body.id).not.toBe(first.body.id);
        expect(await farmCropRows().where({ id: first.body.id }).first()).toMatchObject({
          deleted: true,
        });
        expect(await farmCropRows().where({ deleted: false })).toHaveLength(1);
      });
    });

    describe('Validation', () => {
      test.each([
        ['neither crop_id nor name', { ...fields }],
        ['both crop_id and name', { crop_id: 1, name: 'Ground cherry', ...fields }],
        ['a blank name', { name: '   ', ...fields }],
        ['no lifecycle', { name: 'Ground cherry', can_be_cover_crop: false }],
        ['a null lifecycle', { name: 'Ground cherry', ...fields, lifecycle: null }],
        ['no can_be_cover_crop', { name: 'Ground cherry', lifecycle: 'ANNUAL' }],
        ['a negative days_to_harvest', { name: 'Ground cherry', ...fields, days_to_harvest: -1 }],
      ])('Should refuse %s', async (_, data) => {
        const res = await postRequest(data);

        expect(res.status).toBe(400);
      });

      test('Should refuse crop_photo_url with crop_id', async () => {
        const crop = await addCatalogueCrop();

        const res = await postRequest({
          crop_id: crop.crop_id,
          crop_photo_url: 'https://example.com/a.webp',
          ...fields,
        });

        expect(res.status).toBe(400);
      });

      test('Should accept null name and crop_photo_url with crop_id', async () => {
        const crop = await addCatalogueCrop();

        const res = await postRequest({
          crop_id: crop.crop_id,
          name: null,
          crop_photo_url: null,
          ...fields,
        });

        expect(res.status).toBe(201);
      });
    });

    describe('Rollback', () => {
      test('Should leave no farm crop when the no-variety insert fails', async () => {
        const crop = await addCatalogueCrop();
        await mocks.crop_varietyFactory(
          { promisedFarm: Promise.resolve([farm]), promisedCrop: Promise.resolve([crop]) },
          mocks.fakeCropVariety({ represents_crop: true }),
        );

        const res = await postRequest({ crop_id: crop.crop_id, ...fields });

        expect(res.status).toBe(409);
        expect(await farmCropRows()).toHaveLength(0);
        expect(await varietyRows()).toHaveLength(1);
      });

      test('Should leave no custom crop row when the farm crop insert fails', async () => {
        const res = await postRequest({ name: 'Ground cherry', ...fields, lifecycle: 'BIENNIAL' });

        expect(res.status).toBe(400);
        expect(await customCropRows()).toHaveLength(0);
        expect(await farmCropRows()).toHaveLength(0);
      });
    });

    describe('Access', () => {
      test('Should return 403 for a worker', async () => {
        const crop = await addCatalogueCrop();
        const userFarmIds = await createUserFarmIds(3);

        const res = await postRequest({ crop_id: crop.crop_id, ...fields }, userFarmIds);

        expect(res.status).toBe(403);
      });
    });
  });
});
