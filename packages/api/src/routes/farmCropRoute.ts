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
import controller from '../controllers/cropPlanController.js';

const router = express.Router();

router.get('/', checkScope(['get:crop_variety']), controller.getFarmCrops());
router.post('/', checkScope(['add:crop_variety']), controller.addFarmCrop());
router.post('/:id/variety', checkScope(['add:crop_variety']), controller.addVariety());
router.patch('/:id', checkScope(['edit:crop_variety']), controller.editFarmCrop());
router.delete('/:id', checkScope(['delete:crop_variety']), controller.deleteFarmCrop());
router.patch(
  '/:id/variety/:variety_id',
  checkScope(['edit:crop_variety']),
  controller.editVariety(),
);
router.delete(
  '/:id/variety/:variety_id',
  checkScope(['delete:crop_variety']),
  controller.deleteVariety(),
);

export default router;
