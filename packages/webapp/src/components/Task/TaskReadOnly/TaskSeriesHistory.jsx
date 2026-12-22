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

import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import Button from '../../Form/Button';
import { StatusLabel } from '../../CardWithStatus/StatusLabel';
import { taskStatusTranslateKey } from '../../CardWithStatus/TaskCard/TaskCard';
import { getTaskStatus } from '../../../containers/Task/taskCardContentSelector';
import { getTasks } from '../../../containers/Task/saga';
import { getDateWithDayOfWeek, getLocalDateInYYYYDDMM } from '../../../util/date';
import { useGetTaskSeriesQuery, useUpdateTaskSeriesMutation } from '../../../store/api/repeatTask';
import PureRepeatCropPlan from '../../RepeatCropPlan';

function getSeriesDate(value) {
  if (typeof value !== 'string') return null;

  const date = value.match(/^(\d{4}-\d{2}-\d{2})(?:T|$)/)?.[1];
  if (!date || !Number.isFinite(Date.parse(value))) return null;

  return new Date(date).toISOString().startsWith(date) ? date : null;
}

function EditSeries({ edit, language, onClose, refresh }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [preview, setPreview] = useState(null);
  const [stopping, setStopping] = useState(false);
  const [update, { isLoading, isError }] = useUpdateTaskSeriesMutation();
  const { series, selected, future } = edit;
  const start = future[0].due_date;
  const format = (date) => getDateWithDayOfWeek(date, language);
  const fixedDates = new Set(
    series.tasks.filter((task) => !future.includes(task)).map((task) => task.due_date),
  );
  const today = getLocalDateInYYYYDDMM();
  const invalid =
    preview &&
    (preview.dates.length !== future.length ||
      preview.dates.some(
        (date) => date < today || date <= selected.due_date || fixedDates.has(date),
      ));

  const save = async () => {
    const result = await update({
      taskId: selected.task_id,
      seriesId: series.series_id,
      body: {
        expected: future.map(({ task_id, due_date }) => ({ task_id, due_date })),
        ...(stopping ? { stop: true } : { dates: preview.dates, rule: preview.rule }),
      },
    });
    if (!result.error) {
      dispatch(getTasks());
      refresh();
      onClose();
    }
  };

  return (
    <Dialog open fullWidth onClose={isLoading ? undefined : onClose} aria-labelledby="edit-series">
      <DialogTitle id="edit-series">
        {stopping ? t('TASK.SERIES.STOP') : t('TASK.SERIES.EDIT')}
      </DialogTitle>
      <DialogContent>
        {stopping && (
          <>
            <Alert severity="warning">{t('TASK.SERIES.STOP_DETAILS')}</Alert>
            <ul>
              {future.map((item) => (
                <li key={item.task_id}>{format(item.due_date)}</li>
              ))}
            </ul>
          </>
        )}
        <Alert severity="info" sx={{ display: stopping ? 'none' : 'flex' }}>
          {t('TASK.SERIES.SCOPE', { count: future.length, date: format(start) })}
        </Alert>
        <div hidden={!!preview || stopping}>
          <PureRepeatCropPlan
            origStartDate={selected.due_date}
            seriesEdit={{ start, count: future.length, rule: series.rule }}
            onPreviewTask={setPreview}
          />
        </div>
        {preview && (
          <>
            <p>{t('TASK.REPEAT_SCHEDULE', { schedule: preview.schedule })}</p>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('TASK.SERIES.OLD_DATE')}</TableCell>
                  <TableCell>{t('TASK.SERIES.NEW_DATE')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {future.map((task, index) => (
                  <TableRow key={task.task_id}>
                    <TableCell>{format(task.due_date)}</TableCell>
                    <TableCell>{preview.dates[index] && format(preview.dates[index])}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
        {invalid && <Alert severity="error">{t('TASK.SERIES.INVALID_DATES')}</Alert>}
        {isError && <Alert severity="error">{t('TASK.SERIES.SAVE_ERROR')}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button color="secondary" disabled={isLoading} onClick={onClose}>
          {t('TASK.SERIES.CANCEL')}
        </Button>
        {!preview && !stopping && (
          <Button color="secondary" onClick={() => setStopping(true)}>
            {t('TASK.SERIES.STOP')}
          </Button>
        )}
        {stopping && (
          <Button disabled={isLoading} onClick={save}>
            {t('TASK.SERIES.STOP_CONFIRM')}
          </Button>
        )}
        {preview && (
          <>
            <Button color="secondary" disabled={isLoading} onClick={() => setPreview(null)}>
              {t('common:BACK')}
            </Button>
            <Button disabled={isLoading || invalid} onClick={save}>
              {t('TASK.SERIES.UPDATE')}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

export default function TaskSeriesHistory({ task, farmId, users, isAdmin, language, repeating }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(null);
  const {
    currentData = [],
    isError,
    refetch,
  } = useGetTaskSeriesQuery(
    { taskId: task.task_id, farmId },
    { skip: !task.task_id || !farmId || repeating, refetchOnMountOrArgChange: true },
  );

  useEffect(() => {
    if (task.task_id && farmId && !repeating) {
      refetch();
    }
  }, [task.task_id, task.due_date, task.assignee_user_id, farmId, repeating, refetch]);

  if (isError) {
    return (
      <Alert severity="warning">
        {t('TASK.SERIES.LOAD_ERROR')}
        <Button color="secondary" sm onClick={refetch}>
          {t('TASK.SERIES.REFRESH')}
        </Button>
      </Alert>
    );
  }

  const renderTasks = (tasks) => (
    <TableContainer>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>{t('TASK.DUE_DATE')}</TableCell>
            <TableCell>{t('TASK.SERIES.ASSIGNEE')}</TableCell>
            <TableCell>{t('TASK.SERIES.STATUS')}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tasks.map((item) => {
            const selected = item.task_id === Number(task.task_id);
            const user = users.find(({ user_id }) => user_id === item.assignee_user_id);
            const date = item.due_date
              ? getDateWithDayOfWeek(item.due_date, language)
              : t('common:UNKNOWN');
            const status =
              item.due_date || item.complete_date || item.abandon_date
                ? getTaskStatus({ ...item, due_date: item.due_date && item.due_date + 'T00:00:00' })
                : null;
            return (
              <TableRow key={item.task_id} selected={selected}>
                <TableCell>
                  {selected ? (
                    <strong aria-current="page">
                      {date} ({t('TASK.SERIES.CURRENT')})
                    </strong>
                  ) : (
                    <Link to={`/tasks/${item.task_id}/read_only`}>{date}</Link>
                  )}
                </TableCell>
                <TableCell>
                  {user ? `${user.first_name} ${user.last_name}` : t('TASK.UNASSIGNED')}
                </TableCell>
                <TableCell>
                  {status ? (
                    <StatusLabel
                      label={t(`TASK.STATUS.${taskStatusTranslateKey[status]}`)}
                      color={status}
                    />
                  ) : (
                    t('common:UNKNOWN')
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );

  return (
    <>
      {currentData.map((rawSeries) => {
        const series = {
          ...rawSeries,
          tasks: rawSeries.tasks.map((item) => ({
            ...item,
            due_date: getSeriesDate(item.due_date),
          })),
        };
        const selected = series.tasks.find((item) => item.task_id === Number(task.task_id));
        if (!selected) {
          return null;
        }
        const open = series.tasks.filter((item) => !item.complete_date && !item.abandon_date);
        const past = series.tasks
          .filter((item) => item.complete_date || item.abandon_date)
          .reverse();
        const today = getLocalDateInYYYYDDMM();
        const future = open.filter(
          (item) =>
            item.task_id !== series.source_task_id &&
            item.due_date > selected.due_date &&
            item.due_date >= today,
        );
        return (
          <Stack key={series.series_id} spacing={2} sx={{ mb: 3 }}>
            <strong>{t('TASK.SERIES.HISTORY', { count: series.tasks.length })}</strong>
            {series.stopped && <span>{t('TASK.SERIES.STOPPED')}</span>}
            {open.length > 0 && renderTasks(open)}
            {past.length > 0 && (
              <details open={past.includes(selected)}>
                <summary>{t('TASK.SERIES.PAST', { count: past.length })}</summary>
                {renderTasks(past)}
              </details>
            )}
            {isAdmin &&
              !series.stopped &&
              future.length > 0 &&
              series.tasks.every((item) => item.due_date) && (
                <div>
                  <Button
                    color="secondary"
                    sm
                    onClick={() => setEdit({ series, selected, future })}
                  >
                    {t('TASK.SERIES.EDIT')}
                  </Button>
                </div>
              )}
          </Stack>
        );
      })}
      {edit && (
        <EditSeries
          edit={edit}
          language={language}
          refresh={refetch}
          onClose={() => setEdit(null)}
        />
      )}
    </>
  );
}
