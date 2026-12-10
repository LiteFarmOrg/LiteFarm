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
  getNurseryAndFinal,
  PlantingManagementPlanGraph,
  TransplantTaskGraph,
} from '../../src/services/cropPlan/locations.js';

const completedOn = (date: string): TransplantTaskGraph => ({
  task: { complete_date: new Date(date) },
});

const notCompleted: TransplantTaskGraph = { task: { complete_date: null } };

const FINAL_LOCATION = 'final-location';
const NURSERY_LOCATION = 'nursery-location';
const LATER_LOCATION = 'later-location';
const PIN = { lat: 49.26, lng: -123.25 };

const finalRow = (
  overrides: Partial<PlantingManagementPlanGraph> = {},
): PlantingManagementPlanGraph => ({
  is_final_planting_management_plan: true,
  location_id: FINAL_LOCATION,
  pin_coordinate: null,
  share_percent: null,
  ...overrides,
});

const nurseryRow = (
  overrides: Partial<PlantingManagementPlanGraph> = {},
): PlantingManagementPlanGraph => ({
  is_final_planting_management_plan: false,
  location_id: NURSERY_LOCATION,
  pin_coordinate: null,
  share_percent: null,
  ...overrides,
});

const taskListTransplantRow = (
  transplant_task: TransplantTaskGraph | null = null,
): PlantingManagementPlanGraph => ({
  is_final_planting_management_plan: null,
  location_id: LATER_LOCATION,
  pin_coordinate: null,
  share_percent: null,
  transplant_task,
});

describe('getNurseryAndFinal', () => {
  test('a plan with only a final row has no nursery', () => {
    expect(getNurseryAndFinal([finalRow({ share_percent: 33.33 })])).toEqual({
      nursery: null,
      final: {
        location_id: FINAL_LOCATION,
        share_percent: 33.33,
        pin: null,
      },
    });
  });

  test('a transplanted plan has a nursery and a final location', () => {
    const result = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: completedOn('2026-05-03') }),
    ]);
    expect(result.nursery).toEqual({
      location_id: NURSERY_LOCATION,
      share_percent: 0,
      pin: null,
    });
    expect(result.final.location_id).toBe(FINAL_LOCATION);
  });

  test('the original transplant not yet completed keeps the planned final location', () => {
    const result = getNurseryAndFinal([nurseryRow(), finalRow({ transplant_task: notCompleted })]);
    expect(result.nursery?.location_id).toBe(NURSERY_LOCATION);
    expect(result.final.location_id).toBe(FINAL_LOCATION);
  });

  test('a completed task-list transplant is the final location', () => {
    const result = getNurseryAndFinal([
      finalRow(),
      taskListTransplantRow(completedOn('2026-07-01')),
    ]);
    expect(result.nursery).toBeNull();
    expect(result.final.location_id).toBe(LATER_LOCATION);
  });

  test('a task-list transplant not yet completed is not the final location', () => {
    const result = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: completedOn('2026-05-03') }),
      taskListTransplantRow(notCompleted),
    ]);
    expect(result.final.location_id).toBe(FINAL_LOCATION);
  });

  test('the latest completed transplant wins', () => {
    const result = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: completedOn('2026-08-01') }),
      taskListTransplantRow(completedOn('2026-07-01')),
    ]);
    expect(result.final.location_id).toBe(FINAL_LOCATION);
  });

  test('a completed task-list transplant out of the nursery beats the original one not completed', () => {
    const result = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: notCompleted }),
      taskListTransplantRow(completedOn('2025-04-30')),
    ]);
    expect(result.nursery?.location_id).toBe(NURSERY_LOCATION);
    expect(result.final.location_id).toBe(LATER_LOCATION);
  });

  test('a tie between completed transplants picks a transplant destination', () => {
    const result = getNurseryAndFinal([
      finalRow(),
      taskListTransplantRow(completedOn('2026-07-01')),
      taskListTransplantRow(completedOn('2026-07-01')),
    ]);
    expect(result.final.location_id).toBe(LATER_LOCATION);
  });

  test('no transplant task picks the row marked final', () => {
    const result = getNurseryAndFinal([taskListTransplantRow(), finalRow()]);
    expect(result.nursery).toBeNull();
    expect(result.final.location_id).toBe(FINAL_LOCATION);
  });

  test('a pin with no location is the final pin', () => {
    expect(
      getNurseryAndFinal([finalRow({ location_id: null, pin_coordinate: PIN })]).final,
    ).toEqual({
      location_id: null,
      share_percent: 100,
      pin: PIN,
    });
  });

  test('a pin with no location can be the nursery', () => {
    const result = getNurseryAndFinal([
      nurseryRow({ location_id: null, pin_coordinate: PIN }),
      finalRow({ transplant_task: notCompleted }),
    ]);
    expect(result.nursery).toEqual({
      location_id: null,
      share_percent: 0,
      pin: PIN,
    });
    expect(result.final.pin).toBeNull();
  });

  test('an empty share is read as the whole location', () => {
    const { final } = getNurseryAndFinal([finalRow({ share_percent: null })]);
    expect(final.share_percent).toBe(100);
  });

  test('an empty nursery share is read as none of the location', () => {
    const { nursery } = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: notCompleted }),
    ]);
    expect(nursery?.share_percent).toBe(0);
  });

  test('a completed task-list transplant destination with an empty share is read as the whole location', () => {
    const { final } = getNurseryAndFinal([
      nurseryRow(),
      finalRow({ transplant_task: notCompleted }),
      taskListTransplantRow(completedOn('2026-07-01')),
    ]);
    expect(final.location_id).toBe(LATER_LOCATION);
    expect(final.share_percent).toBe(100);
  });
});
