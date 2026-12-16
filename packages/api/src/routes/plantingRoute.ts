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
import taskRoute from './taskRoute.js';

const router = express.Router();

router.get('/', checkScope(['get:management_plan']), controller.getPlantings());
router.get('/task_options', checkScope(['get:task']), controller.getPlanAheadOptions());
router.get('/occupancy', checkScope(['get:management_plan']), controller.getOccupancy());
router.get(
  '/location_details',
  checkScope(['get:management_plan']),
  controller.getFarmLocationDetails(),
);
router.get(
  '/location/:location_id',
  checkScope(['get:management_plan']),
  controller.getLocationRecord(),
);
router.get(
  '/location/:location_id/details',
  checkScope(['get:management_plan']),
  controller.getLocationDetails(),
);
router.patch(
  '/location/:location_id/details',
  checkScope(['edit:fields']),
  controller.setLocationDetails(),
);
router.patch(
  '/location/:location_id/shares',
  checkScope(['edit:management_plan']),
  controller.setLocationShares(),
);
router.get('/:id', checkScope(['get:management_plan']), controller.getPlanting());
router.post('/', checkScope(['add:management_plan']), controller.addPlantings());
router.post('/log', checkScope(['add:management_plan']), controller.logPlantings());
router.patch('/:id', checkScope(['edit:management_plan']), controller.editPlanting());
router.get('/:id/details', checkScope(['get:management_plan']), controller.getPlantingDetails());
router.patch('/:id/details', checkScope(['edit:management_plan']), controller.setPlantingDetails());
router.delete('/:id', checkScope(['delete:management_plan']), controller.deletePlanting());
router.patch(
  '/:id/seedling_location',
  checkScope(['edit:management_plan']),
  controller.setSeedlingLocation(),
);
router.patch('/:id/abandon', checkScope(['delete:management_plan']), controller.abandonPlanting());
router.post('/:id/harvest', checkScope(['add:task']), controller.logHarvest());
router.post('/:id/mark', checkScope(['edit:task']), controller.markPlanting());
router.post(
  '/:id/task',
  checkScope(['add:task']),
  controller.preparePlanAheadTask(),
  (req, res, next) => {
    req.url = `/${res.locals.taskPath}`;
    return taskRoute(req as never, res, next);
  },
);

export default router;
