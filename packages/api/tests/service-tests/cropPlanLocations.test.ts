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
  PlantingManagementPlanRow,
  TransplantTaskRow,
} from '../../src/services/cropPlan/locations.js';

const completedOn = (date: string): TransplantTaskRow => ({
  task: { complete_date: new Date(date) },
});

const notCompleted: TransplantTaskRow = { task: { complete_date: null } };

const row = (overrides: Partial<PlantingManagementPlanRow> = {}): PlantingManagementPlanRow => ({
  is_final_planting_management_plan: true,
  location_id: 'final-location',
  pin_coordinate: null,
  share_percent: null,
  share_set_by_user: false,
  transplant_task: null,
  ...overrides,
});

const nurseryRow = row({
  is_final_planting_management_plan: false,
  location_id: 'nursery-location',
});

const taskListRow = (transplant_task: TransplantTaskRow, location_id = 'later-location') =>
  row({ is_final_planting_management_plan: null, location_id, transplant_task });

describe('getNurseryAndFinal', () => {
  test('one row is the final location with no nursery', () => {
    expect(getNurseryAndFinal([row({ share_percent: 33.33, share_set_by_user: true })])).toEqual({
      nursery: null,
      final: {
        location_id: 'final-location',
        share_percent: 33.33,
        share_set_by_user: true,
        pin: null,
      },
    });
  });

  test('a transplanted plan has a nursery and a final location', () => {
    const result = getNurseryAndFinal([
      nurseryRow,
      row({ transplant_task: completedOn('2026-05-03') }),
    ]);
    expect(result.nursery).toEqual({
      location_id: 'nursery-location',
      share_percent: 0,
      share_set_by_user: false,
      pin: null,
    });
    expect(result.final.location_id).toBe('final-location');
  });

  test('the original transplant not yet completed keeps the planned final location', () => {
    const result = getNurseryAndFinal([nurseryRow, row({ transplant_task: notCompleted })]);
    expect(result.nursery?.location_id).toBe('nursery-location');
    expect(result.final.location_id).toBe('final-location');
  });

  test('a completed task-list transplant is the final location', () => {
    const result = getNurseryAndFinal([row(), taskListRow(completedOn('2026-07-01'))]);
    expect(result.nursery).toBeNull();
    expect(result.final.location_id).toBe('later-location');
  });

  test('a task-list transplant not yet completed is not the final location', () => {
    const result = getNurseryAndFinal([
      nurseryRow,
      row({ transplant_task: completedOn('2026-05-03') }),
      taskListRow(notCompleted),
    ]);
    expect(result.final.location_id).toBe('final-location');
  });

  test('the latest completed transplant wins', () => {
    const result = getNurseryAndFinal([
      nurseryRow,
      row({ transplant_task: completedOn('2026-08-01') }),
      taskListRow(completedOn('2026-07-01')),
    ]);
    expect(result.final.location_id).toBe('final-location');
  });

  test('a completed task-list transplant out of the nursery beats the original one not completed', () => {
    const result = getNurseryAndFinal([
      nurseryRow,
      row({ transplant_task: notCompleted }),
      taskListRow(completedOn('2025-04-30')),
    ]);
    expect(result.nursery?.location_id).toBe('nursery-location');
    expect(result.final.location_id).toBe('later-location');
  });

  test('a tie between completed transplants picks a transplant destination', () => {
    const result = getNurseryAndFinal([
      row(),
      taskListRow(completedOn('2026-07-01')),
      taskListRow(completedOn('2026-07-01')),
    ]);
    expect(result.final.location_id).toBe('later-location');
  });

  test('no transplant task picks the row marked final', () => {
    const result = getNurseryAndFinal([
      row({ is_final_planting_management_plan: null, location_id: 'later-location' }),
      row(),
    ]);
    expect(result.nursery).toBeNull();
    expect(result.final.location_id).toBe('final-location');
  });

  test('a pin with no location is the final pin', () => {
    const pin = { lat: 49.26, lng: -123.25 };
    expect(getNurseryAndFinal([row({ location_id: null, pin_coordinate: pin })]).final).toEqual({
      location_id: null,
      share_percent: 100,
      share_set_by_user: false,
      pin,
    });
  });

  test('a pin with no location can be the nursery', () => {
    const pin = { lat: 49.26, lng: -123.25 };
    const result = getNurseryAndFinal([
      row({ is_final_planting_management_plan: false, location_id: null, pin_coordinate: pin }),
      row({ transplant_task: notCompleted }),
    ]);
    expect(result.nursery).toEqual({
      location_id: null,
      share_percent: 0,
      share_set_by_user: false,
      pin,
    });
    expect(result.final.pin).toBeNull();
  });

  test('an empty share is read as the whole location, not set by the farmer', () => {
    const { final } = getNurseryAndFinal([row({ share_percent: null, share_set_by_user: true })]);
    expect(final.share_percent).toBe(100);
    expect(final.share_set_by_user).toBe(false);
  });

  test('an empty nursery share is read as none of the location, not set by the farmer', () => {
    const { nursery } = getNurseryAndFinal([
      row({ is_final_planting_management_plan: false, share_set_by_user: true }),
      row({ transplant_task: notCompleted }),
    ]);
    expect(nursery?.share_percent).toBe(0);
    expect(nursery?.share_set_by_user).toBe(false);
  });

  test('a completed task-list transplant destination with an empty share is read as the whole location', () => {
    const { final } = getNurseryAndFinal([
      nurseryRow,
      row({ transplant_task: notCompleted }),
      taskListRow(completedOn('2026-07-01')),
    ]);
    expect(final.location_id).toBe('later-location');
    expect(final.share_percent).toBe(100);
  });
});
