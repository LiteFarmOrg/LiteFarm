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
  getPlantingStatus,
  ManagementPlanStatusGraph,
} from '../../src/services/cropPlan/status.js';

const TODAY = '2026-11-24';
const EARLIER_PAST = new Date('2026-10-01');
const PAST = new Date('2026-11-01');
const FUTURE = new Date('2026-12-01');

const plan = (overrides: Partial<ManagementPlanStatusGraph> = {}): ManagementPlanStatusGraph => ({
  start_date: null,
  complete_date: null,
  abandon_date: null,
  crop_management_plan: { already_in_ground: false },
  ...overrides,
});

const statusOf = (overrides: Partial<ManagementPlanStatusGraph> = {}) =>
  getPlantingStatus(plan(overrides), TODAY);

const inGround = { crop_management_plan: { already_in_ground: true } };

describe('getPlantingStatus', () => {
  test('is ABANDONED when the abandon date is on or before today', () => {
    expect(statusOf({ abandon_date: PAST })).toBe('ABANDONED');
  });

  test('is ABANDONED before HARVESTED when both dates have passed', () => {
    expect(statusOf({ complete_date: EARLIER_PAST, abandon_date: PAST })).toBe('ABANDONED');
  });

  test('is ABANDONED when already in the ground with no start date and abandoned', () => {
    expect(statusOf({ ...inGround, abandon_date: PAST })).toBe('ABANDONED');
  });

  test('is HARVESTED when the complete date is on or before today', () => {
    expect(statusOf({ start_date: PAST, complete_date: new Date(TODAY) })).toBe('HARVESTED');
  });

  test('is HARVESTED when the abandon date is in the future and the complete date has passed', () => {
    expect(statusOf({ complete_date: PAST, abandon_date: FUTURE })).toBe('HARVESTED');
  });

  test('is HARVESTED when already in the ground with no start date and completed', () => {
    expect(statusOf({ ...inGround, complete_date: PAST })).toBe('HARVESTED');
  });

  test('is ACTIVE when the start date is today', () => {
    expect(statusOf({ start_date: new Date(TODAY) })).toBe('ACTIVE');
  });

  test('is ACTIVE when started and the complete date is in the future', () => {
    expect(statusOf({ start_date: PAST, complete_date: FUTURE })).toBe('ACTIVE');
  });

  test('is ACTIVE when started and the abandon date is in the future', () => {
    expect(statusOf({ start_date: PAST, abandon_date: FUTURE })).toBe('ACTIVE');
  });

  test('is ACTIVE when already in the ground with no start date', () => {
    expect(statusOf(inGround)).toBe('ACTIVE');
  });

  test('is PLANNED with no dates', () => {
    expect(statusOf()).toBe('PLANNED');
  });

  test('is PLANNED when the start date is in the future', () => {
    expect(statusOf({ start_date: FUTURE })).toBe('PLANNED');
  });

  test('is PLANNED when already in the ground with a future start date', () => {
    expect(statusOf({ ...inGround, start_date: FUTURE })).toBe('PLANNED');
  });
});
