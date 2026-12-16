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
import { Model, transaction } from 'objection';
import type { AddVarietyBody, EditVarietyBody } from '../middleware/validation/checkVariety.js';
import { createVariety, updateVariety } from '../services/cropPlan/variety.js';
import { handleObjectionError } from '../util/errorCodes.js';
import { LiteFarmRequest } from '../types.js';

const varietyController = {
  addVariety() {
    return async (
      req: LiteFarmRequest<unknown, unknown, unknown, AddVarietyBody>,
      res: Response,
    ) => {
      const { user_id } = req.auth!;

      const trx = await transaction.start(Model.knex());
      try {
        const variety = await createVariety(trx, user_id!, req.body);

        await trx.commit();
        return res.status(201).json(variety);
      } catch (error) {
        return await handleObjectionError(error as Error, res, trx);
      }
    };
  },

  editVariety() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, EditVarietyBody>,
      res: Response,
    ) => {
      const { user_id } = req.auth!;
      const { id } = req.params;

      const trx = await transaction.start(Model.knex());
      try {
        const variety = await updateVariety(trx, user_id!, id, req.body);

        await trx.commit();
        return res.status(200).json(variety);
      } catch (error) {
        return await handleObjectionError(error as Error, res, trx);
      }
    };
  },
};

export default varietyController;
