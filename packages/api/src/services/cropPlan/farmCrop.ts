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
import type { Lifecycle } from './types.js';

export interface FarmCropValues {
  lifecycle?: Lifecycle | null;
  can_be_cover_crop?: boolean;
  days_to_harvest?: number | null;
  needs_transplant?: boolean | null;
  transplant_days?: number | null;
  name_override?: string | null;
  photo_override?: string | null;
}

export interface CreatedFarmCrop {
  id: number;
  farm_id: string;
  crop_id: number;
  lifecycle: Lifecycle | null;
  can_be_cover_crop: boolean;
  days_to_harvest: number | null;
  needs_transplant: boolean | null;
  transplant_days: number | null;
  name_override: string | null;
  photo_override: string | null;
  archived_at: Date | null;
}

export const createFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  crop_id: number,
  values: FarmCropValues = {},
): Promise<CreatedFarmCrop> => {
  /* @ts-expect-error known issue with models */
  const crop = await CropModel.query(trx).findById(crop_id);

  /* @ts-expect-error known issue with models */
  const farmCrop: CreatedFarmCrop = await FarmCropModel.query(trx)
    .context({ user_id })
    .insert({ ...values, farm_id, crop_id })
    .returning('*');

  /* @ts-expect-error known issue with models */
  await CropVarietyModel.query(trx)
    .context({ user_id })
    .insert({
      farm_id,
      crop_id,
      crop_variety_name: farmCrop.name_override ?? crop.crop_common_name,
      represents_crop: true,
      ...(farmCrop.lifecycle && { lifecycle: farmCrop.lifecycle }),
      can_be_cover_crop: farmCrop.can_be_cover_crop,
      needs_transplant: farmCrop.needs_transplant,
      transplant_days: farmCrop.transplant_days,
      harvest_days: farmCrop.days_to_harvest,
      ...((farmCrop.photo_override ?? crop.crop_photo_url) && {
        crop_variety_photo_url: farmCrop.photo_override ?? crop.crop_photo_url,
      }),
    });

  return farmCrop;
};

export const findOrCreateFarmCrop = async (
  trx: Transaction,
  user_id: string,
  farm_id: string,
  crop_id: number,
): Promise<CreatedFarmCrop> => {
  /* @ts-expect-error known issue with models */
  const existing: CreatedFarmCrop | undefined = await FarmCropModel.query(trx).findOne({
    farm_id,
    crop_id,
    deleted: false,
  });
  return existing ?? createFarmCrop(trx, user_id, farm_id, crop_id);
};

export const getCropVarietyIdForPlanting = async (
  trx: Transaction,
  farm_crop_id: number,
  variety_id: string | null,
): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const farmCrop: CreatedFarmCrop | undefined = await FarmCropModel.query(trx).findOne({
    id: farm_crop_id,
    deleted: false,
  });
  if (!farmCrop) {
    throw customError('Farm crop not found');
  }

  /* @ts-expect-error known issue with models */
  const cropVariety: { crop_variety_id: string } | undefined = await CropVarietyModel.query(
    trx,
  ).findOne({
    farm_id: farmCrop.farm_id,
    crop_id: farmCrop.crop_id,
    represents_crop: variety_id === null,
    deleted: false,
    ...(variety_id !== null && { crop_variety_id: variety_id }),
  });
  if (!cropVariety) {
    throw customError(
      variety_id === null
        ? 'Farm crop has no hidden variety'
        : 'Variety does not belong to this farm crop',
    );
  }

  return cropVariety.crop_variety_id;
};
