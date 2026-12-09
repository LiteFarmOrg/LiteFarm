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

import { NextFunction, Response } from 'express';
import { Crop } from '../../models/types.js';
import { FarmCropData } from '../../services/cropPlan/farmCrop.js';
import { LiteFarmRequest } from '../../types.js';
import { notExactlyOneValue } from '../../util/middleware.js';
import { checkAndTrimString } from '../../util/util.js';

export type AddFarmCropBody = Partial<
  Pick<FarmCropData, 'crop_id' | 'lifecycle' | 'can_be_cover_crop' | 'days_to_harvest'> &
    Pick<Crop, 'crop_photo_url'>
> & {
  name?: string | null;
};

export function checkAddFarmCrop() {
  return (
    req: LiteFarmRequest<unknown, unknown, unknown, AddFarmCropBody>,
    res: Response,
    next: NextFunction,
  ) => {
    const { crop_id, name, crop_photo_url, lifecycle, can_be_cover_crop, days_to_harvest } =
      req.body;

    // crop_id adds a catalogue crop; name a custom crop
    if (notExactlyOneValue([crop_id, name])) {
      return res.status(400).json({ error: 'Exactly one of crop_id and name is required' });
    }
    const trimmedName = checkAndTrimString(name);
    if (name !== undefined && !trimmedName) {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    if (crop_photo_url !== undefined && name === undefined) {
      return res.status(400).json({ error: 'crop_photo_url can only be sent with name' });
    }
    if (typeof days_to_harvest === 'number' && days_to_harvest < 0) {
      return res.status(400).json({ error: 'days_to_harvest must not be negative' });
    }

    // Move to FarmCropModel's required once the legacy endpoints are removed
    if (lifecycle === undefined) {
      return res.status(400).json({ error: 'lifecycle is required' });
    }
    if (can_be_cover_crop === undefined) {
      return res.status(400).json({ error: 'can_be_cover_crop is required' });
    }

    if (trimmedName) {
      req.body.name = trimmedName;
    }

    next();
  };
}
