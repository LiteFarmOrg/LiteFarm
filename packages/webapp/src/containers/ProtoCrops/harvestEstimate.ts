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
import { LogStartingFrom, ProtoFarmCrop } from '../../store/api/cropPlanProtoApi';
import { addDays, transplantOffsetOf } from './common';

export const daysOf = (farmCrop: ProtoFarmCrop | undefined, variety_id: string | null) => {
  const variety = variety_id
    ? farmCrop?.varieties.find((other) => other.id === variety_id)
    : undefined;
  return variety?.days_to_harvest ?? farmCrop?.days_to_harvest ?? null;
};

export const estimateHarvest = (
  farmCrop: ProtoFarmCrop | undefined,
  variety_id: string | null,
  starting_from: LogStartingFrom,
  sowing: string,
  transplant: string,
) => {
  const days = daysOf(farmCrop, variety_id);
  const transplanted = starting_from === 'SEED_TRANSPLANT';
  const from = transplanted ? transplant : sowing;
  if (days == null || !from) {
    return null;
  }
  const offset = !transplanted && farmCrop ? transplantOffsetOf(farmCrop) : 0;
  return addDays(from.slice(0, 10), days + offset);
};
