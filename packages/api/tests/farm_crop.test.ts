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
import { HeadersParams } from './types.js';
import { Crop, Farm, User } from '../src/models/types.js';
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
      createFarmCrop(trx, owner.user_id, { farm_id: onFarm.farm_id, crop_id: crop.crop_id }),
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
});
