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
import { ComponentType, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import JsTaskCard from '../Task/TaskCard';
import { getTaskStatus } from '../Task/taskCardContentSelector';
import { taskReducerSelector } from '../taskSlice';
import { getManagementPlansAndTasks } from '../saga';
import { userFarmsByFarmSelector } from '../userFarmSlice';
import { getTaskCardDate } from '../../util/moment';
import { cropPlanProtoApi, ProtoPlantingTask } from '../../store/api/cropPlanProtoApi';
import { styles } from './common';

const TaskCard = JsTaskCard as unknown as ComponentType<Record<string, unknown>>;

export default function PlantingTaskCards({
  tasks,
  cropVarietyName,
  plantingName,
  nameOf,
}: {
  tasks: ProtoPlantingTask[];
  cropVarietyName: string;
  plantingName: string | null;
  nameOf: (id: string | null | undefined) => string;
}) {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const users = useSelector(userFarmsByFarmSelector) as { user_id: string }[];
  const changes = useSelector((state) => {
    const entities = taskReducerSelector(state).entities as Record<
      number,
      { due_date?: string; assignee_user_id?: string | null } | undefined
    >;
    return tasks
      .map(({ task_id }) => `${entities[task_id]?.due_date}|${entities[task_id]?.assignee_user_id}`)
      .join(',');
  });
  useEffect(() => {
    dispatch(getManagementPlansAndTasks());
  }, [tasks.length]);
  const first = useRef(changes);
  useEffect(() => {
    if (changes !== first.current) {
      first.current = changes;
      dispatch(cropPlanProtoApi.util.invalidateTags(['Plantings']));
    }
  }, [changes]);

  return (
    <div className={styles.rows}>
      {tasks.map((task) => (
        <div key={task.task_id} data-testid={`task-${task.task_id}`}>
          <TaskCard
            task_id={task.task_id}
            taskType={task.task_type}
            status={getTaskStatus(task)}
            locationName={nameOf(task.location_id)}
            cropVarietyName={
              plantingName && !task.shared_with?.length
                ? `${cropVarietyName} · ${plantingName}`
                : cropVarietyName
            }
            completeOrDueDate={getTaskCardDate(task.complete_date || task.due_date)}
            abandon_date={task.abandon_date}
            assignee={users.find((user) => user.user_id === task.assignee?.user_id) ?? null}
            onClick={() => navigate(`/tasks/${task.task_id}/read_only`)}
          />
        </div>
      ))}
    </div>
  );
}
