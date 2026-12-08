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

import FarmModel from '../../models/farmModel.js';
import { getLocalDateString } from '../../util/date.js';

// Status is worked out on the server, which runs in UTC, so "today" has to come from the farm's offset
export const getFarmToday = async (farm_id: string): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farm: { utc_offset: number | null } = await FarmModel.query()
    .findById(farm_id)
    .select('utc_offset');
  return getLocalDateString(farm.utc_offset ?? 0);
};
