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

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogTitle, IconButton } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import CloseIcon from '../../../assets/images/close-x.svg?react';
import useFilePickerUpload from '../../../components/FilePicker/useFilePickerUpload';
import PureTaskComplete from '../../../components/Task/TaskComplete';
import PureCompleteStepOne from '../../../components/Task/TaskComplete/StepOne';
import PureHarvestCompleteQuantity from '../../../components/Task/TaskComplete/HarvestComplete/Quantity';
import PureHarvestUses from '../../../components/Task/TaskComplete/HarvestComplete/HarvestUses';
import type { UserFarm } from '../../../types';
import { useHasCertifications } from '../../../hooks/useHasCertifications';
import { harvestUseTypesSelector } from '../../harvestUseTypeSlice';
import {
  hookFormPersistSelector,
  hookFormPersistUnMount,
  resetAndUnLockFormData,
  setFormData,
} from '../../hooks/useHookFormPersist/hookFormPersistSlice';
import { productsForTaskTypeSelector } from '../../productSlice';
import { taskWithProductSelector } from '../../taskSlice';
import { isAdminSelector, measurementSelector, userFarmSelector } from '../../userFarmSlice';
import { completeTask } from '../saga';
import { isTaskType } from '../useIsTaskType';
import AddHarvestUseTypeModal from './HarvestComplete/AddHarvestUseType';

type Step = 'quantity' | 'harvestUses' | 'details' | 'complete';

type TaskCompleteDialogProps = {
  taskId: number;
  onClose: () => void;
};

const previousSteps: Partial<Record<Step, Step>> = {
  harvestUses: 'quantity',
};

export default function TaskCompleteDialog({ taskId, onClose }: TaskCompleteDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const dispatch = useDispatch();
  const selectTask = useMemo(() => taskWithProductSelector(taskId), [taskId]);
  const task = useSelector(selectTask);
  const taskType = task?.taskType;
  const products = useSelector((state) => productsForTaskTypeSelector(state, taskType));
  const userFarm = useSelector(userFarmSelector) as UserFarm;
  const system = useSelector(measurementSelector);
  const isAdmin = useSelector(isAdminSelector);
  const persistedFormData = useSelector(hookFormPersistSelector);
  const harvestUseTypes = useSelector(harvestUseTypesSelector);
  const interested = useHasCertifications();
  const { isUploading, ...filePickerFunctions } = useFilePickerUpload();
  const persistStep = useRef<(() => void) | null>(null);
  const [showAddHarvestType, setShowAddHarvestType] = useState(false);

  const initialStep: Step = isTaskType(taskType, 'HARVEST_TASK')
    ? 'quantity'
    : taskType?.farm_id && !task?.animals?.length && !task?.animal_batches?.length
    ? 'complete'
    : 'details';
  const [step, setStep] = useState<Step>(initialStep);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    dispatch(resetAndUnLockFormData());
    dispatch(setFormData({ ...task, duration: task?.duration || undefined }));
    setReady(true);
    return () => {
      dispatch(resetAndUnLockFormData());
    };
  }, [dispatch, taskId]);

  function useDialogFormPersist(
    getValues: () => object,
    _persistedPaths?: string[],
    propertiesToKeep?: string[],
  ) {
    useLayoutEffect(() => {
      persistStep.current = () =>
        dispatch(hookFormPersistUnMount({ values: getValues(), propertiesToKeep }));
      return () => {
        persistStep.current = null;
      };
    }, [getValues, propertiesToKeep]);

    return { persistedData: persistedFormData, historyCancel: onClose };
  }

  const goToStep = (nextStep: Step) => {
    persistStep.current?.();
    setStep(nextStep);
  };

  const previousStep =
    step === 'complete' && initialStep !== 'complete'
      ? initialStep === 'quantity'
        ? 'harvestUses'
        : 'details'
      : previousSteps[step];
  const dialog = {
    onCancel: onClose,
    onBack: previousStep ? () => goToStep(previousStep) : undefined,
    busy: isUploading,
  };
  const formProps = {
    dialog,
    onGoBack: dialog.onBack,
    persistedFormData,
    useHookFormPersist: useDialogFormPersist,
  };
  return (
    <Dialog open onClose={isUploading ? undefined : onClose} aria-labelledby={titleId} fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span id={titleId}>
          {task?.complete_date ? t('REVISION_PROMPT.FIX_IT_NOW') : t('TASK.COMPLETE_TASK')}
        </span>
        <IconButton aria-label={t('common:CLOSE')} onClick={onClose} disabled={isUploading}>
          <CloseIcon aria-hidden="true" />
        </IconButton>
      </DialogTitle>
      {ready && task && step === 'quantity' && (
        <PureHarvestCompleteQuantity
          {...formProps}
          system={system}
          task={task}
          onContinue={() => goToStep('harvestUses')}
        />
      )}
      {ready && task && step === 'harvestUses' && (
        <PureHarvestUses
          {...formProps}
          system={system}
          task={task}
          amount={persistedFormData.actual_quantity}
          unit={persistedFormData.actual_quantity_unit?.label}
          harvestUseTypes={harvestUseTypes}
          onAddHarvestType={() => setShowAddHarvestType(true)}
          onContinue={() => goToStep('complete')}
        />
      )}
      {ready && task && step === 'details' && (
        <PureCompleteStepOne
          {...formProps}
          onContinue={() => goToStep('complete')}
          system={system}
          farm={{ farm_id: userFarm.farm_id, country_id: userFarm.country_id, interested }}
          selectedTaskType={taskType}
          products={products}
          selectedTask={task}
          filePickerFunctions={filePickerFunctions}
          isUploading={isUploading}
          isAdmin={isAdmin}
        />
      )}
      {ready && task && step === 'complete' && (
        <PureTaskComplete
          {...formProps}
          onSave={(data: object) => {
            dispatch(completeTask({ task_id: taskId, data, stayOnPage: true }));
            onClose();
          }}
        />
      )}
      {showAddHarvestType && (
        <AddHarvestUseTypeModal
          harvestUseTypes={harvestUseTypes.map(
            ({ harvest_use_type_name }: { harvest_use_type_name: string }) => harvest_use_type_name,
          )}
          dismissModal={() => setShowAddHarvestType(false)}
        />
      )}
    </Dialog>
  );
}
