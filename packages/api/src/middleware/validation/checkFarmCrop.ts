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
import CropModel from '../../models/cropModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import { Crop } from '../../models/types.js';
import { FarmCropData } from '../../services/cropPlan/farmCrop.js';
import type { FarmCropRecord } from '../../services/cropPlan/readMapping.js';
import { LiteFarmRequest } from '../../types.js';
import { notExactlyOneValue } from '../../util/middleware.js';
import { checkAndTrimString, compareUpperCaseTrim } from '../../util/util.js';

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

export function checkCropNotOnFarm() {
  return async (
    req: LiteFarmRequest<unknown, unknown, unknown, AddFarmCropBody>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { farm_id } = req.headers;
      const { crop_id, name } = req.body;

      if (crop_id !== undefined && crop_id !== null) {
        /* @ts-expect-error known issue with models */
        const crop = await CropModel.query()
          .findById(crop_id)
          .whereNotDeleted()
          .whereNull('farm_id');
        if (!crop) {
          return res.status(400).json({ error: 'Crop not found' });
        }
      }

      const farmCrops: (Pick<FarmCropRecord, 'crop_id'> & Pick<Crop, 'crop_common_name'>)[] =
        /* @ts-expect-error known issue with models */
        await FarmCropModel.query()
          .whereNotDeleted()
          .where('farm_crop.farm_id', farm_id)
          .joinRelated('crop')
          .select('farm_crop.crop_id', 'crop.crop_common_name');

      const isOnFarm = farmCrops.some((farmCrop) =>
        name ? compareUpperCaseTrim(farmCrop.crop_common_name, name) : farmCrop.crop_id === crop_id,
      );

      if (isOnFarm) {
        return res.status(409).json({ error: 'Crop already on farm' });
      }

      next();
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error });
    }
  };
}
