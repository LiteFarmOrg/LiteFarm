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

import { Model } from 'objection';
import knex from '../../src/util/knex.js';
import { getFarmToday } from '../../src/services/cropPlan/farmToday.js';
import { tableCleanup } from '../testEnvironment.js';
import mocks from '../mock.factories.js';

const createFarmWithOffset = async (utc_offset: number | null) => {
  const [farm] = await mocks.farmFactory(mocks.fakeFarm({ utc_offset }));
  return farm;
};

const setNow = (iso: string) => {
  jest.spyOn(Date, 'now').mockReturnValue(new Date(iso).getTime());
};

beforeAll(() => {
  // This test does not load server.ts, so set the default knex instance here
  Model.knex(knex);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await tableCleanup(knex);
});

afterAll(async () => {
  await knex.destroy();
});

describe('getFarmToday', () => {
  test('returns the next day for a positive offset past UTC midnight', async () => {
    const farm = await createFarmWithOffset(10 * 60 * 60);
    setNow('2026-12-08T20:00:00Z');

    expect(await getFarmToday(farm.farm_id)).toBe('2026-12-09');
  });

  test('returns the previous day for a negative offset before UTC midnight', async () => {
    const farm = await createFarmWithOffset(-8 * 60 * 60);
    setNow('2026-12-08T03:00:00Z');

    expect(await getFarmToday(farm.farm_id)).toBe('2026-12-07');
  });

  test('returns the UTC day when the farm has no offset', async () => {
    const farm = await createFarmWithOffset(null);
    setNow('2026-12-08T23:30:00Z');

    expect(await getFarmToday(farm.farm_id)).toBe('2026-12-08');
  });
});
