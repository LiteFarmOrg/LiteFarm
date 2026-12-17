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

import { v4 as uuid } from 'uuid';
import { useId, useMemo, useRef, useState } from 'react';
import { Dialog, DialogActions, DialogContent, DialogTitle, IconButton } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import CloseIcon from '../../assets/images/close-x.svg?react';
import Button from '../Form/Button';
import RepeatCropPlan from '../RepeatCropPlan';
import { Main } from '../Typography';
import { getDateWithDayOfWeek } from '../../util/date';
import { getManagementPlansAndTasks } from '../../containers/saga';
import { getTasks } from '../../containers/Task/saga';
import { isTaskType } from '../../containers/Task/useIsTaskType';
import { taskWithProductSelector } from '../../containers/taskSlice';
import { getRepeatTaskRequest, useCreateRepeatTaskMutation } from '../../store/api/repeatTask';

const PureRepeatCropPlan = RepeatCropPlan as unknown as React.ComponentType<{
  origStartDate: string;
  onPreviewTask: (preview: RepeatPreview) => void;
}>;

type RepeatPreview = { schedule: string; dates: string[]; rule: Record<string, unknown> };

type RepeatTaskDialogProps = {
  startDate: string;
  initialPreview?: RepeatPreview;
  language: string;
  onClose: () => void;
  onSaveSuccess?: () => void;
} & (
  | { taskId: number; onConfirmDates?: never }
  | { taskId?: never; onConfirmDates: (dates: string[], rule: RepeatPreview['rule']) => void }
);

export default function RepeatTaskDialog({
  startDate,
  initialPreview,
  language,
  taskId,
  onClose,
  onSaveSuccess,
  onConfirmDates,
}: RepeatTaskDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const selectTask = useMemo(() => taskWithProductSelector(taskId), [taskId]);
  const task = useSelector(selectTask);
  const [createRepeatTask] = useCreateRepeatTaskMutation();
  const [seriesId] = useState(() => uuid());
  const [preview, setPreview] = useState<RepeatPreview | null>(initialPreview ?? null);
  const repeatDates = preview?.dates ?? null;
  const [savedCount, setSavedCount] = useState(0);
  const [unconfirmedDates, setUnconfirmedDates] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const saveInProgress = useRef(false);
  const request = task && getRepeatTaskRequest(task);
  const canPreview = !!onConfirmDates || !!request;
  const isPlantingTask = isTaskType(task?.taskType, 'PLANT_TASK');
  const cropPlan = task?.managementPlans?.[0];
  const varietyId = cropPlan?.crop_variety_id;
  const planId = cropPlan?.planting_management_plan?.management_plan_id;
  const hasAttemptedSave = savedCount > 0 || unconfirmedDates.length > 0;

  const saveTasks = async () => {
    if (!request || !preview || !repeatDates?.length || saveInProgress.current) {
      return;
    }

    saveInProgress.current = true;
    setIsSaving(true);
    try {
      for (const [index, date] of repeatDates.entries()) {
        try {
          await createRepeatTask({
            endpoint: request.endpoint,
            body: {
              ...request.body,
              due_date: date,
              repeat: { series_id: seriesId, source_task_id: taskId, rule: preview.rule },
            },
          }).unwrap();
          setSavedCount((count) => count + 1);
        } catch {
          setUnconfirmedDates((dates) => [...dates, date]);
          return;
        } finally {
          setPreview({ ...preview, dates: repeatDates.slice(index + 1) });
        }
      }
    } finally {
      dispatch(request.endpoint === 'transplant_task' ? getManagementPlansAndTasks() : getTasks());
      saveInProgress.current = false;
      setIsSaving(false);
    }

    if (!unconfirmedDates.length) {
      onSaveSuccess?.();
    }
  };

  return (
    <Dialog open onClose={isSaving ? undefined : onClose} aria-labelledby={titleId} fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span id={titleId}>{t('TASK.REPEAT_TASK')}</span>
        <IconButton aria-label={t('common:CLOSE')} onClick={onClose} disabled={isSaving}>
          <CloseIcon aria-hidden="true" />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        {!canPreview && isPlantingTask && <Main>{t('TASK.REPEAT_PLANTING_UNAVAILABLE')}</Main>}
        {!canPreview && !isPlantingTask && <Main>{t('TASK.REPEAT_UNAVAILABLE')}</Main>}
        {canPreview && !initialPreview && (
          <div hidden={repeatDates !== null}>
            <PureRepeatCropPlan origStartDate={startDate} onPreviewTask={setPreview} />
          </div>
        )}
        <div aria-live="polite">
          {repeatDates?.length ? (
            <>
              {initialPreview && (
                <Main>
                  {t('TASK.ORIGINAL_TASK_DATE', {
                    date: getDateWithDayOfWeek(startDate, language),
                  })}
                </Main>
              )}
              <Main>{t('TASK.REPEAT_SCHEDULE', { schedule: preview?.schedule })}</Main>
              <Main>
                <strong>{t('TASK.ADDITIONAL_TASKS', { count: repeatDates.length })}</strong>
              </Main>
              {repeatDates.length > 1 && (
                <>
                  <Main>
                    {t('TASK.FIRST_REPEAT', {
                      date: getDateWithDayOfWeek(repeatDates[0], language),
                    })}
                  </Main>
                  <Main>
                    {t('TASK.LAST_REPEAT', {
                      date: getDateWithDayOfWeek(repeatDates[repeatDates.length - 1], language),
                    })}
                  </Main>
                </>
              )}
              <Main>{t('TASK.PROPOSED_REPEAT_DATES')}</Main>
              <ul>
                {repeatDates.map((repeatDate) => (
                  <li key={repeatDate}>{getDateWithDayOfWeek(repeatDate, language)}</li>
                ))}
              </ul>
            </>
          ) : (
            repeatDates && !hasAttemptedSave && <Main>{t('TASK.NO_REPEAT_DATES')}</Main>
          )}
          {savedCount > 0 && <Main>{t('TASK.REPEAT_SAVED', { count: savedCount })}</Main>}
          {unconfirmedDates.length > 0 && (
            <>
              <Main>{t('TASK.REPEAT_SAVE_UNCONFIRMED')}</Main>
              <ul>
                {unconfirmedDates.map((date) => (
                  <li key={date}>{getDateWithDayOfWeek(date, language)}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </DialogContent>
      {!canPreview && isPlantingTask && varietyId && planId && (
        <DialogActions>
          <Button
            color="primary"
            onClick={() => {
              onClose();
              navigate(`/crop/${varietyId}/management_plan/${planId}/tasks`);
            }}
          >
            {t('TASK.DELETE.CANT_DELETE_ABANDON')}
          </Button>
        </DialogActions>
      )}
      {preview && repeatDates && (!hasAttemptedSave || repeatDates.length > 0 || isSaving) && (
        <DialogActions>
          {!hasAttemptedSave && (
            <Button
              color="secondary"
              onClick={initialPreview ? onClose : () => setPreview(null)}
              disabled={isSaving}
            >
              {t('common:BACK')}
            </Button>
          )}
          {(repeatDates.length > 0 || isSaving) &&
            (onConfirmDates ? (
              <Button onClick={() => onConfirmDates(repeatDates, preview.rule)}>
                {t('TASK.CREATE_WITH_REPEATS', { count: repeatDates.length })}
              </Button>
            ) : (
              <Button onClick={saveTasks} disabled={isSaving}>
                {isSaving
                  ? t('TASK.REPEAT_SAVING')
                  : t('TASK.CREATE_REPEAT_TASKS', { count: repeatDates.length })}
              </Button>
            ))}
        </DialogActions>
      )}
    </Dialog>
  );
}
