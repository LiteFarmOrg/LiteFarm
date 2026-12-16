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
import ManagementPlanModel from '../../models/managementPlanModel.js';
import type { CropVarietyRecord, FarmCropRecord } from '../../services/cropPlan/readMapping.js';
import { LiteFarmRequest } from '../../types.js';
import { checkAndTrimString } from '../../util/util.js';

export interface AddVarietyBody {
  farm_crop_id?: number;
  name?: string;
  days_to_harvest?: number | null;
  photo_url?: string;
}

export interface EditVarietyBody {
  name?: string;
  days_to_harvest?: number | null;
  photo_url?: string | null;
}

export function checkAddVariety() {
  return (
    req: LiteFarmRequest<unknown, unknown, unknown, AddVarietyBody>,
    res: Response,
    next: NextFunction,
  ) => {
    const { farm_crop_id, name, days_to_harvest, photo_url } = req.body;

    if (!Number.isInteger(farm_crop_id)) {
      return res.status(400).json({ error: 'farm_crop_id must be an integer' });
    }
    const trimmedName = checkAndTrimString(name);
    if (!trimmedName) {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    const trimmedPhotoUrl = checkAndTrimString(photo_url);
    if (photo_url != null && !trimmedPhotoUrl) {
      return res.status(400).json({ error: 'photo_url must be a non-empty string' });
    }
    if (days_to_harvest != null && (!Number.isInteger(days_to_harvest) || days_to_harvest < 0)) {
      return res.status(400).json({ error: 'days_to_harvest must be a non-negative integer' });
    }

    req.body.name = trimmedName;
    if (trimmedPhotoUrl) {
      req.body.photo_url = trimmedPhotoUrl;
    }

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
      const farmCrop: FarmCropRecord | undefined = await FarmCropModel.query()
        .findById(farm_crop_id)
        .whereNotDeleted();
      if (!farmCrop) {
        return res.status(404).json({ error: 'Farm crop not found' });
      }
      if (farmCrop.archived_at) {
        return res.status(409).json({ error: 'Farm crop is archived' });
      }

      const isNameTaken = await CropVarietyModel.isNameTakenOnCrop({
        farmId: farmCrop.farm_id,
        cropId: farmCrop.crop_id,
        name,
      });
      if (isNameTaken) {
        return res.status(409).json({ error: 'Variety already on crop' });
      }

      next();
    } catch (error) {
      console.error(error);
      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}

export function checkVarietyExists() {
  return async (
    req: LiteFarmRequest<unknown, { id: string }>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      /* @ts-expect-error known issue with models */
      const variety: CropVarietyRecord | undefined = await CropVarietyModel.query()
        .findById(req.params.id)
        .whereNotDeleted()
        .where({ represents_crop: false });
      if (!variety) {
        return res.status(404).json({ error: 'Variety not found' });
      }

      next();
    } catch (error: unknown) {
      console.error(error);

      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}

export function checkEditVariety() {
  return async (
    req: LiteFarmRequest<unknown, { id: string }, unknown, EditVarietyBody>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { name, days_to_harvest, photo_url } = req.body;

      const trimmedName = checkAndTrimString(name);
      if (name !== undefined && !trimmedName) {
        return res.status(400).json({ error: 'name must be a non-empty string' });
      }
      const trimmedPhotoUrl = checkAndTrimString(photo_url);
      if (photo_url != null && !trimmedPhotoUrl) {
        return res.status(400).json({ error: 'photo_url must be a non-empty string' });
      }
      if (days_to_harvest != null && (!Number.isInteger(days_to_harvest) || days_to_harvest < 0)) {
        return res.status(400).json({ error: 'days_to_harvest must be a non-negative integer' });
      }
      if (trimmedPhotoUrl) {
        req.body.photo_url = trimmedPhotoUrl;
      }

      /* @ts-expect-error known issue with models */
      const variety: CropVarietyRecord = await CropVarietyModel.query()
        .context({ showHidden: true })
        .findById(req.params.id);

      if (days_to_harvest !== undefined && days_to_harvest !== variety.harvest_days) {
        /* @ts-expect-error known issue with models */
        const plan = await ManagementPlanModel.query()
          .whereNotDeleted()
          .where({ crop_variety_id: variety.crop_variety_id })
          .first();
        if (plan) {
          return res
            .status(409)
            .json({ error: "Days to harvest can't change while the variety has plantings" });
        }
      }

      if (trimmedName) {
        const isNameTaken = await CropVarietyModel.isNameTakenOnCrop(
          {
            farmId: variety.farm_id,
            cropId: variety.crop_id,
            name: trimmedName,
          },
          variety.crop_variety_id,
        );
        if (isNameTaken) {
          return res.status(409).json({ error: 'Variety already on crop' });
        }
        req.body.name = trimmedName;
      }

      next();
    } catch (error: unknown) {
      console.error(error);

      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}
