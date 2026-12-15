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
import CropVarietyModel from '../../models/cropVarietyModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import type { CropVarietyRecord, FarmCropRecord } from '../../services/cropPlan/readMapping.js';
import { LiteFarmRequest } from '../../types.js';
import { checkAndTrimString, compareUpperCaseTrim } from '../../util/util.js';

export interface AddVarietyBody {
  farm_crop_id?: number;
  name?: string | null;
  days_to_harvest?: number | null;
  photo_url?: string;
}

export function checkAddVariety() {
  return (
    req: LiteFarmRequest<unknown, unknown, unknown, AddVarietyBody>,
    res: Response,
    next: NextFunction,
  ) => {
    const { farm_crop_id, name, days_to_harvest } = req.body;

    if (!Number.isInteger(farm_crop_id)) {
      return res.status(400).json({ error: 'farm_crop_id must be an integer' });
    }
    const trimmedName = checkAndTrimString(name);
    if (!trimmedName) {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    if (typeof days_to_harvest === 'number' && days_to_harvest < 0) {
      return res.status(400).json({ error: 'days_to_harvest must not be negative' });
    }

    req.body.name = trimmedName;

    next();
  };
}

export function checkVarietyNotOnFarmCrop() {
  return async (
    req: LiteFarmRequest<unknown, unknown, unknown, AddVarietyBody>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { farm_crop_id, name } = req.body;

      /* @ts-expect-error known issue with models */
      const farmCrop: FarmCropRecord = await FarmCropModel.query().findById(farm_crop_id);

      /* @ts-expect-error known issue with models */
      const varieties: CropVarietyRecord[] = await CropVarietyModel.query()
        .whereNotDeleted()
        .where({ farm_id: farmCrop.farm_id, crop_id: farmCrop.crop_id, represents_crop: false });

      if (varieties.some((variety) => compareUpperCaseTrim(variety.crop_variety_name, name!))) {
        return res.status(409).json({ error: 'Variety already on crop' });
      }

      next();
    } catch (error) {
      console.error(error);
      return res.status(500).json({ error });
    }
  };
}
