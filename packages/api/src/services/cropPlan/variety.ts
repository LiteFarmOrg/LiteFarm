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
import CropVarietyModel from '../../models/cropVarietyModel.js';
import FarmCropModel from '../../models/farmCropModel.js';
import type { AddVarietyBody, EditVarietyBody } from '../../middleware/validation/checkVariety.js';
import { mapCropVarietyToVariety } from './readMapping.js';
import type { CropRecord, CropVarietyRecord, FarmCropWithCrop } from './readMapping.js';
import type { Variety } from './types.js';

export const createVariety = async (
  trx: Transaction,
  user_id: string,
  { farm_crop_id, name, days_to_harvest, photo_url }: AddVarietyBody,
): Promise<Variety> => {
  /* @ts-expect-error known issue with models */
  const farmCrop: FarmCropWithCrop = await FarmCropModel.query(trx)
    .findById(farm_crop_id)
    .withGraphFetched('crop');

  const photoUrl = photo_url ?? farmCrop.crop.crop_photo_url;

  /* @ts-expect-error known issue with models */
  const cropVariety: CropVarietyRecord = await CropVarietyModel.query(trx)
    .context({ user_id })
    .insert({
      farm_id: farmCrop.farm_id,
      crop_id: farmCrop.crop_id,
      crop_variety_name: name,
      represents_crop: false,
      lifecycle: farmCrop.lifecycle,
      can_be_cover_crop: farmCrop.can_be_cover_crop,
      needs_transplant: farmCrop.crop.needs_transplant,
      transplant_days: farmCrop.crop.transplant_days,
      harvest_days: days_to_harvest,
      hs_code_id: farmCrop.hs_code_id,
      ...(photoUrl && { crop_variety_photo_url: photoUrl }),
    })
    .returning('*');

  return mapCropVarietyToVariety(cropVariety)!;
};

const getCropPhotoUrl = async (trx: Transaction, crop_variety_id: string): Promise<string> => {
  /* @ts-expect-error known issue with models */
  const cropVariety: { crop: CropRecord } = await CropVarietyModel.query(trx)
    .findById(crop_variety_id)
    .withGraphFetched('crop');
  return cropVariety.crop.crop_photo_url;
};

export const updateVariety = async (
  trx: Transaction,
  user_id: string,
  crop_variety_id: string,
  { name, days_to_harvest, photo_url }: EditVarietyBody,
): Promise<Variety> => {
  const photoUrl = photo_url === null ? await getCropPhotoUrl(trx, crop_variety_id) : photo_url;

  /* @ts-expect-error known issue with models */
  const cropVariety: CropVarietyRecord = await CropVarietyModel.query(trx)
    .context({ user_id, showHidden: true })
    .patchAndFetchById(crop_variety_id, {
      crop_variety_name: name,
      harvest_days: days_to_harvest,
      crop_variety_photo_url: photoUrl,
    });

  return mapCropVarietyToVariety(cropVariety)!;
};
