/*
 *  Copyright 2019, 2020, 2021, 2022 LiteFarm.org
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

import Layout from '../../components/Layout';
import { Badge, Checkbox, FormControlLabel, Tab, Tabs } from '@mui/material';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';
import { PickersDay } from '@mui/x-date-pickers/PickersDay';
import moment from 'moment';
import { getDateInputFormat } from '../../util/moment';
import { useTranslation } from 'react-i18next';
import PageTitle from '../../components/PageTitle/v2';
import { Semibold, Underlined } from '../../components/Typography';
import { useDispatch, useSelector } from 'react-redux';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { isAdminSelector, userFarmsByFarmSelector, userFarmSelector } from '../userFarmSlice';
import { resetAndUnLockFormData } from '../hooks/useHookFormPersist/hookFormPersistSlice';
import { getManagementPlansAndTasks } from '../saga';
import TaskCard from './TaskCard';
import Button from '../../components/Form/Button';
import ModalComponent from '../../components/Modals/ModalComponent/v2';
import { taskEntitiesSelector } from '../taskSlice';
import { completeTask, DEFAULT_TASK_DURATION_MINUTES, deleteTask } from './saga';
import { isTaskType } from './useIsTaskType';
import { onAddTask } from './onAddTask';
import TasksFilterPage from '../Filter/Tasks';
import {
  isFilterCurrentlyActiveSelector,
  setTasksFilter,
  tasksFilterSelector,
  setTasksFilterUnassignedDueThisWeek,
  setTasksFilterDueToday,
  updateTasksFilterObjects,
  clearTasksFilter,
} from '../filterSlice';
import ActiveFilterBox from '../../components/ActiveFilterBox';
import PureTaskDropdownFilter from '../../components/PopupFilter/PureTaskDropdownFilter';
import produce from 'immer';
import { IS_ASCENDING } from '../Filter/constants';
import { WEEKLY_UNASSIGNED_TASKS, DAILY_TASKS_DUE_TODAY } from '../Notification/constants';
import { filteredTaskCardContentSelector } from './taskCardContentSelector';
import TaskCount from '../../components/Task/TaskCount';
import { getAllUserFarmsByFarmId } from '../Profile/People/saga';
import { defaultTaskTypesSelector, userCreatedTaskTypesSelector } from '../taskTypeSlice';
import { getSupportedTaskTypesSet } from '../../components/Task/getSupportedTaskTypesSet';
import Drawer from '../../components/Drawer';
import LocationCreationModal from '../../components/LocationCreationModal';
import useLocations from '../../hooks/location/useLocations';
import styles from './styles.module.scss';

const showsSelectionCheckbox = ({ status }) => status !== 'completed' && status !== 'abandoned';

const canSelectTask = (task) => showsSelectionCheckbox(task) && !task.to_sync;

const TaskDay = React.forwardRef(function TaskDay({ counts, ...props }, ref) {
  const { t } = useTranslation();
  const count = !props.outsideCurrentMonth && counts.get(getDateInputFormat(props.day));
  const date = props.day.format('LL');

  return (
    <Badge color="primary" badgeContent={count ? String(count) : null} overlap="circular">
      <PickersDay
        {...props}
        ref={ref}
        aria-label={count ? `${date}, ${t('TASK.TASKS_COUNT', { count })}` : date}
      />
    </Badge>
  );
});

export default function TaskPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isAdmin = useSelector(isAdminSelector);
  const { user_id, farm_id, first_name, last_name } = useSelector(userFarmSelector);
  const tasksById = useSelector(taskEntitiesSelector);
  const [showDurationWarning, setShowDurationWarning] = useState(false);
  const filteredTasks = useSelector(filteredTaskCardContentSelector);
  const [view, setView] = useState('list');
  const [selectedDate, setSelectedDate] = useState(() => moment());
  const calendarCounts = useMemo(() => {
    const counts = new Map();
    if (view === 'calendar') {
      for (const task of filteredTasks) {
        const date = getDateInputFormat(task.date);
        counts.set(date, (counts.get(date) ?? 0) + 1);
      }
    }
    return counts;
  }, [filteredTasks, view]);
  const selectedDay = getDateInputFormat(selectedDate);
  const taskCardContents =
    view === 'calendar'
      ? filteredTasks.filter((task) => getDateInputFormat(task.date) === selectedDay)
      : filteredTasks;
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const dispatch = useDispatch();
  const activeUsers = useSelector(userFarmsByFarmSelector).filter(
    (user) => user.status !== 'Inactive',
  );
  const defaultTaskTypes = useSelector(defaultTaskTypesSelector);
  const customTaskTypes = useSelector(userCreatedTaskTypesSelector);
  const { locations = [] } = useLocations();

  const tasksFilter = useSelector(tasksFilterSelector);
  const isFilterCurrentlyActive = useSelector(isFilterCurrentlyActiveSelector('tasks'));

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const onFilterClose = () => {
    setIsFilterOpen(false);
  };
  const onFilterOpen = () => {
    setIsFilterOpen(true);
  };

  const [createLocation, setCreateLocation] = useState(false);

  const dismissLocationCreationModal = () => {
    setCreateLocation(false);
  };

  const handleAddTask = () => {
    if (locations.length) {
      onAddTask(dispatch, navigate, {})();
    } else {
      setCreateLocation(true);
    }
  };

  const taskTypes = useMemo(() => {
    const supportedTaskTypes = getSupportedTaskTypesSet(true, true);
    const taskTypes = [];
    for (const type of defaultTaskTypes) {
      if (type.deleted === false && supportedTaskTypes.has(type.task_translation_key)) {
        taskTypes.push(type);
      }
    }
    for (const type of customTaskTypes) {
      if (type.deleted === false) {
        taskTypes.push(type);
      }
    }
    return taskTypes;
  }, [defaultTaskTypes, customTaskTypes]);

  useEffect(() => {
    dispatch(updateTasksFilterObjects({ activeUsers, taskTypes, locations, t }));
  }, [activeUsers.length, taskTypes.length]);

  useEffect(() => {
    dispatch(getAllUserFarmsByFarmId());
    dispatch(getManagementPlansAndTasks());
    dispatch(resetAndUnLockFormData());

    const context = location.state;

    let notificationDate;
    if (context?.notification_date) {
      const tempDate = new Date(context?.notification_date);
      notificationDate = new Date(
        tempDate.getUTCFullYear(),
        tempDate.getUTCMonth(),
        tempDate.getUTCDate(),
      );
    } else {
      notificationDate = new Date();
    }

    switch (context?.notification_type) {
      case WEEKLY_UNASSIGNED_TASKS:
        dispatch(setTasksFilterUnassignedDueThisWeek({ date: notificationDate }));
        break;
      case DAILY_TASKS_DUE_TODAY:
        dispatch(
          setTasksFilterDueToday({ user_id, first_name, last_name, date: notificationDate }),
        );
        break;
      default:
        break;
    }
  }, []);

  const assigneeValue = useMemo(() => {
    let unassigned;
    let myTask;
    for (const [assignee, { active }] of Object.entries(tasksFilter.ASSIGNEE)) {
      if (assignee === 'unassigned' && active) {
        unassigned = true;
      } else if (assignee === user_id && active) {
        myTask = true;
      } else if (active) {
        return undefined;
      }
    }
    if (unassigned && !myTask) return 'unassigned';
    if (myTask) return 'myTask';
    return 'all';
  }, [tasksFilter.ASSIGNEE]);
  const onAssigneeChange = (e) => {
    const assigneeValue = e.target.value;
    dispatch(
      setTasksFilter(
        produce(tasksFilter, (tasksFilter) => {
          for (const assignee in tasksFilter.ASSIGNEE) {
            tasksFilter.ASSIGNEE[assignee].active = false;
          }
          if (assigneeValue === 'myTask') {
            tasksFilter.ASSIGNEE[user_id] = { active: true, label: `${first_name} ${last_name}` };
          } else if (assigneeValue === 'unassigned') {
            tasksFilter.ASSIGNEE.unassigned = { active: true, label: t('TASK.UNASSIGNED') };
          }
        }),
      ),
    );
  };
  const onDateOrderChange = (e) => {
    const dateOrderValue = e.target.value;
    dispatch(
      setTasksFilter(
        produce(tasksFilter, (tasksFilter) => {
          tasksFilter[IS_ASCENDING] = dateOrderValue === 'ascending';
        }),
      ),
    );
  };
  const resetFilter = () => dispatch(clearTasksFilter());
  const selectableTasks = isAdmin ? taskCardContents.filter(canSelectTask) : [];
  const selectableVisibleTaskIds = selectableTasks.map((task) => task.task_id);
  const selectedTasks = selectableTasks.filter((task) => selectedTaskIds.includes(task.task_id));
  const selectedVisibleTaskIds = selectedTasks.map((task) => task.task_id);
  const hasPlanting = selectedTasks.some((task) => isTaskType(task.taskType, 'PLANT_TASK'));
  const completionIds = selectedTasks
    .filter((task) => !isTaskType(task.taskType, 'HARVEST_TASK'))
    .map((task) => task.task_id);
  const allVisibleTasksSelected = selectedVisibleTaskIds.length === selectableVisibleTaskIds.length;

  const toggleVisibleTaskSelection = (event) => {
    const { checked } = event.target;
    setSelectedTaskIds((ids) => {
      const hiddenSelection = ids.filter((id) => !selectableVisibleTaskIds.includes(id));
      return checked ? [...hiddenSelection, ...selectableVisibleTaskIds] : hiddenSelection;
    });
  };

  const toggleTaskSelection = (taskId, checked) => {
    setSelectedTaskIds((ids) => (checked ? [...ids, taskId] : ids.filter((id) => id !== taskId)));
  };

  const changeDate = (date) => {
    if (date && !date.isSame(selectedDate, 'day')) {
      setSelectedDate(date);
      setSelectedTaskIds([]);
    }
  };

  const closeDurationWarning = () => setShowDurationWarning(false);

  const completeSelectedTasks = () => {
    closeDurationWarning();
    dispatch(completeTask({ task_ids: completionIds, stayOnPage: true }));
    setSelectedTaskIds((ids) => ids.filter((id) => !completionIds.includes(id)));
  };

  const requestCompletion = () => {
    if (completionIds.some((id) => tasksById[id]?.duration == null)) {
      setShowDurationWarning(true);
      return;
    }
    completeSelectedTasks();
  };

  const deleteSelectedTasks = () => {
    dispatch(deleteTask({ task_ids: selectedVisibleTaskIds, stayOnPage: true }));
    setSelectedTaskIds([]);
  };

  const taskList = (
    <>
      {selectedVisibleTaskIds.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
          <FormControlLabel
            control={
              <Checkbox
                checked={allVisibleTasksSelected}
                indeterminate={!allVisibleTasksSelected}
                onChange={toggleVisibleTaskSelection}
              />
            }
            label={t('common:SELECT_ALL')}
          />
          <Button color="secondary" onClick={() => setSelectedTaskIds([])}>
            {t('common:CANCEL')}
          </Button>
          <Button disabled={!completionIds.length} onClick={requestCompletion}>
            {t('TASK.COMPLETE_SELECTED')}
          </Button>
          {!hasPlanting && (
            <Button color="error" onClick={deleteSelectedTasks}>
              {t('TASK.DELETE.DELETE_SELECTED')}
            </Button>
          )}
          {completionIds.length < selectedVisibleTaskIds.length && (
            <span>{t('TASK.COMPLETE_HARVEST_INDIVIDUALLY')}</span>
          )}
        </div>
      )}
      {taskCardContents.length > 0 ? (
        taskCardContents.map((task) => (
          <TaskCard
            key={task.task_id}
            onClick={() => navigate(`/tasks/${task.task_id}/read_only`)}
            style={{ marginBottom: '14px' }}
            selectionCheckbox={
              isAdmin &&
              showsSelectionCheckbox(task) && (
                <Checkbox
                  checked={selectedVisibleTaskIds.includes(task.task_id)}
                  disabled={task.to_sync}
                  inputProps={{ 'aria-label': t('TASK.SELECT_TASK') }}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => toggleTaskSelection(task.task_id, event.target.checked)}
                />
              )
            }
            {...task}
          />
        ))
      ) : (
        <Semibold style={{ color: 'var(--teal700)' }}>{t('TASK.NO_TASKS_TO_DISPLAY')}</Semibold>
      )}
    </>
  );

  return (
    <>
      <Layout>
        <PageTitle title={t('TASK.PAGE_TITLE')} style={{ paddingBottom: '20px' }} />
        <Tabs
          className={view === 'calendar' ? styles.calendarTabs : undefined}
          value={view}
          variant="fullWidth"
          aria-label={t('TASK.PAGE_TITLE')}
          onChange={(_, nextView) => {
            setView(nextView);
            setSelectedTaskIds([]);
          }}
        >
          <Tab value="list" label={t('TASK.LIST_VIEW')} />
          <Tab value="calendar" label={t('TASK.CALENDAR_VIEW')} />
        </Tabs>
        <PureTaskDropdownFilter
          onDateOrderChange={onDateOrderChange}
          isAscending={tasksFilter[IS_ASCENDING]}
          onAssigneeChange={onAssigneeChange}
          assigneeValue={assigneeValue}
          onFilterOpen={onFilterOpen}
          isFilterActive={isFilterCurrentlyActive}
          onAddTask={handleAddTask}
        />
        <Drawer title={t('TASK.FILTER.TITLE')} isOpen={isFilterOpen} onClose={onFilterClose}>
          <TasksFilterPage onGoBack={onFilterClose} />
        </Drawer>
        {isFilterCurrentlyActive && (
          <div style={{ marginBottom: '32px' }}>
            <ActiveFilterBox pageFilter={tasksFilter} pageFilterKey={'tasks'} />
            <div style={{ marginTop: '12px' }}>
              <Underlined style={{ color: '#AA5F04' }} onClick={resetFilter}>
                {t('FILTER.CLEAR_ALL_FILTERS')}
              </Underlined>
            </div>
          </div>
        )}

        {view === 'calendar' ? (
          <div className={styles.calendarLayout}>
            <div className={styles.calendarCard}>
              <DateCalendar
                value={selectedDate}
                onChange={changeDate}
                onMonthChange={changeDate}
                slots={{ day: TaskDay }}
                slotProps={{ day: { counts: calendarCounts } }}
              />
            </div>
            <div className={styles.tasksCard}>
              <div className={styles.dayHeader}>
                <Semibold>{selectedDate.format('LL')}</Semibold>
                <TaskCount count={taskCardContents.length} />
              </div>
              {taskList}
            </div>
          </div>
        ) : (
          <>
            <TaskCount count={taskCardContents.length} />
            {taskList}
          </>
        )}
      </Layout>

      {showDurationWarning && (
        <ModalComponent
          warning
          title={t('TASK.BULK_CONFIRM_TITLE')}
          contents={[
            t('TASK.BULK_DURATION_WARNING', { minutes: DEFAULT_TASK_DURATION_MINUTES }),
            t('TASK.BULK_DURATION_ADVICE'),
          ]}
          dismissModal={closeDurationWarning}
          buttonGroup={
            <>
              <Button sm color="secondary" onClick={closeDurationWarning}>
                {t('common:CANCEL')}
              </Button>
              <Button sm onClick={completeSelectedTasks}>
                {t('TASK.BULK_CONFIRM')}
              </Button>
            </>
          }
        />
      )}
      {createLocation && (
        <LocationCreationModal
          title={t('LOCATION_CREATION.TASK_TITLE')}
          body={
            isAdmin ? t('LOCATION_CREATION.TASK_BODY') : t('LOCATION_CREATION.TASK_BODY_WORKER')
          }
          dismissModal={dismissLocationCreationModal}
          isAdmin={isAdmin}
        />
      )}
    </>
  );
}
