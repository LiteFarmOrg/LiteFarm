/*
 *  Copyright 2019, 2020, 2021, 2022, 2023 LiteFarm.org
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
 *  GNU General Public License for more details, see <<https://www.gnu.org/licenses/>.>
 */

import Layout from '../../Layout';
import Button from '../../Form/Button';
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import PageTitle from '../../PageTitle/v2';
import Input from '../../Form/Input';
import InputAutoSize from '../../Form/InputAutoSize';
import { Label, Main, Semibold, IconLink, Text } from '../../Typography';
import { Trans } from 'react-i18next';
import styles from './styles.module.scss';
import PureManagementPlanTile from '../../CropTile/ManagementPlanTile';
import PureCropTileContainer from '../../CropTile/CropTileContainer';
import PageBreak from '../../PageBreak';
import { useForm } from 'react-hook-form';
import TimeSlider from '../../Form/Slider/TimeSlider';
import Rating from '../../Rating';
import Checkbox from '../../Form/Checkbox';
import PureCleaningTask from '../CleaningTask';
import PureFieldWorkTask from '../FieldWorkTask';
import PureSoilAmendmentTask from '../SoilAmendmentTask';
import PurePestControlTask from '../PestControlTask';
import { PureHarvestingTaskReadOnly, PureHavestTaskCompleted } from '../HarvestingTask/ReadOnly';
import { PurePlantingTask } from '../PlantingTask';
import LocationPicker from '../../LocationPicker/SingleLocationPicker';
import { StatusLabel } from '../../CardWithStatus/StatusLabel';
import { getTaskStatus } from '../../../containers/Task/taskCardContentSelector';
import { taskStatusTranslateKey } from '../../CardWithStatus/TaskCard/TaskCard';
import { TransplantLocationLabel } from './TransplantLocationLabel/TransplantLocationLabel';
import { isTaskType } from '../../../containers/Task/useIsTaskType';
import ReactSelect from '../../Form/ReactSelect';
import { BiPencil } from 'react-icons/bi';
import { FiAlertTriangle } from 'react-icons/fi';
import TrashIcon from '../../../assets/images/document/trash.svg?react';
import TaskQuickAssignModal from '../../Modals/QuickAssignModal';
import EditTaskWageModal from '../../Modals/EditTaskWageModal';
import { getDateInputFormat } from '../../../util/moment';
import UpdateTaskDateModal from '../../Modals/UpdateTaskDateModal';
import PureIrrigationTask from '../PureIrrigationTask';
import DeleteBox from './DeleteBox';
import { userFarmSelector } from '../../../containers/userFarmSlice';
import { useCurrencySymbol } from '../../../containers/hooks/useCurrencySymbol';
import { roundToTwo } from '../../../util/rounding';
import {
  formatTaskAnimalsAsInventoryIds,
  formatTaskReadOnlyDefaultValues,
} from '../../../util/task';
import PureMovementTask from '../MovementTask';
import PureSoilSampleTask from '../SoilSampleTask';
import AnimalInventory, { View } from '../../../containers/Animals/Inventory';
import PureIrrigationPrescription from '../../IrrigationPrescription';
import PureDocumentTile from '../../../containers/Documents/DocumentTile';
import PureDocumentTileContainer from '../../../containers/Documents/DocumentTile/DocumentTileContainer';
import RevisionPrompt from '../RevisionPrompt';
import RevisionInfoText from '../../RevisionInfoText';
import LocationList from './LocationList';
import RepeatTaskDialog from '../RepeatTaskDialog';
import TaskSeriesHistory from './TaskSeriesHistory';

export default function PureTaskReadOnly({
  onGoBack,
  onRepeatTaskSuccess,
  onComplete,
  onEdit,
  onAbandon,
  onGoToCropPlan,
  onDelete,
  task,
  users,
  user,
  isAdmin,
  system,
  products,
  externalIrrigationPrescription,
  hasCertifications,
  files = [],
  harvestUseTypes,
  maxZoomRef,
  getMaxZoom,
  onAssignTasksOnDate,
  onAssignTask,
  onChangeTaskDate,
  onChangeTaskWage,
  wage_at_moment,
  override_hourly_wage,
  language,
  initialTaskAction,
}) {
  const { t } = useTranslation();
  const taskType = task.taskType;
  const { date, dateLabel, secondDate, secondDateLabel } = useMemo(() => {
    if (task.abandon_date) {
      return {
        date: getDateInputFormat(task.abandon_date),
        dateLabel: t('TASK.ABANDON.DATE'),
        secondDate: getDateInputFormat(task.due_date),
        secondDateLabel: t('TASK.DUE_DATE'),
      };
    } else if (task.complete_date) {
      return {
        date: getDateInputFormat(task.complete_date),
        dateLabel: t('TASK.COMPLETE.DATE'),
        secondDate: getDateInputFormat(task.due_date),
        secondDateLabel: t('TASK.DUE_DATE'),
      };
    } else {
      return {
        date: getDateInputFormat(task.due_date),
        dateLabel: t('TASK.DUE_DATE'),
        secondDate: null,
        secondDateLabel: null,
      };
    }
  }, [task]);
  const owner_user_id = task.owner_user_id;
  const {
    register,
    handleSubmit,
    watch,
    getValues,
    control,
    setValue,
    reset,
    getFieldState,
    formState: { errors, isValid },
  } = useForm({
    mode: 'onChange',
    shouldUnregister: false,
    defaultValues: formatTaskReadOnlyDefaultValues(task),
  });

  const fieldWorkType = task.field_work_task?.field_work_task_type;
  useEffect(() => {
    if (fieldWorkType) {
      setValue('field_work_task.field_work_task_type', fieldWorkType);
    }
  }, [fieldWorkType, setValue]);

  const taskAfterCompleteComponents = {
    HARVEST_TASK: (props) => (
      <PureHavestTaskCompleted system={system} {...props} harvestUseTypes={harvestUseTypes} />
    ),
  };

  const getUserById = (id) => users.find((user) => user.user_id === id);
  const assignee = getUserById(task.assignee_user_id);
  const isInactiveAssignee = assignee?.status === 'Inactive';
  let assigneeName = '';
  if (assignee !== undefined) {
    const fullName = `${assignee.first_name} ${assignee.last_name}`.trim();
    assigneeName = isInactiveAssignee ? `${fullName} (${t('STATUS.INACTIVE')})` : fullName;
  }

  const isAssignee = user.user_id === assignee?.user_id;
  const assignedToPseudoUser = assignee && assignee.role_id === 4;

  const isCompleted = !!task.complete_date;
  const isAbandoned = !!task.abandon_date;
  const isOtherReason = task.abandonment_reason === 'OTHER';
  const isCurrent = !isCompleted && !isAbandoned;
  const taskStatus = getTaskStatus(task);
  const isRevised = !!task.revision_date;
  const isTransplantTask = isTaskType(taskType, 'TRANSPLANT_TASK');

  const showTaskNotes = !isTaskType(taskType, 'PLANT_TASK') && !isTransplantTask;

  const [showTaskAssignModal, setShowTaskAssignModal] = useState(false);
  const [showDueDateModal, setShowDueDateModal] = useState(false);
  const [showTaskWageModal, setShowTaskWageModal] = useState(false);
  const repeatStartDate = task.due_date ? getDateInputFormat(task.due_date) : date;
  const [showRepeatTask, setShowRepeatTask] = useState(false);
  const [isDeleting, setIsDeleting] = useState(
    initialTaskAction === 'delete' && isAdmin && isCurrent,
  );

  const { country_id, farm_id } = useSelector(userFarmSelector);

  const currencySymbol = useCurrencySymbol();

  const hasWageOverride = !!override_hourly_wage;

  const canCompleteTask =
    user.user_id === task.assignee_user_id || (assignedToPseudoUser && user.is_admin);

  const canAbandonTask =
    user.user_id === task.assignee_user_id || user.user_id === owner_user_id || isAdmin;

  const preDelete = () => {
    setIsDeleting(true);
  };

  const isIrrigationTaskWithExternalPrescription =
    isTaskType(taskType, 'IRRIGATION_TASK') && externalIrrigationPrescription;
  const showLocations =
    (task.locations?.length || task.pinCoordinates?.length) &&
    !isIrrigationTaskWithExternalPrescription;

  return (
    <Layout
      buttonGroup={
        (canCompleteTask || canAbandonTask) &&
        isCurrent && (
          <>
            <Button
              data-cy="taskReadOnly-abandon"
              color={'secondary'}
              onClick={onAbandon}
              fullLength
              disabled={!canAbandonTask}
            >
              {t('TASK.ABANDON.ABANDON')}
            </Button>
            <Button
              data-cy="taskReadOnly-complete"
              color={'primary'}
              onClick={onComplete}
              fullLength
              disabled={!canCompleteTask}
            >
              {t('common:MARK_COMPLETE')}
            </Button>
          </>
        )
      }
    >
      <PageTitle
        onGoBack={onGoBack}
        style={{ marginBottom: '24px' }}
        title={t(`task:${taskType.task_translation_key}`) + ' ' + t('TASK.TASK')}
        label={
          <StatusLabel
            label={t(`TASK.STATUS.${taskStatusTranslateKey[taskStatus]}`)}
            color={taskStatus}
          />
        }
        subtext={
          isRevised && (
            <RevisionInfoText
              revisionDate={task.revision_date}
              reviser={getUserById(task.revised_by_user_id)}
              language={language}
            />
          )
        }
        classNames={{ subtext: styles.revisionInfo }}
      />
      {isAdmin && repeatStartDate && (
        <div style={{ display: 'flex', marginBottom: '24px' }}>
          <Button color="secondary" sm onClick={() => setShowRepeatTask(true)}>
            {t('TASK.REPEAT_TASK')}
          </Button>
        </div>
      )}
      <TaskSeriesHistory
        key={task.task_id}
        task={task}
        farmId={farm_id}
        users={users}
        isAdmin={isAdmin}
        language={language}
        repeating={showRepeatTask}
      />
      {isCompleted && canCompleteTask && (
        <RevisionPrompt onClick={onComplete} text={t('REVISION_PROMPT.UPDATE_THIS_TASK')} />
      )}
      <div className={styles.editableContainer}>
        <Input
          label={t('ADD_TASK.ASSIGNEE')}
          disabled={true}
          value={assigneeName ? assigneeName : t('TASK.UNASSIGNED')}
        />
        {isCurrent && (!assignee || isAdmin || isAssignee) && (
          <BiPencil
            data-cy="taskReadOnly-pencil"
            className={styles.pencil}
            onClick={(_) => setShowTaskAssignModal(true)}
          />
        )}
      </div>

      {isAdmin && (
        <div className={styles.editableContainer}>
          <div>
            <Label>{t('ADD_TASK.TASK_SPECIFIC_HOURLY_WAGE')}</Label>
            {hasWageOverride ? (
              <Text className={styles.taskWageSet}>
                <Trans
                  i18nKey="ADD_TASK.TASK_WAGE.TASK_WAGE_SET"
                  values={{ wage: `${currencySymbol}${roundToTwo(wage_at_moment)}` }}
                  components={{ strong: <strong /> }}
                />
              </Text>
            ) : (
              <Text className={styles.taskWageNotSet}>{t('ADD_TASK.TASK_WAGE.NO_TASK_WAGE')}</Text>
            )}
          </div>
          {isCurrent && (
            <BiPencil className={styles.pencil} onClick={() => setShowTaskWageModal(true)} />
          )}
        </div>
      )}

      <div className={styles.editableContainer}>
        <Input type={'date'} value={date} label={dateLabel} disabled />
        {isCurrent && isAdmin && (
          <BiPencil className={styles.pencil} onClick={(_) => setShowDueDateModal(true)} />
        )}
      </div>

      {secondDate && (
        <div className={styles.editableContainer}>
          <Input type={'date'} value={secondDate} label={secondDateLabel} disabled />
        </div>
      )}

      {showLocations ? (
        <>
          <Semibold className={styles.taskLocationsTitle}>{t('TASK.LOCATIONS')}</Semibold>
          <LocationList
            isTransplantTask={isTransplantTask}
            locations={task.locations}
            selectedLocationIds={task.selectedLocationIds}
          />
          {isTransplantTask && (
            <TransplantLocationLabel
              locations={task.locations}
              selectedLocationId={task.selectedLocationIds[0]}
              pinCoordinate={task.pinCoordinates[0]}
            />
          )}
          <LocationPicker
            onSelectLocation={() => {
              //  TODO: fix onSelectLocationRef in LocationPicker
            }}
            readOnlyPinCoordinates={task.pinCoordinates}
            style={{ minHeight: '320px', marginBottom: '40px' }}
            locations={task.locations}
            selectedLocationIds={task.selectedLocationIds || []}
            farmCenterCoordinate={user.grid_points}
            maxZoomRef={maxZoomRef}
            getMaxZoom={getMaxZoom}
            disableHover={true}
          />
        </>
      ) : null}

      {isIrrigationTaskWithExternalPrescription && (
        <div className={styles.irrigationPrescription}>
          <PureIrrigationPrescription
            fieldLocation={task.locations[0]}
            pivotCenter={externalIrrigationPrescription.pivot?.center}
            pivotRadiusInMeters={externalIrrigationPrescription.pivot?.radius}
            pivotArc={externalIrrigationPrescription.pivot?.arc}
            {...(externalIrrigationPrescription.prescription.uriData
              ? { uriData: externalIrrigationPrescription.prescription.uriData }
              : { vriData: externalIrrigationPrescription.prescription.vriData?.zones })}
            system={system}
          />
        </div>
      )}

      {Object.keys(task.managementPlansByLocation).map((location_id) => {
        return (
          <div key={location_id}>
            <div style={{ paddingBottom: '16px' }}>
              <PageBreak label={task.locationsById[location_id].name} />
            </div>
            <PureCropTileContainer gap={24}>
              {task.managementPlansByLocation[location_id]?.map((managementPlan) => {
                return (
                  <PureManagementPlanTile
                    key={managementPlan.management_plan_id}
                    managementPlan={managementPlan}
                    date={managementPlan.firstTaskDate}
                    status={managementPlan.status}
                  />
                );
              })}
            </PureCropTileContainer>
          </div>
        );
      })}

      {Object.keys(task.managementPlansByPinCoordinate).map((pin_coordinate) => {
        const managementPlan = task.managementPlansByPinCoordinate[pin_coordinate];
        return (
          <div key={pin_coordinate}>
            <div style={{ paddingBottom: '16px' }}>
              <PageBreak label={pin_coordinate} />
            </div>
            <PureCropTileContainer gap={24}>
              <PureManagementPlanTile
                managementPlan={managementPlan}
                date={managementPlan.firstTaskDate}
                status={managementPlan.status}
              />
            </PureCropTileContainer>
          </div>
        );
      })}

      {isCompleted && (
        <div>
          <Semibold className={styles.completeAbandonDetailsTitle}>
            {t('TASK.COMPLETION_DETAILS')}
          </Semibold>
          <TimeSlider
            style={{ marginBottom: '40px' }}
            label={t('TASK.DURATION')}
            initialTime={task.duration}
            setValue={() => {}}
            disabled={true}
          />
          <Main style={{ marginBottom: '24px' }}>{t('TASK.DID_YOU_ENJOY')}</Main>
          {task.happiness > 0 && (
            <div>
              <Label style={{ marginBottom: '12px' }}>{t('TASK.RATE_THIS_TASK')}</Label>
              <Rating
                className={styles.rating}
                style={{ width: '24px', height: '24px' }}
                viewOnly={true}
                stars={task.happiness}
              />
            </div>
          )}
          {!task.happiness && (
            <Checkbox label={t('TASK.PREFER_NOT_TO_SAY')} disabled defaultChecked />
          )}
          <InputAutoSize
            style={{ marginTop: '40px', marginBottom: '40px' }}
            label={t('TASK.COMPLETION_NOTES')}
            value={task.completion_notes}
            optional
            disabled
          />
          {taskAfterCompleteComponents[taskType.task_translation_key] !== undefined &&
            !taskType.farm_id &&
            taskAfterCompleteComponents[taskType.task_translation_key]({
              setValue,
              getValues,
              watch,
              control,
              register,
              errors,
              reset,
              getFieldState,
              disabled: true,
              farm: user,
              system,
              products,
              task,
              isCompleted,
            })}
        </div>
      )}

      {task.animals?.length || task.animal_batches?.length ? (
        <div className={styles.section}>
          <Semibold>{t('TASK.ANIMALS')}</Semibold>
          <AnimalInventory
            view={View.TASK_SUMMARY}
            preSelectedIds={
              formatTaskAnimalsAsInventoryIds(task.animals, task.animal_batches) || []
            }
            showLinks={false}
            showOnlySelected={true}
            showRemoved={isCompleted || isAbandoned}
          />
        </div>
      ) : null}

      {isAbandoned && (
        <div>
          <Semibold className={styles.completeAbandonDetailsTitle}>
            {t('TASK.ABANDONMENT_DETAILS')}
          </Semibold>

          <ReactSelect
            label={t('TASK.ABANDON.REASON_FOR_ABANDONMENT')}
            required={true}
            style={{ marginBottom: '24px' }}
            isDisabled={true}
            value={{
              label: t(`TASK.ABANDON.REASON.${task.abandonment_reason}`),
              value: task.abandonment_reason,
            }}
          />
          {isOtherReason && (
            <InputAutoSize
              style={{ marginTop: '40px', marginBottom: '40px' }}
              label={t('TASK.ABANDON.EXPLANATION')}
              value={task.other_abandonment_reason}
              disabled
            />
          )}

          {task.duration > 0 && (
            <TimeSlider
              style={{ marginBottom: '40px' }}
              label={t('TASK.DURATION')}
              initialTime={task.duration}
              setValue={() => {}}
              disabled={true}
            />
          )}

          <Main style={{ marginBottom: '24px' }}>{t('TASK.DID_YOU_ENJOY')}</Main>
          {task.happiness > 0 && (
            <div>
              <Label style={{ marginBottom: '12px' }}>{t('TASK.RATE_THIS_TASK')}</Label>
              <Rating
                className={styles.rating}
                style={{ width: '24px', height: '24px' }}
                viewOnly={true}
                stars={task.happiness}
              />
            </div>
          )}
          {!task.happiness && (
            <Checkbox label={t('TASK.PREFER_NOT_TO_SAY')} disabled defaultChecked />
          )}
          <InputAutoSize
            style={{ marginTop: '40px', marginBottom: '40px' }}
            label={t('TASK.ABANDON.NOTES')}
            value={task.abandonment_notes}
            optional
            disabled
          />
        </div>
      )}

      <Semibold className={styles.filesTitle}>
        {t(`task:${taskType.task_translation_key}`) + ' ' + t('TASK.DETAILS')}
      </Semibold>

      {taskComponents[taskType.task_translation_key] !== undefined &&
        !taskType.farm_id &&
        taskComponents[taskType.task_translation_key]({
          setValue,
          getValues,
          watch,
          control,
          register,
          reset,
          getFieldState,
          formState: { errors, isValid },
          errors,
          disabled: true,
          farm: { farm_id, country_id, interested: hasCertifications },
          system,
          products,
          task,
          isCompleted,
        })}
      {showTaskNotes && (
        <InputAutoSize
          style={{ marginBottom: '40px' }}
          label={t('common:NOTES')}
          value={task.notes}
          optional
          disabled
        />
      )}

      {!!files.length && (
        <div>
          <Semibold className={styles.filesTitle}>
            {isTaskType(taskType, 'IRRIGATION_TASK') &&
              t('IRRIGATION_PRESCRIPTION.IRRIGATION_PRESCRIPTION_FILES')}
            {isTaskType(taskType, 'SOIL_SAMPLE_TASK') && t('TASK.LAB_DOCUMENTS')}
          </Semibold>
          <PureDocumentTileContainer gap={16} padding={0}>
            {files.map((file, index) => (
              <PureDocumentTile
                key={index}
                title={file.file_name ?? file.url.split('/').at(-1)}
                extensionName={file.url.split('.').at(-1)}
                fileUrls={[file.url]}
                preview={file.thumbnail_url}
              />
            ))}
          </PureDocumentTileContainer>
        </div>
      )}

      {showRepeatTask && (
        <RepeatTaskDialog
          taskId={task.task_id}
          startDate={repeatStartDate}
          language={language}
          onClose={() => setShowRepeatTask(false)}
          onSaveSuccess={onRepeatTaskSuccess}
        />
      )}
      {isAdmin && isCurrent && !isDeleting && (
        <IconLink
          className={styles.deleteText}
          style={{ color: 'var(--grey600)' }}
          icon={
            <TrashIcon
              style={{
                fill: 'var(--grey600)',
                stroke: 'var(--grey600)',
                transform: 'translate(0px, 6px)',
              }}
            />
          }
          onClick={preDelete}
          isIconClickable
        >
          {t('TASK.DELETE.DELETE_TASK')}
        </IconLink>
      )}
      {isDeleting && isTaskType(taskType, 'PLANT_TASK') && (
        <DeleteBox
          color="warning"
          onOk={onGoToCropPlan}
          onCancel={() => setIsDeleting(false)}
          header={t('TASK.DELETE.CANT_DELETE_PLANTING_TASK')}
          headerIcon={<FiAlertTriangle />}
          message={t('TASK.DELETE.CANT_DELETE_ABANDON_INSTEAD')}
          primaryButtonLabel={t('TASK.DELETE.CANT_DELETE_ABANDON')}
        />
      )}
      {isDeleting && !isTaskType(taskType, 'PLANT_TASK') && (
        <DeleteBox
          color="error"
          onOk={onDelete}
          onCancel={() => setIsDeleting(false)}
          header={t('TASK.DELETE.DELETE_TASK_QUESTION')}
          headerIcon={<TrashIcon />}
          message={t('TASK.DELETE.DELETE_TASK_MESSAGE')}
          primaryButtonLabel={t('TASK.DELETE.CONFIRM_DELETION')}
        />
      )}
      {showTaskAssignModal && (
        <TaskQuickAssignModal
          task_id={task.task_id}
          due_date={task.complete_date || task.due_date}
          isAssigned={!!task?.assignee}
          onAssignTasksOnDate={onAssignTasksOnDate}
          onAssignTask={onAssignTask}
          users={users}
          user={user}
          dismissModal={() => setShowTaskAssignModal(false)}
        />
      )}
      {showTaskWageModal && (
        <EditTaskWageModal
          wage_at_moment={wage_at_moment}
          override_hourly_wage={override_hourly_wage}
          onSave={onChangeTaskWage}
          dismissModal={() => setShowTaskWageModal(false)}
        />
      )}
      {showDueDateModal && (
        <UpdateTaskDateModal
          due_date={date}
          onChangeTaskDate={onChangeTaskDate}
          dismissModal={() => setShowDueDateModal(false)}
        />
      )}
    </Layout>
  );
}

const taskComponents = {
  CLEANING_TASK: (props) => <PureCleaningTask {...props} />,
  FIELD_WORK_TASK: (props) => <PureFieldWorkTask {...props} />,
  SOIL_AMENDMENT_TASK: (props) => <PureSoilAmendmentTask {...props} />,
  PEST_CONTROL_TASK: (props) => <PurePestControlTask {...props} />,
  PLANT_TASK: (props) => <PurePlantingTask disabled isPlantTask={true} {...props} />,
  TRANSPLANT_TASK: (props) => <PurePlantingTask disabled isPlantTask={false} {...props} />,
  HARVEST_TASK: (props) => <PureHarvestingTaskReadOnly {...props} />,
  IRRIGATION_TASK: (props) => <PureIrrigationTask {...props} />,
  MOVEMENT_TASK: (props) => <PureMovementTask disabled {...props} />,
  SOIL_SAMPLE_TASK: (props) => <PureSoilSampleTask {...props} />,
};
