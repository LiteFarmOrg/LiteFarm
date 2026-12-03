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

import { getPlantingStatus, PlanStatusRow } from '../../src/services/cropPlan/status.js';

const TODAY = '2026-11-24';

const plan = (
  overrides: Partial<PlanStatusRow> = {},
  already_in_ground = false,
): PlanStatusRow => ({
  start_date: null,
  complete_date: null,
  abandon_date: null,
  crop_management_plan: { already_in_ground },
  ...overrides,
});

describe('getPlantingStatus', () => {
  test('is PLANNED with no dates', () => {
    expect(getPlantingStatus(plan(), TODAY)).toBe('PLANNED');
  });

  test('is PLANNED when the start date is in the future', () => {
    expect(getPlantingStatus(plan({ start_date: new Date('2026-12-01') }), TODAY)).toBe('PLANNED');
  });

  test('is ACTIVE when the start date is today', () => {
    expect(getPlantingStatus(plan({ start_date: new Date(TODAY) }), TODAY)).toBe('ACTIVE');
  });

  test('is ACTIVE when already in the ground with no start date', () => {
    expect(getPlantingStatus(plan({}, true), TODAY)).toBe('ACTIVE');
  });

  test('is PLANNED when already in the ground with a future start date', () => {
    expect(getPlantingStatus(plan({ start_date: new Date('2026-12-01') }, true), TODAY)).toBe(
      'PLANNED',
    );
  });

  test('is HARVESTED or ABANDONED when already in the ground with no start date and ended', () => {
    expect(getPlantingStatus(plan({ complete_date: new Date('2026-11-01') }, true), TODAY)).toBe(
      'HARVESTED',
    );
    expect(getPlantingStatus(plan({ abandon_date: new Date('2026-11-01') }, true), TODAY)).toBe(
      'ABANDONED',
    );
  });

  test('is HARVESTED when the complete date is on or before today', () => {
    expect(
      getPlantingStatus(
        plan({ start_date: new Date('2026-05-01'), complete_date: new Date(TODAY) }),
        TODAY,
      ),
    ).toBe('HARVESTED');
  });

  test('is ACTIVE when started and the complete date is in the future', () => {
    expect(
      getPlantingStatus(
        plan({ start_date: new Date('2026-05-01'), complete_date: new Date('2026-12-01') }),
        TODAY,
      ),
    ).toBe('ACTIVE');
  });

  test('is ABANDONED when the abandon date is on or before today', () => {
    expect(getPlantingStatus(plan({ abandon_date: new Date('2026-11-01') }), TODAY)).toBe(
      'ABANDONED',
    );
  });

  test('is ABANDONED before HARVESTED when both dates have passed', () => {
    expect(
      getPlantingStatus(
        plan({ complete_date: new Date('2026-10-01'), abandon_date: new Date('2026-11-01') }),
        TODAY,
      ),
    ).toBe('ABANDONED');
  });

  test('is HARVESTED when the abandon date is in the future and the complete date has passed', () => {
    expect(
      getPlantingStatus(
        plan({ complete_date: new Date('2026-11-01'), abandon_date: new Date('2026-12-01') }),
        TODAY,
      ),
    ).toBe('HARVESTED');
  });

  test('is ACTIVE when started and the abandon date is in the future', () => {
    expect(
      getPlantingStatus(
        plan({ start_date: new Date('2026-05-01'), abandon_date: new Date('2026-12-01') }),
        TODAY,
      ),
    ).toBe('ACTIVE');
  });
});
