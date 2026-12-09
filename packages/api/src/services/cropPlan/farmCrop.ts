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

import type { Transaction } from 'objection';
import CropModel from '../../models/cropModel.js';
import CropVarietyModel from '../../models/cropVarietyModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import { customError } from '../../util/customErrors.js';
import type { CropLifecycleType } from '../../models/types.js';
import type { FarmCropRecord } from './readMapping.js';

export interface FarmCropData {
  farm_id: string;
  crop_id: number;
  lifecycle?: CropLifecycleType | null;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  hs_code_id?: string | number | null;
}

export const createFarmCrop = async (
  trx: Transaction,
  user_id: string,
  data: FarmCropData,
): Promise<FarmCropRecord> => {
  const { farm_id, crop_id } = data;

  /* @ts-expect-error known issue with models */
  const crop = await CropModel.query(trx).findById(crop_id);

  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropRecord = await FarmCropModel.query(trx)
    .context({ user_id })
    .insert(data)
    .returning('*');

  /* @ts-expect-error known issue with models */
  await CropVarietyModel.query(trx)
    .context({ user_id })
    .insert({
      farm_id,
      crop_id,
      crop_variety_name: crop.crop_common_name,
      represents_crop: true,
      ...(farmCrop.lifecycle && { lifecycle: farmCrop.lifecycle }),
      can_be_cover_crop: farmCrop.can_be_cover_crop,
      needs_transplant: crop.needs_transplant,
      transplant_days: crop.transplant_days,
      harvest_days: farmCrop.days_to_harvest,
      hs_code_id: farmCrop.hs_code_id,
      ...(crop.crop_photo_url && { crop_variety_photo_url: crop.crop_photo_url }),
    });

  return farmCrop;
};

export const findOrCreateFarmCrop = async (
  trx: Transaction,
  user_id: string,
  data: FarmCropData,
): Promise<FarmCropRecord> => {
  const { farm_id, crop_id } = data;
  /* @ts-expect-error known issue with models */
  const existing: FarmCropRecord | undefined = await FarmCropModel.query(trx).findOne({
    farm_id,
    crop_id,
    deleted: false,
  });
  return existing ?? createFarmCrop(trx, user_id, data);
};

export const getCropVarietyIdForPlanting = async (
  trx: Transaction,
  farm_crop_id: number,
  variety_id: string | null,
): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropRecord | undefined = await FarmCropModel.query(trx).findOne({
    id: farm_crop_id,
    deleted: false,
  });
  if (!farmCrop) {
    throw customError('Farm crop not found');
  }

  const { farm_id, crop_id } = farmCrop;

  if (variety_id === null) {
    /* @ts-expect-error known issue with models */
    const hiddenVariety: { crop_variety_id: string } | undefined = await CropVarietyModel.query(
      trx,
    ).findOne({ farm_id, crop_id, represents_crop: true, deleted: false });
    if (!hiddenVariety) {
      throw customError('Farm crop has no hidden variety');
    }
    return hiddenVariety.crop_variety_id;
  }

  /* @ts-expect-error known issue with models */
  const variety: { crop_variety_id: string } | undefined = await CropVarietyModel.query(
    trx,
  ).findOne({
    farm_id,
    crop_id,
    crop_variety_id: variety_id,
    represents_crop: false,
    deleted: false,
  });
  if (!variety) {
    throw customError('Variety does not belong to this farm crop');
  }
  return variety.crop_variety_id;
};
