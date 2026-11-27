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

import type { PlantingStatus } from './types.js';

type DateValue = string | Date | null | undefined;

export interface PlanStatusRow {
  start_date: DateValue;
  complete_date: DateValue;
  abandon_date: DateValue;
  crop_management_plan: {
    already_in_ground: boolean;
  };
}

const toDateString = (value: string | Date): string => {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
};

const isOnOrBefore = (value: DateValue, today: string): boolean => {
  if (!value) {
    return false;
  }
  return toDateString(value) <= today;
};

// Simplifies the current status logic, which checks each status separately (managementPlanSlice.js).
// The first matching rule wins; results differ only on dates the current webapp doesn't permit
export const getPlantingStatus = (plan: PlanStatusRow, today: string): PlantingStatus => {
  if (isOnOrBefore(plan.abandon_date, today)) {
    return 'ABANDONED';
  }
  if (isOnOrBefore(plan.complete_date, today)) {
    return 'HARVESTED';
  }
  if (isOnOrBefore(plan.start_date, today)) {
    return 'ACTIVE';
  }
  // Change from the current webapp, which shows a plan with no start_date as Planned even when it
  // was logged as already in the ground. Here we assume "in ground" means Active
  if (plan.crop_management_plan.already_in_ground && !plan.start_date) {
    return 'ACTIVE';
  }
  return 'PLANNED';
};
