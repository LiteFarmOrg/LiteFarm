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

import { Response } from 'express';
import { Model, raw, transaction } from 'objection';
import CropModel from '../models/cropModel.js';
import FarmCropModel from '../models/farmCropModel.js';
import type { AddFarmCropBody, EditFarmCropBody } from '../middleware/validation/checkFarmCrop.js';
import {
  createFarmCrop,
  getFarmCropDetails,
  getFarmCropsWithCounts,
  updateFarmCrop,
} from '../services/cropPlan/farmCrop.js';
import { formatFarmCropDetails } from '../services/cropPlan/readMapping.js';
import type { CropRecord } from '../services/cropPlan/readMapping.js';
import { handleObjectionError } from '../util/errorCodes.js';
import { HttpError, LiteFarmRequest } from '../types.js';

const farmCropController = {
  getFarmCrops() {
    return async (req: LiteFarmRequest, res: Response) => {
      try {
        const { farm_id } = req.headers;
        const farmCrops = await getFarmCropsWithCounts(farm_id!);
        return res.status(200).json(farmCrops);
      } catch (error: unknown) {
        console.error(error);
        const err = error as HttpError;
        const status = err.status || err.code || 500;
        return res.status(status).json({ error: err.message || err });
      }
    };
  },

  getFarmCrop() {
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      try {
        const farmCrop = await getFarmCropDetails(Number(req.params.id));
        return res.status(200).json(farmCrop);
      } catch (error: unknown) {
        console.error(error);
        const err = error as HttpError;
        const status = err.status || err.code || 500;
        return res.status(status).json({ error: err.message || err });
      }
    };
  },

  addFarmCrop() {
    return async (
      req: LiteFarmRequest<unknown, unknown, unknown, AddFarmCropBody>,
      res: Response,
    ) => {
      const { farm_id } = req.headers;
      const { user_id } = req.auth!;
      const { crop_id, name, crop_photo_url, lifecycle, can_be_cover_crop, days_to_harvest } =
        req.body;

      const trx = await transaction.start(Model.knex());
      try {
        const crop: CropRecord = name
          ? /* @ts-expect-error known issue with models */
            await CropModel.query(trx)
              .context({ user_id })
              .insert({
                farm_id,
                crop_common_name: name,
                crop_translation_key: name,
                user_added: true,
                ...(crop_photo_url != null && { crop_photo_url }),
              })
              .returning('*')
          : /* @ts-expect-error known issue with models */
            await CropModel.query(trx).findById(crop_id);

        const farmCrop = await createFarmCrop(trx, user_id!, {
          farm_id: farm_id!,
          crop_id: crop.crop_id,
          lifecycle,
          can_be_cover_crop,
          days_to_harvest,
          hs_code_id: crop.hs_code_id,
        });

        await trx.commit();
        return res.status(201).json(formatFarmCropDetails({ ...farmCrop, crop }));
      } catch (error) {
        return await handleObjectionError(error as Error, res, trx);
      }
    };
  },

  editFarmCrop() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, EditFarmCropBody>,
      res: Response,
    ) => {
      const { farm_id } = req.headers;
      const { user_id } = req.auth!;
      const farm_crop_id = Number(req.params.id);
      const { name, crop_photo_url, genus, species, crop_group } = req.body;

      const trx = await transaction.start(Model.knex());
      try {
        /* @ts-expect-error known issue with models */
        const { crop_id } = await FarmCropModel.query(trx).findById(farm_crop_id);

        // A catalogue crop has no farm_id, so this edits only a custom crop.
        /* @ts-expect-error known issue with models */
        await CropModel.query(trx)
          .context({ user_id })
          .where({ crop_id, farm_id })
          .patch({
            crop_common_name: name,
            crop_translation_key: name,
            crop_photo_url: crop_photo_url === null ? raw('DEFAULT') : crop_photo_url,
            crop_genus: genus,
            crop_specie: species,
            crop_group,
          });

        await updateFarmCrop(trx, user_id!, farm_crop_id, req.body);
        const farmCrop = await getFarmCropDetails(farm_crop_id, trx);

        await trx.commit();
        return res.status(200).json(farmCrop);
      } catch (error) {
        return await handleObjectionError(error as Error, res, trx);
      }
    };
  },
};

export default farmCropController;
