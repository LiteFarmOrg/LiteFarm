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
import ManagementPlanModel from '../../models/managementPlanModel.js';
import { CropLifecycleType } from '../../models/types.js';
import type { FarmCropWithCrop } from '../../services/cropPlan/readMapping.js';
import { LiteFarmRequest } from '../../types.js';
import { notExactlyOneValue } from '../../util/middleware.js';
import { checkAndTrimString, compareUpperCaseTrim } from '../../util/util.js';

export interface AddFarmCropBody {
  // A catalogue crop by crop_id, or a custom crop by name and photo
  crop_id?: number | null;
  name?: string | null;
  crop_photo_url?: string | null;

  // Sent for both custom and catalogue crops
  lifecycle?: CropLifecycleType;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
}

export interface EditFarmCropBody {
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  hs_code_id?: string | number | null;
  lifecycle?: CropLifecycleType;
  name?: string | null;
  crop_photo_url?: string | null;
  genus?: string | null;
  species?: string | null;
  crop_group?: string | null;
}

const CUSTOM_CROP_FIELDS = ['name', 'crop_photo_url', 'genus', 'species', 'crop_group'] as const;

const getFarmCropNames = async (
  farm_id: string,
): Promise<{ id: number; crop_id: number; crop_common_name: string }[]> =>
  /* @ts-expect-error known issue with models */
  FarmCropModel.query()
    .whereNotDeleted()
    .where('farm_crop.farm_id', farm_id)
    .joinRelated('crop')
    .select('farm_crop.id', 'farm_crop.crop_id', 'crop.crop_common_name');

export function checkAddFarmCrop() {
  return (
    req: LiteFarmRequest<unknown, unknown, unknown, AddFarmCropBody>,
    res: Response,
    next: NextFunction,
  ) => {
    const { crop_id, name, crop_photo_url, can_be_cover_crop, days_to_harvest } = req.body;

    if (notExactlyOneValue([crop_id, name])) {
      return res.status(400).json({ error: 'Exactly one of crop_id and name is required' });
    }
    const trimmedName = checkAndTrimString(name);
    if (name != null && !trimmedName) {
      return res.status(400).json({ error: 'name must be a non-empty string' });
    }
    if (crop_photo_url != null && name == null) {
      return res.status(400).json({ error: 'crop_photo_url can only be sent with name' });
    }
    if (crop_photo_url != null && !checkAndTrimString(crop_photo_url)) {
      return res.status(400).json({ error: 'crop_photo_url must be a non-empty string' });
    }
    if (typeof days_to_harvest === 'number' && days_to_harvest < 0) {
      return res.status(400).json({ error: 'days_to_harvest must not be negative' });
    }

    // TODO: Move to 'required' on FarmCropModel once POST /crop/crop_variety is removed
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

      const farmCrops = await getFarmCropNames(farm_id!);

      const isOnFarm = farmCrops.some((farmCrop) =>
        name ? compareUpperCaseTrim(farmCrop.crop_common_name, name) : farmCrop.crop_id === crop_id,
      );

      if (isOnFarm) {
        return res.status(409).json({ error: 'Crop already on farm' });
      }

      next();
    } catch (error) {
      console.error(error);
      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}

export function checkFarmCropExists() {
  return async (
    req: LiteFarmRequest<unknown, { id: string }>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      /* @ts-expect-error known issue with models */
      const farmCrop = await FarmCropModel.query().findById(req.params.id).whereNotDeleted();
      if (!farmCrop) {
        return res.status(404).json({ error: 'Farm crop not found' });
      }
      next();
    } catch (error) {
      console.error(error);
      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}

export function checkEditFarmCrop() {
  return async (
    req: LiteFarmRequest<unknown, { id: string }, unknown, EditFarmCropBody>,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { farm_id } = req.headers;
      const { name, crop_photo_url, genus, species, days_to_harvest, hs_code_id, lifecycle } =
        req.body;

      if (lifecycle !== undefined && !Object.values(CropLifecycleType).includes(lifecycle)) {
        return res.status(400).json({ error: 'lifecycle must be ANNUAL or PERENNIAL' });
      }

      /* @ts-expect-error known issue with models */
      const farmCrop: FarmCropWithCrop = await FarmCropModel.query()
        .findById(req.params.id)
        .withGraphFetched('crop');

      const isCustom = farmCrop.crop.farm_id === farmCrop.farm_id;
      if (!isCustom && CUSTOM_CROP_FIELDS.some((field) => req.body[field] !== undefined)) {
        return res.status(400).json({
          error: "A catalogue crop's name, photo, genus, species and crop group can't be changed",
        });
      }

      const trimmedName = checkAndTrimString(name);
      if (name !== undefined && !trimmedName) {
        return res.status(400).json({ error: 'name must be a non-empty string' });
      }
      if (crop_photo_url != null && !checkAndTrimString(crop_photo_url)) {
        return res.status(400).json({ error: 'crop_photo_url must be a non-empty string' });
      }
      if (typeof days_to_harvest === 'number' && days_to_harvest < 0) {
        return res.status(400).json({ error: 'days_to_harvest must not be negative' });
      }
      if (hs_code_id != null) {
        // HS codes are often written with periods (0801.31). We store digits only (80131).
        const hsCodeDigits = String(hs_code_id).replaceAll('.', '');

        if (!/^\d+$/.test(hsCodeDigits)) {
          return res.status(400).json({ error: 'hs_code_id must contain only digits and periods' });
        }
        req.body.hs_code_id = hsCodeDigits;
      }

      const changesDaysToHarvest =
        days_to_harvest !== undefined && days_to_harvest !== farmCrop.days_to_harvest;
      const changesLifecycle = lifecycle !== undefined && lifecycle !== farmCrop.lifecycle;
      if (changesDaysToHarvest || changesLifecycle) {
        /* @ts-expect-error known issue with models */
        const plan = await ManagementPlanModel.query()
          .whereNotDeleted()
          .joinRelated('crop_variety')
          .where({ 'crop_variety.farm_id': farm_id, 'crop_variety.crop_id': farmCrop.crop_id })
          .first();
        if (plan) {
          return res.status(409).json({
            error: changesDaysToHarvest
              ? "Days to harvest can't change while the crop has plantings"
              : "Lifecycle can't change while the crop has plantings",
          });
        }
      }

      if (trimmedName) {
        const farmCrops = await getFarmCropNames(farm_id!);
        const isOnFarm = farmCrops.some(
          (other) =>
            other.id !== farmCrop.id && compareUpperCaseTrim(other.crop_common_name, trimmedName),
        );
        if (isOnFarm) {
          return res.status(409).json({ error: 'Crop already on farm' });
        }
        req.body.name = trimmedName;
      }
      if (typeof genus === 'string') {
        req.body.genus = checkAndTrimString(genus);
      }
      if (typeof species === 'string') {
        req.body.species = checkAndTrimString(species);
      }

      next();
    } catch (error) {
      console.error(error);
      const err = error as Error;
      return res.status(500).json({ error: err.message });
    }
  };
}
