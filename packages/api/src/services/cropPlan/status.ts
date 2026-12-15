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

import { PlantingStatus } from './types.js';
import type { DateValue } from './types.js';
import { toDateString } from '../../util/date.js';

export interface ManagementPlanStatusGraph {
  start_date: DateValue;
  complete_date: DateValue;
  abandon_date: DateValue;
  crop_management_plan: {
    already_in_ground: boolean;
  };
}

const isOnOrBefore = (value: DateValue, cutoff: string): boolean => {
  const date = toDateString(value);
  return date !== null && date <= cutoff;
};

export const getPlantingStatus = (
  plan: ManagementPlanStatusGraph,
  today: string,
): PlantingStatus => {
  if (isOnOrBefore(plan.abandon_date, today)) {
    return PlantingStatus.ABANDONED;
  }
  if (isOnOrBefore(plan.complete_date, today)) {
    return PlantingStatus.HARVESTED;
  }
  if (isOnOrBefore(plan.start_date, today)) {
    return PlantingStatus.ACTIVE;
  }
  if (plan.crop_management_plan.already_in_ground && !plan.start_date) {
    return PlantingStatus.ACTIVE;
  }
  return PlantingStatus.PLANNED;
};
