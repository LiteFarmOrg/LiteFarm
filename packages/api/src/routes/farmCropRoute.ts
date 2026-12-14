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

import express from 'express';
import checkScope from '../middleware/acl/checkScope.js';
import hasFarmAccess from '../middleware/acl/hasFarmAccess.js';
import farmCropController from '../controllers/farmCropController.js';
import {
  checkAddFarmCrop,
  checkCropNotOnFarm,
  checkEditFarmCrop,
  checkFarmCropExists,
} from '../middleware/validation/checkFarmCrop.js';

const router = express.Router();

router.get('/', checkScope(['get:crop_variety']), farmCropController.getFarmCrops());

router.get(
  '/:id',
  hasFarmAccess({ tableName: 'farm_crop' }),
  checkScope(['get:crop_variety']),
  checkFarmCropExists(),
  farmCropController.getFarmCrop(),
);

router.post(
  '/',
  checkScope(['add:crop_variety']),
  checkAddFarmCrop(),
  checkCropNotOnFarm(),
  farmCropController.addFarmCrop(),
);

router.patch(
  '/:id',
  hasFarmAccess({ tableName: 'farm_crop' }),
  checkScope(['edit:crop_variety']),
  checkFarmCropExists(),
  checkEditFarmCrop(),
  farmCropController.editFarmCrop(),
);

export default router;
