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
import { transaction } from 'objection';
import knex from '../util/knex.js';
import managementPlanController from './managementPlanController.js';
import { completeCropTaskInTransaction, notifyCropTaskCompleted } from './taskController.js';
import {
  addFarmCrop,
  addVariety,
  createPlantings,
  CropPlanError,
  deleteFarmCrop,
  deleteVariety,
  editVariety,
  getFarmCrops,
  getFarmLocationDetails,
  getFarmPlantingList,
  getLocationDetails,
  getLocationRecord,
  getOccupancy,
  getPlanAheadOptions,
  getPlanAheadTaskRequest,
  type PlanAheadBody,
  getPlantings,
  firstPerennialHarvestTaskId,
  logHarvest,
  logPlantings,
  type LogBody,
  editFarmCrop,
  editPlanting,
  getPlantingDetails,
  setPlantingDetails,
  type PlantingDetailsEdit,
  type PlantingEdit,
  type FarmCropEdit,
  setLocationDetails,
  setLocationShares,
  setSeedlingLocation,
  type FarmCropBody,
  type PlantingBody,
  type ShareChange,
} from '../services/cropPlan/plantings.js';
import type { LiteFarmRequest } from '../types.js';

const sendError = (res: Response, error: unknown) => {
  if (error instanceof CropPlanError) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(error);
  return res.status(400).json({
    error: (error as Error).message ?? error,
    stack: (error as Error).stack?.split('\n').slice(0, 4),
  });
};

type MarkBody = {
  plant_task?: { complete_date: string };
  transplant_task?: { complete_date: string; location_id?: string };
  harvest?: {
    task_id?: number | null;
    date: string;
    amount?: number | null;
    last_harvest?: boolean;
    next_harvest_date?: string | null;
  };
};

const cropPlanController = {
  getFarmCrops() {
    return async (req: LiteFarmRequest, res: Response) => {
      try {
        return res.status(200).json(await getFarmCrops(req.headers.farm_id!));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  addFarmCrop() {
    return async (req: LiteFarmRequest<unknown, unknown, unknown, FarmCropBody>, res: Response) => {
      try {
        const farm_id = req.headers.farm_id!;
        const id = await transaction(knex, (trx) =>
          addFarmCrop(trx as never, req.auth!.user_id!, farm_id, req.body),
        );
        const [farmCrop] = await getFarmCrops(farm_id, [id]);
        return res.status(201).json(farmCrop);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  addVariety() {
    return async (
      req: LiteFarmRequest<
        unknown,
        { id: string },
        unknown,
        { name: string; days_to_harvest?: number; photo_url?: string | null }
      >,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const farm_crop_id = Number(req.params.id);
        const id = await transaction(knex, (trx) =>
          addVariety(trx as never, req.auth!.user_id!, farm_id, farm_crop_id, req.body),
        );
        const [farmCrop] = await getFarmCrops(farm_id, [farm_crop_id]);
        return res.status(201).json(farmCrop.varieties.find((variety) => variety.id === id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  editVariety() {
    return async (
      req: LiteFarmRequest<
        unknown,
        { id: string; variety_id: string },
        unknown,
        { name?: string; photo_url?: string | null }
      >,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const farm_crop_id = Number(req.params.id);
        await transaction(knex, (trx) =>
          editVariety(
            trx as never,
            req.auth!.user_id!,
            farm_id,
            farm_crop_id,
            req.params.variety_id,
            req.body,
          ),
        );
        const [farmCrop] = await getFarmCrops(farm_id, [farm_crop_id]);
        return res
          .status(200)
          .json(farmCrop.varieties.find((variety) => variety.id === req.params.variety_id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  deleteVariety() {
    return async (
      req: LiteFarmRequest<unknown, { id: string; variety_id: string }>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const moved = await transaction(knex, (trx) =>
          deleteVariety(
            trx as never,
            req.auth!.user_id!,
            farm_id,
            Number(req.params.id),
            req.params.variety_id,
          ),
        );
        return res.status(200).json(moved);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  deleteFarmCrop() {
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      try {
        await transaction(knex, (trx) =>
          deleteFarmCrop(
            trx as never,
            req.auth!.user_id!,
            req.headers.farm_id!,
            Number(req.params.id),
          ),
        );
        return res.sendStatus(204);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  editFarmCrop() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, FarmCropEdit>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const id = Number(req.params.id);
        await transaction(knex, (trx) =>
          editFarmCrop(trx as never, req.auth!.user_id!, farm_id, id, req.body),
        );
        const [farmCrop] = await getFarmCrops(farm_id, [id]);
        return res.status(200).json(farmCrop);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  markPlanting() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, MarkBody>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const user_id = req.auth!.user_id!;
        const id = Number(req.params.id);
        const [planting] = await getPlantings(farm_id, { ids: [id] });
        if (!planting) {
          throw new CropPlanError(404, 'Planting not found');
        }
        const openTask = (type: string, task_id?: number | null) =>
          planting.tasks.find(
            (task) =>
              task.type === type &&
              !task.completed &&
              !task.abandoned &&
              (task_id == null || task.task_id === task_id),
          );
        const { plant_task, transplant_task, harvest } = req.body;
        if (!plant_task && !transplant_task && !harvest) {
          throw new CropPlanError(400, 'Nothing to mark');
        }
        const plantTask = plant_task && openTask('PLANT_TASK');
        const transplantTask = transplant_task && openTask('TRANSPLANT_TASK');
        const firstHarvestId =
          harvest && !harvest.task_id ? await firstPerennialHarvestTaskId(planting) : null;
        const harvestTask = harvest?.task_id
          ? openTask('HARVEST_TASK', harvest.task_id)
          : firstHarvestId
            ? openTask('HARVEST_TASK', firstHarvestId)
            : null;
        if (
          (plant_task && !plantTask) ||
          (transplant_task && !transplantTask) ||
          (harvest?.task_id && !harvestTask)
        ) {
          throw new CropPlanError(409, 'That task is not open on this planting');
        }
        const completed = await transaction(knex, async (trx) => {
          const done: { task_id: number; assignee_user_id: string; isRecompleting: boolean }[] = [];
          const complete = async (
            task_id: number,
            typeOfTask: 'plant_task' | 'transplant_task' | 'harvest_task',
            extra: {
              task: Record<string, unknown>;
              last_harvest?: boolean;
              next_harvest_date?: string | null;
            },
          ) =>
            done.push({
              task_id,
              ...(await completeCropTaskInTransaction(trx, {
                farm_id,
                user_id,
                task_id,
                typeOfTask,
                task: extra.task,
                last_harvest: extra.last_harvest ?? false,
                next_harvest_date: extra.next_harvest_date ?? null,
              })),
            });
          if (plant_task) {
            await complete(plantTask!.task_id, 'plant_task', {
              task: { complete_date: plant_task.complete_date },
            });
          }
          if (transplant_task) {
            if (
              transplant_task.location_id &&
              transplant_task.location_id !== planting.final.location_id
            ) {
              await editPlanting(trx as never, user_id, farm_id, id, {
                final: {
                  location_id: transplant_task.location_id,
                  share_percent: planting.final.share_percent ?? 100,
                },
                location_change: 'CORRECTION',
              });
            }
            await complete(transplantTask!.task_id, 'transplant_task', {
              task: { complete_date: transplant_task.complete_date },
            });
          }
          if (harvest && harvestTask) {
            await complete(harvestTask.task_id, 'harvest_task', {
              task: {
                complete_date: harvest.date,
                ...(harvest.amount && {
                  harvest_task: {
                    task_id: harvestTask.task_id,
                    actual_quantity: harvest.amount,
                    actual_quantity_unit: 'kg',
                  },
                }),
              },
              last_harvest: harvest.last_harvest,
              next_harvest_date: harvest.next_harvest_date,
            });
          } else if (harvest) {
            await logHarvest(trx as never, user_id, farm_id, id, harvest);
          }
          return done;
        });
        for (const { task_id, ...result } of completed) {
          await notifyCropTaskCompleted(farm_id, user_id, task_id, result);
        }
        const [updated] = await getPlantings(farm_id, { ids: [id] });
        return res.status(200).json(updated);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  logHarvest() {
    return async (
      req: LiteFarmRequest<
        unknown,
        { id: string },
        unknown,
        {
          date: string;
          amount?: number | null;
          last_harvest?: boolean;
          next_harvest_date?: string | null;
        }
      >,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const user_id = req.auth!.user_id!;
        const id = Number(req.params.id);
        const [current] = await getPlantings(farm_id, { ids: [id] });
        const firstHarvestId = current ? await firstPerennialHarvestTaskId(current) : null;
        if (firstHarvestId) {
          const { date, amount, next_harvest_date } = req.body;
          const result = await transaction(knex, (trx) =>
            completeCropTaskInTransaction(trx, {
              farm_id,
              user_id,
              task_id: firstHarvestId,
              typeOfTask: 'harvest_task',
              task: {
                complete_date: date,
                ...(amount && {
                  harvest_task: {
                    task_id: firstHarvestId,
                    actual_quantity: amount,
                    actual_quantity_unit: 'kg',
                  },
                }),
              },
              last_harvest: false,
              next_harvest_date: next_harvest_date ?? null,
            }),
          );
          await notifyCropTaskCompleted(farm_id, user_id, firstHarvestId, result);
        } else {
          await transaction(knex, (trx) =>
            logHarvest(trx as never, user_id, farm_id, id, req.body),
          );
        }
        const [planting] = await getPlantings(farm_id, { ids: [id] });
        return res.status(201).json(planting);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  addPlantings() {
    return async (req: LiteFarmRequest<unknown, unknown, unknown, PlantingBody>, res: Response) => {
      try {
        const farm_id = req.headers.farm_id!;
        const ids = await transaction(knex, (trx) =>
          createPlantings(trx as never, req.auth!.user_id!, farm_id, req.body),
        );
        return res.status(201).json(await getPlantings(farm_id, { ids }));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  logPlantings() {
    return async (req: LiteFarmRequest<unknown, unknown, unknown, LogBody>, res: Response) => {
      try {
        const farm_id = req.headers.farm_id!;
        const ids = await transaction(knex, (trx) =>
          logPlantings(trx as never, req.auth!.user_id!, farm_id, req.body),
        );
        return res.status(201).json(await getPlantings(farm_id, { ids }));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getPlantings() {
    return async (req: LiteFarmRequest<{ farm_crop_id?: string }>, res: Response) => {
      try {
        if (!req.query.farm_crop_id) {
          return res.status(200).json(await getFarmPlantingList(req.headers.farm_id!));
        }
        const farm_crop_id = Number(req.query.farm_crop_id);
        return res.status(200).json(await getPlantings(req.headers.farm_id!, { farm_crop_id }));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getOccupancy() {
    return async (
      req: LiteFarmRequest<{ from?: string; to?: string; exclude?: string }>,
      res: Response,
    ) => {
      try {
        if (!req.query.from) {
          return res.status(400).json({ error: 'from is required' });
        }
        const exclude = req.query.exclude ? req.query.exclude.split(',').map(Number) : [];
        return res
          .status(200)
          .json(
            await getOccupancy(req.headers.farm_id!, req.query.from, req.query.to || null, exclude),
          );
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getLocationRecord() {
    return async (req: LiteFarmRequest<unknown, { location_id: string }>, res: Response) => {
      try {
        return res
          .status(200)
          .json(await getLocationRecord(req.headers.farm_id!, req.params.location_id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getFarmLocationDetails() {
    return async (req: LiteFarmRequest, res: Response) => {
      try {
        return res.status(200).json(await getFarmLocationDetails(req.headers.farm_id!));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getLocationDetails() {
    return async (req: LiteFarmRequest<unknown, { location_id: string }>, res: Response) => {
      try {
        return res
          .status(200)
          .json(await getLocationDetails(req.headers.farm_id!, req.params.location_id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  setLocationDetails() {
    return async (
      req: LiteFarmRequest<
        unknown,
        { location_id: string },
        unknown,
        {
          organic_status?: string;
          transition_date?: string;
          notes?: string | null;
          irrigation_type_id?: number | null;
        }
      >,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        await transaction(knex, (trx) =>
          setLocationDetails(
            trx as never,
            req.auth!.user_id!,
            farm_id,
            req.params.location_id,
            req.body,
          ),
        );
        return res.status(200).json(await getLocationDetails(farm_id, req.params.location_id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  setLocationShares() {
    return async (
      req: LiteFarmRequest<unknown, { location_id: string }, unknown, { shares: ShareChange[] }>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        await transaction(knex, (trx) =>
          setLocationShares(trx as never, farm_id, req.params.location_id, req.body.shares ?? []),
        );
        return res.status(200).json(await getLocationRecord(farm_id, req.params.location_id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  setSeedlingLocation() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, { location_id: string | null }>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const id = Number(req.params.id);
        await transaction(knex, (trx) =>
          setSeedlingLocation(trx as never, farm_id, id, req.body.location_id ?? null),
        );
        const [planting] = await getPlantings(farm_id, { ids: [id] });
        return res.status(200).json(planting);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getPlanting() {
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      try {
        const [planting] = await getPlantings(req.headers.farm_id!, {
          ids: [Number(req.params.id)],
        });
        if (!planting) {
          return res.status(404).json({ error: 'Planting not found' });
        }
        return res.status(200).json(planting);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  deletePlanting() {
    const remove = managementPlanController.delManagementPlan();
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      const id = Number(req.params.id);
      const [planting] = await getPlantings(req.headers.farm_id!, { ids: [id] });
      if (!planting) {
        return res.status(404).json({ error: 'Planting not found' });
      }
      const captured: { status: number; body?: unknown } = { status: 200 };
      const fakeRes = {
        status(code: number) {
          captured.status = code;
          return fakeRes;
        },
        send(body?: unknown) {
          captured.body = body;
          return fakeRes;
        },
        json(body?: unknown) {
          captured.body = body;
          return fakeRes;
        },
        sendStatus(code: number) {
          captured.status = code;
          return fakeRes;
        },
      };
      (req.params as unknown as Record<string, unknown>).management_plan_id = id;
      await remove(req as never, fakeRes as never);
      if (captured.status >= 300) {
        return res.status(captured.status).json({ error: captured.body });
      }
      return res.status(200).json({ id, farm_crop_id: planting.farm_crop_id });
    };
  },

  abandonPlanting() {
    const abandon = managementPlanController.abandonManagementPlan();
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      const farm_id = req.headers.farm_id!;
      const id = Number(req.params.id);
      const [planting] = await getPlantings(farm_id, { ids: [id] });
      if (!planting) {
        return res.status(404).json({ error: 'Planting not found' });
      }
      const captured: { status: number; body?: unknown } = { status: 200 };
      const fakeRes = {
        status(code: number) {
          captured.status = code;
          return fakeRes;
        },
        send(body?: unknown) {
          captured.body = body;
          return fakeRes;
        },
        json(body?: unknown) {
          captured.body = body;
          return fakeRes;
        },
        sendStatus(code: number) {
          captured.status = code;
          return fakeRes;
        },
      };
      (req.params as unknown as Record<string, unknown>).management_plan_id = id;
      await abandon(req as never, fakeRes as never);
      if (captured.status >= 300) {
        return res.status(captured.status).json({ error: captured.body });
      }
      const [abandoned] = await getPlantings(farm_id, { ids: [id] });
      return res.status(200).json(abandoned);
    };
  },

  editPlanting() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, PlantingEdit>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const id = Number(req.params.id);
        await transaction(knex, (trx) =>
          editPlanting(trx as never, req.auth!.user_id!, farm_id, id, req.body),
        );
        const [planting] = await getPlantings(farm_id, { ids: [id] });
        return res.status(200).json(planting);
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getPlantingDetails() {
    return async (req: LiteFarmRequest<unknown, { id: string }>, res: Response) => {
      try {
        return res
          .status(200)
          .json(await getPlantingDetails(req.headers.farm_id!, Number(req.params.id)));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  setPlantingDetails() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, PlantingDetailsEdit>,
      res: Response,
    ) => {
      try {
        const farm_id = req.headers.farm_id!;
        const id = Number(req.params.id);
        await transaction(knex, (trx) =>
          setPlantingDetails(trx as never, req.auth!.user_id!, farm_id, id, req.body),
        );
        return res.status(200).json(await getPlantingDetails(farm_id, id));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  getPlanAheadOptions() {
    return async (req: LiteFarmRequest, res: Response) => {
      try {
        return res.status(200).json(await getPlanAheadOptions(req.headers.farm_id!));
      } catch (error) {
        return sendError(res, error);
      }
    };
  },

  preparePlanAheadTask() {
    return async (
      req: LiteFarmRequest<unknown, { id: string }, unknown, PlanAheadBody>,
      res: Response,
      next: NextFunction,
    ) => {
      try {
        const request = await getPlanAheadTaskRequest(
          req.headers.farm_id!,
          Number(req.params.id),
          req.body,
        );
        req.body = request.body as never;
        res.locals.taskPath = request.path;
        return next();
      } catch (error) {
        return sendError(res, error);
      }
    };
  },
};

export default cropPlanController;
