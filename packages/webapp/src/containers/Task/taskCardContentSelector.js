import { createSelector } from 'reselect';
import { tasksByManagementPlanIdSelector, tasksSelector } from '../taskSlice';
import i18n from '../../locales/i18n';
import { isTaskType } from './useIsTaskType';
import { getTaskCardDate } from '../../util/moment';
import { loginSelector, userFarmEntitiesSelector } from '../userFarmSlice';
import { getLocationName } from '../Crop/CropManagement/useManagementPlanCardContents';
import { tasksFilterSelector } from '../filterSlice';
import { filterTasks } from './tasksFilter';
import { IS_ASCENDING } from '../Filter/constants';

const getTaskContents = (tasks, userFarmEntities, { farm_id }) => {
  return tasks.map((task) => {
    const managementPlans = task.managementPlans;
    return {
      task_id: task.task_id,
      taskType: task.taskType,
      status: getTaskStatus(task),
      cropVarietyName: getCropVarietyName(managementPlans),
      locationName: getLocationNameOfTask(managementPlans, task.locations, task.taskType),
      completeOrDueDate: getTaskCardDate(task.complete_date || task.due_date),
      assignee: task.assignee,
      happiness: task.happiness,
      abandon_date: task.abandon_date,
      date: task.abandon_date || task.complete_date || task.due_date,
      wage_at_moment: task.wage_at_moment,
      override_hourly_wage: task.override_hourly_wage,
      revision_date: task.revision_date,
      revised_by_user_id: task.revised_by_user_id,
      to_sync: task.to_sync,
    };
  });
};

export const sortTaskCardContent = (taskCardContents, isAscending = true) =>
  taskCardContents.sort((taskA, taskB) => {
    // to_sync tasks always go to the top
    if (taskA.to_sync && !taskB.to_sync) return -1;
    if (!taskA.to_sync && taskB.to_sync) return 1;

    const order = isAscending ? 1 : -1;
    const bottomTwoStatus = ['completed', 'abandoned'];
    if (!bottomTwoStatus.includes(taskA.status) && bottomTwoStatus.includes(taskB.status)) {
      return -1;
    }
    if (
      taskA.status === 'completed' &&
      taskB.status === 'abandoned' &&
      taskA.status !== 'abandoned' &&
      taskB.status !== 'completed'
    ) {
      return -1;
    }
    if (!bottomTwoStatus.includes(taskA.status) && !bottomTwoStatus.includes(taskB.status)) {
      return (new Date(taskA.date).getTime() - new Date(taskB.date).getTime()) * order;
    }
    if (taskA.status === 'completed' && taskB.status === 'completed') {
      return (new Date(taskA.date).getTime() - new Date(taskB.date).getTime()) * order;
    }
    if (taskA.status === 'abandoned' && taskB.status === 'abandoned') {
      return (
        (new Date(taskA.abandon_date).getTime() - new Date(taskB.abandon_date).getTime()) * order
      );
    }
    return 1;
  });

export const taskCardContentSelector = createSelector(
  [tasksSelector, userFarmEntitiesSelector, loginSelector],
  getTaskContents,
);

export const manualFilteredTaskCardContentSelector = (filter) =>
  createSelector(
    [tasksSelector, userFarmEntitiesSelector, loginSelector],
    (tasks, userFarmEntities, userFarm) =>
      getTaskContents(filter(tasks), userFarmEntities, userFarm),
  );

export const filteredTaskCardContentSelector = createSelector(
  [tasksSelector, tasksFilterSelector, userFarmEntitiesSelector, loginSelector],
  (tasks, filters, userFarmEntities, userFarm) =>
    sortTaskCardContent(
      getTaskContents(filterTasks(tasks, filters), userFarmEntities, userFarm),
      filters[IS_ASCENDING],
    ),
);

export const taskCardContentByManagementPlanSelector = (management_plan_id) =>
  createSelector(
    [tasksByManagementPlanIdSelector(management_plan_id), userFarmEntitiesSelector, loginSelector],
    (tasks, userFarmEntities, { farm_id }) =>
      sortTaskCardContent(getTaskContents(tasks, userFarmEntities, { farm_id })),
  );

export const getTaskStatus = (task) => {
  if (task.complete_date) return 'completed';
  if (task.abandon_date) return 'abandoned';
  if (new Date(task.due_date) >= new Date().setHours(0, 0, 0, 0)) return 'planned';
  return 'late';
};

const getCropVarietyName = (managementPlans) => {
  const cropVarietyNameSet = new Set();
  for (const managementPlan of managementPlans) {
    const cropVarietyName = managementPlan.crop_variety.crop_variety_name;
    cropVarietyNameSet.add(cropVarietyName);
    if (cropVarietyNameSet.size > 1) return i18n.t('TASK.CARD.MULTIPLE_CROPS');
  }
  // get first element of set
  const cropVarietyName = cropVarietyNameSet.values()?.next()?.value;
  const plantingIds = new Set(managementPlans.map(({ management_plan_id }) => management_plan_id));
  const plantingName = plantingIds.size === 1 && managementPlans[0].name;
  return plantingName ? `${cropVarietyName} · ${plantingName}` : cropVarietyName;
};

const getLocationNameOfTask = (managementPlans, locations, taskType) => {
  if (isTaskType(taskType, 'TRANSPLANT_TASK'))
    return getLocationNameOfTransplantTask(managementPlans);
  if (isTaskType(taskType, 'PLANT_TASK')) return getLocationNameOfPlantTask(managementPlans);
  const locationNameSet = new Set();
  for (const managementPlan of managementPlans) {
    const locationNameName = getLocationName(managementPlan.planting_management_plan);
    locationNameSet.add(locationNameName);
    if (locationNameSet.size > 1) return i18n.t('TASK.CARD.MULTIPLE_LOCATIONS');
  }
  for (const location of locations) {
    const locationNameName = location.name;
    locationNameSet.add(locationNameName);
    if (locationNameSet.size > 1) return i18n.t('TASK.CARD.MULTIPLE_LOCATIONS');
  }

  if (locationNameSet.size == 0) return i18n.t('TASK.CARD.NO_LOCATION');

  return locationNameSet.values()?.next()?.value;
};

const getLocationNameOfTransplantTask = (managementPlans) => {
  return getLocationName(managementPlans[0].planting_management_plan);
};

const getLocationNameOfPlantTask = (managementPlans) => {
  return getLocationName(managementPlans[0].planting_management_plan);
};
