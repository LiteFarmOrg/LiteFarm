import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useMatch, useNavigate } from 'react-router-dom';

import { useDispatch, useSelector } from 'react-redux';
import { isAdminSelector, userFarmsByFarmSelector, userFarmSelector } from '../../userFarmSlice';
import { taskSelector } from '../../taskSlice';
import CloseIcon from '../../../assets/images/close-x.svg?react';
import MoreHorizontalIcon from '../../../assets/images/more-horizontal.svg?react';
import { PureTaskCard } from '../../../components/CardWithStatus/TaskCard/TaskCard';
import Button from '../../../components/Form/Button';
import TaskQuickAssignModal from '../../../components/Modals/QuickAssignModal';
import UpdateTaskDateModal from '../../../components/Modals/UpdateTaskDateModal';
import { assignTask, assignTasksOnDate, changeTaskDate, deleteTask } from '../saga';
import { getLanguageFromLocalStorage } from '../../../util/getLanguageFromLocalStorage';
import { isTaskType } from '../useIsTaskType';
import { getDateInputFormat } from '../../../util/moment';
import RepeatTaskDialog from '../../../components/Task/RepeatTaskDialog';
import TaskAbandon from '../TaskAbandon';
import TaskCompleteDialog from '../TaskComplete/TaskCompleteDialog';

const TaskCard = ({
  task_id,
  taskType,
  status,
  locationName,
  cropVarietyName,
  completeOrDueDate,
  assignee = null,
  style,
  onClick = null,
  selected,
  selectionCheckbox,
  happiness,
  classes = { card: {} },
  revision_date,
  revised_by_user_id,
  to_sync = false,
  ...props
}) => {
  const [showTaskAssignModal, setShowTaskAssignModal] = useState();
  const [showDateAssignModal, setShowDateAssignModal] = useState();
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [showRepeatTask, setShowRepeatTask] = useState(false);
  const [showAbandonTask, setShowAbandonTask] = useState(false);
  const [showCompleteTask, setShowCompleteTask] = useState(false);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const confirmationTitleId = useId();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isTaskList = !!useMatch('/tasks');
  const dispatch = useDispatch();
  const task = useSelector(taskSelector(task_id));
  const canManageTasks = useSelector(isAdminSelector);
  const onChangeTaskDate = (date) => {
    dispatch(changeTaskDate({ task_id, due_date: date + 'T00:00:00.000' }));
  };
  const onAssignTasksOnDate = (task) => dispatch(assignTasksOnDate(task));
  const onAssignTask = (task) => dispatch(assignTask(task));
  const users = useSelector(userFarmsByFarmSelector).filter((user) => user.status !== 'Inactive');
  const user = useSelector(userFarmSelector);
  const immutableStatus = ['completed', 'abandoned'];
  let isAssignee = false;
  let isAdmin = false;
  let taskUnassigned = false;
  const language = getLanguageFromLocalStorage();

  if (user) {
    isAdmin = user.is_admin;
  }
  if (assignee) {
    isAssignee = user.user_id === assignee.user_id;
  } else {
    taskUnassigned = true;
  }
  const reviser = users.find((user) => user.user_id === revised_by_user_id);
  const isCurrent = !immutableStatus.includes(status);
  const canAct = !!task && !to_sync;
  const isPlantingTask = isTaskType(taskType, 'PLANT_TASK');
  const repeatStartDate = task?.due_date || task?.abandon_date || task?.complete_date;
  const canRepeat =
    canManageTasks && !!repeatStartDate && (!isPlantingTask || status === 'planned');
  const isCompleted = status === 'completed';
  const canComplete =
    (isCurrent || isCompleted) &&
    (user?.user_id === task?.assignee_user_id || (assignee?.role_id === 4 && isAdmin));
  const canAbandon =
    isCurrent && (isAssignee || user?.user_id === task?.owner_user_id || canManageTasks);
  const canDelete = canAct && isCurrent && canManageTasks;
  const hasActions = isTaskList && canAct && (canRepeat || canComplete || canAbandon || canDelete);
  const plantingPlan = isPlantingTask ? task?.managementPlans?.[0] : undefined;
  const closeMenu = () => setMenuAnchor(null);
  const closeConfirmation = () => setShowDeleteConfirmation(false);

  const confirmDelete = () => {
    closeConfirmation();
    if (isPlantingTask) {
      const { crop_variety_id, planting_management_plan } = plantingPlan;
      navigate(
        `/crop/${crop_variety_id}/management_plan/${planting_management_plan.management_plan_id}/tasks`,
      );
    } else {
      dispatch(deleteTask({ task_id, stayOnPage: true }));
    }
  };

  const card = (
    <PureTaskCard
      taskType={taskType}
      status={status}
      locationName={locationName}
      cropVarietyName={cropVarietyName}
      completeOrDueDate={completeOrDueDate}
      abandonDate={props['abandon_date']}
      assignee={assignee}
      style={style}
      onClick={onClick}
      onClickAssignee={() => {
        if (!immutableStatus.includes(status) && (isAssignee || isAdmin || taskUnassigned)) {
          setShowTaskAssignModal(true);
        }
      }}
      onClickCompleteOrDueDate={() => {
        if (!immutableStatus.includes(status) && isAdmin) {
          setShowDateAssignModal(true);
        }
      }}
      selected={selected}
      happiness={happiness}
      classes={classes}
      isAdmin={isAdmin}
      isAssignee={isAssignee}
      language={language}
      revision_date={revision_date}
      reviser={reviser}
      to_sync={to_sync}
      selectionCheckbox={selectionCheckbox}
      actions={
        hasActions && (
          <IconButton
            aria-label={t('TASK.TASK')}
            aria-haspopup="menu"
            aria-expanded={!!menuAnchor}
            sx={{ alignSelf: 'center', marginInlineStart: 'auto', flexShrink: 0 }}
            onClick={(event) => {
              event.stopPropagation();
              setMenuAnchor(event.currentTarget);
            }}
          >
            <MoreHorizontalIcon />
          </IconButton>
        )
      }
    />
  );

  return (
    <>
      {card}
      {hasActions && (
        <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={closeMenu}>
          {canRepeat && (
            <MenuItem
              divider={!canComplete && (canAbandon || canDelete)}
              sx={{ color: 'var(--grey900)' }}
              onClick={() => {
                closeMenu();
                setShowRepeatTask(true);
              }}
            >
              {t('TASK.REPEAT_TASK')}
            </MenuItem>
          )}
          {canComplete && (
            <MenuItem
              divider={canAbandon || canDelete}
              sx={{ color: 'var(--teal900)' }}
              onClick={() => {
                closeMenu();
                setShowCompleteTask(true);
              }}
            >
              {isCompleted ? t('REVISION_PROMPT.FIX_IT_NOW') : t('TASK.COMPLETE_TASK')}
            </MenuItem>
          )}
          {canAbandon && (
            <MenuItem
              sx={{ color: 'var(--yellow900)' }}
              onClick={() => {
                closeMenu();
                setShowAbandonTask(true);
              }}
            >
              {t('TASK.ABANDON.TITLE')}
            </MenuItem>
          )}
          {canDelete && (
            <MenuItem
              sx={{ color: 'var(--red700)' }}
              onClick={() => {
                closeMenu();
                setShowDeleteConfirmation(true);
              }}
            >
              {t('TASK.DELETE.DELETE_TASK')}
            </MenuItem>
          )}
        </Menu>
      )}
      {showCompleteTask && canAct && canComplete && (
        <TaskCompleteDialog taskId={task_id} onClose={() => setShowCompleteTask(false)} />
      )}
      {showDeleteConfirmation && (
        <Dialog open onClose={closeConfirmation} aria-labelledby={confirmationTitleId} fullWidth>
          <DialogTitle
            sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <span id={confirmationTitleId}>
              {isPlantingTask
                ? t('TASK.DELETE.CANT_DELETE_PLANTING_TASK')
                : t('TASK.DELETE.DELETE_TASK_QUESTION')}
            </span>
            <IconButton aria-label={t('common:CLOSE')} onClick={closeConfirmation}>
              <CloseIcon aria-hidden="true" />
            </IconButton>
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              {isPlantingTask
                ? t('TASK.DELETE.CANT_DELETE_ABANDON_INSTEAD')
                : t('TASK.DELETE.DELETE_TASK_MESSAGE')}
            </DialogContentText>
          </DialogContent>
          <DialogActions>
            <Button color="secondary" onClick={closeConfirmation}>
              {t('common:CANCEL')}
            </Button>
            <Button
              color={isPlantingTask ? 'primary' : 'error'}
              disabled={!canDelete || (isPlantingTask && !plantingPlan?.planting_management_plan)}
              onClick={confirmDelete}
            >
              {isPlantingTask ? t('TASK.DELETE.CANT_DELETE_ABANDON') : t('common:CONFIRM')}
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {showRepeatTask && repeatStartDate && (
        <RepeatTaskDialog
          taskId={task_id}
          startDate={getDateInputFormat(repeatStartDate)}
          language={language}
          onClose={() => setShowRepeatTask(false)}
        />
      )}
      {showAbandonTask && canAct && canAbandon && (
        <TaskAbandon taskId={task_id} onDismiss={() => setShowAbandonTask(false)} />
      )}
      {showTaskAssignModal && (
        <TaskQuickAssignModal
          task_id={task_id}
          due_date={completeOrDueDate}
          isAssigned={!!assignee}
          onAssignTasksOnDate={onAssignTasksOnDate}
          onAssignTask={onAssignTask}
          users={users}
          user={user}
          dismissModal={() => setShowTaskAssignModal(false)}
        />
      )}
      {showDateAssignModal && (
        <UpdateTaskDateModal
          due_date={completeOrDueDate}
          onChangeTaskDate={onChangeTaskDate}
          dismissModal={() => setShowDateAssignModal(false)}
        />
      )}
    </>
  );
};

TaskCard.propTypes = {
  selectionCheckbox: PropTypes.node,
  style: PropTypes.object,
  status: PropTypes.oneOf(['late', 'planned', 'completed', 'abandoned', 'forReview']),
  classes: PropTypes.shape({ container: PropTypes.object, card: PropTypes.object }),
  onClick: PropTypes.func,
  happiness: PropTypes.oneOf([1, 2, 3, 4, 5, 0, null]),
  locationName: PropTypes.string,
  taskType: PropTypes.object,
  cropVarietyName: PropTypes.string,
  completeOrDueDate: PropTypes.string,
  assignee: PropTypes.object,
  onClickAssignee: PropTypes.func,
  onClickCompleteOrDueDate: PropTypes.func,
  selected: PropTypes.bool,
  task_id: PropTypes.number,
};

export default TaskCard;
