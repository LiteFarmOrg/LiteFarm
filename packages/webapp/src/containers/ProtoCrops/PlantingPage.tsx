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

import { CSSProperties, ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CompleteTaskPath,
  ProtoPlantingTask,
  useAbandonPlantingMutation,
  useCompleteTaskMutation,
  useGetFarmCropsQuery,
  useGetPlantingQuery,
  useGetPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import {
  BASE,
  Back,
  StatusTag,
  Undecided,
  card,
  cropName,
  errorText,
  formatDate,
  input,
  label,
  page,
  primaryButton,
  secondaryButton,
  today,
  useCroplandLocations,
  varietyName,
} from './common';

const TASK_WORDS: Record<string, string> = {
  PLANT_TASK: 'Seeding',
  TRANSPLANT_TASK: 'Transplant',
  HARVEST_TASK: 'Harvest',
  TERMINATION_TASK: 'Termination',
};

const ABANDON_REASONS = ['FLOODED', 'PESTS', 'DROUGHT', 'FROST', 'OTHER'];

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.4)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 2000,
};

const Dialog = ({ children }: { children: ReactNode }) => (
  <div style={overlay}>
    <div style={{ background: 'white', borderRadius: 8, padding: 20, width: 400, maxWidth: '90%' }}>
      {children}
    </div>
  </div>
);

const Detail = ({ title, children }: { title: string; children: ReactNode }) => (
  <div style={{ marginBottom: 10 }}>
    <div style={{ color: '#667', fontSize: 12 }}>{title}</div>
    <div>{children}</div>
  </div>
);

type NextStep = {
  text: string;
  task: ProtoPlantingTask;
  path: CompleteTaskPath;
  kind: 'simple' | 'harvest';
};

export default function PlantingPage() {
  const { plantingId } = useParams();
  const id = Number(plantingId);
  const { data: planting, isLoading, isFetching } = useGetPlantingQuery(id);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === planting?.farm_crop_id);
  const { data: siblings = [] } = useGetPlantingsQuery(planting?.farm_crop_id ?? 0, {
    skip: !planting,
  });
  const { nameOf } = useCroplandLocations();
  const [completeTask, { isLoading: completing }] = useCompleteTaskMutation();
  const [abandonPlanting] = useAbandonPlantingMutation();

  const [dialog, setDialog] = useState<'harvest' | 'abandon' | null>(null);
  const [harvestDate, setHarvestDate] = useState(today());
  const [amount, setAmount] = useState('');
  const [lastHarvest, setLastHarvest] = useState(false);
  const [abandonDate, setAbandonDate] = useState(today());
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (isLoading || !planting) {
    return <div style={page}>Loading…</div>;
  }

  const taskOf = (type: string) => planting.tasks.find((task) => task.type === type);
  const open = (task?: ProtoPlantingTask) => task && !task.completed && !task.abandoned;
  const ended = planting.status === 'HARVESTED' || planting.status === 'ABANDONED';

  const plant = taskOf('PLANT_TASK');
  const transplantTask = taskOf('TRANSPLANT_TASK');
  const harvest = taskOf('HARVEST_TASK');
  const termination = taskOf('TERMINATION_TASK');

  let next: NextStep | null = null;
  if (!ended) {
    if (open(plant)) {
      next = { text: 'Mark as planted', task: plant!, path: 'plant_task', kind: 'simple' };
    } else if (open(transplantTask)) {
      next = {
        text: 'Mark as transplanted',
        task: transplantTask!,
        path: 'transplant_task',
        kind: 'simple',
      };
    } else if (planting.cover_crop && open(termination)) {
      next = {
        text: 'Mark as terminated',
        task: termination!,
        path: 'field_work_task',
        kind: 'simple',
      };
    } else if (open(harvest)) {
      next = { text: 'Log a harvest', task: harvest!, path: 'harvest_task', kind: 'harvest' };
    }
  }

  const run = async (path: CompleteTaskPath, task_id: number, body: object) => {
    setError('');
    const result = await completeTask({ path, task_id, body });
    if ('error' in result) {
      setError(errorText(result.error));
      return false;
    }
    return true;
  };

  const onPrimary = async () => {
    if (!next) {
      return;
    }
    if (next.kind === 'harvest') {
      setDialog('harvest');
      return;
    }
    await run(next.path, next.task.task_id, { complete_date: today() });
  };

  const saveHarvest = async () => {
    const task: Record<string, unknown> = { complete_date: harvestDate };
    if (amount) {
      task.harvest_task = { task_id: harvest!.task_id, actual_quantity: Number(amount), actual_quantity_unit: 'kg' };
    }
    const ok = await run('harvest_task', harvest!.task_id, {
      task,
      harvest_uses: [],
      last_harvest: lastHarvest,
    });
    if (ok) {
      setDialog(null);
    }
  };

  const saveAbandon = async () => {
    setError('');
    const result = await abandonPlanting({ id, abandon_date: abandonDate, abandon_reason: reason });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    setDialog(null);
  };

  const days =
    planting.variety_id === null
      ? farmCrop?.days_to_harvest
      : (farmCrop?.varieties.find((variety) => variety.id === planting.variety_id)?.days_to_harvest ??
        farmCrop?.days_to_harvest);
  const together = siblings.filter((other) => planting.planted_together_with.includes(other.id));
  const title = `${cropName(farmCrop)} · ${varietyName(farmCrop, planting.variety_id)}`;
  const finalText = `${nameOf(planting.final.location_id)} · ${planting.final.share_percent ?? '—'}%`;

  return (
    <div style={page}>
      <Back to={`${BASE}/${planting.farm_crop_id}`}>{cropName(farmCrop)}</Back>
      <h2 style={{ marginBottom: 4 }}>{title}</h2>
      <div style={{ color: '#667' }}>{finalText}</div>
      <div style={{ margin: '6px 0' }} data-testid="planting-status">
        <StatusTag status={planting.status} />
        {isFetching && <span style={{ color: '#999', fontSize: 11 }}> refreshing…</span>}
      </div>

      {next && (
        <button style={primaryButton} onClick={onPrimary} disabled={completing} data-testid="primary-action">
          {next.text}
        </button>
      )}
      {next?.text === 'Mark as planted' && (
        <Undecided>no date asked; sends the device&apos;s today as complete_date (the API works out status with the farm&apos;s today). Seeding task assigned to you if unassigned</Undecided>
      )}
      {next?.text === 'Mark as transplanted' && (
        <>
          <div style={{ color: '#667', fontSize: 12 }}>
            Seedlings are in {nameOf(planting.nursery?.location_id)}. Transplant into{' '}
            {nameOf(planting.final.location_id)} planned for {formatDate(planting.transplant_date)}.
          </div>
          <Undecided>no date asked; sends today. Done before the planned date, the transplant date and harvest estimate stay as planned</Undecided>
        </>
      )}
      {next?.text === 'Mark as terminated' && (
        <Undecided>no Figma screen; completing the Termination task ends the planting</Undecided>
      )}
      {!ended && !next && harvest?.completed && (
        <>
          <button style={{ ...primaryButton, opacity: 0.5 }} disabled>
            Log a harvest
          </button>
          <Undecided>a second harvest is not built: the only Harvest task is already complete</Undecided>
        </>
      )}
      {!ended && !next && !harvest?.completed && (
        <Undecided>no next step: every task is closed but the planting is still {planting.status}</Undecided>
      )}
      {error && <p style={{ color: '#b3261e' }}>{error}</p>}

      <h3>Details</h3>
      <Detail title="Variety">{varietyName(farmCrop, planting.variety_id)}</Detail>
      <Detail title="Starting from">{planting.starting_from}</Detail>
      {planting.cover_crop && <Detail title="Cover crop">Yes</Detail>}
      <Detail title={planting.starting_from === 'SEEDLING' ? 'Planting date' : 'Sowing date'}>
        {formatDate(planting.sowing_date)}
      </Detail>
      {planting.starting_from === 'SEED_TRANSPLANT' && (
        <>
          <Detail title="Nursery">
            {nameOf(planting.nursery?.location_id)}
            {planting.nursery?.share_percent != null && ` · ${planting.nursery.share_percent}%`}
          </Detail>
          <Detail title="Transplant date">{formatDate(planting.transplant_date)}</Detail>
        </>
      )}
      <Detail title="Location">
        {finalText}
        {planting.final.share_set_by_user ? ' (set by you)' : ' (even split)'}
      </Detail>
      {!planting.cover_crop && (
        <>
          <Detail title="Days to harvest">{days != null ? `${days} days` : '—'}</Detail>
          <Detail title="Estimated harvest">around {formatDate(planting.harvest_date)}</Detail>
        </>
      )}
      {planting.cover_crop && <Detail title="Termination date">{formatDate(planting.termination_date)}</Detail>}
      <Detail title="Planned together with">
        {together.length
          ? together.map((other) => (
              <Link
                key={other.id}
                to={`${BASE}/planting/${other.id}`}
                style={{ color: '#2f7a4f', marginRight: 8 }}
              >
                {varietyName(farmCrop, other.variety_id)} #{other.id}
              </Link>
            ))
          : 'nothing'}
      </Detail>

      <h3>Tasks</h3>
      {planting.tasks.map((task) => (
        <div key={task.task_id} style={{ ...card, display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <strong>
              {TASK_WORDS[task.type] ?? task.type} ·{' '}
              {task.completed
                ? `completed ${formatDate(task.complete_date)}`
                : `due ${formatDate(task.due_date)}`}
            </strong>
            <div style={{ fontSize: 12, color: '#667' }}>
              #{task.task_id} · {task.assignee ? task.assignee.first_name : 'Unassigned'}
            </div>
          </div>
          <span style={{ fontSize: 12, fontWeight: 700 }}>
            {task.completed ? 'Completed' : task.abandoned ? 'Abandoned' : 'Planned'}
          </span>
        </div>
      ))}

      {!ended && (
        <button
          style={{ ...secondaryButton, marginTop: 16, color: '#b3261e' }}
          onClick={() => setDialog('abandon')}
          data-testid="abandon"
        >
          Abandon planting
        </button>
      )}

      {dialog === 'harvest' && (
        <Dialog>
          <h3 style={{ marginTop: 0 }}>Log a harvest</h3>
          <div style={{ color: '#667' }}>
            {title} · {nameOf(planting.final.location_id)}
          </div>
          <label style={label}>Date</label>
          <input
            style={input}
            type="date"
            value={harvestDate}
            onChange={(event) => setHarvestDate(event.target.value)}
          />
          <label style={label}>Amount (optional)</label>
          <input
            style={input}
            type="number"
            placeholder="kg"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            data-testid="harvest-amount"
          />
          <Undecided>unit fixed to kg; Figma shows a unit but no picker</Undecided>
          <label style={{ display: 'block', marginTop: 12 }}>
            <input
              type="checkbox"
              checked={lastHarvest}
              onChange={(event) => setLastHarvest(event.target.checked)}
              data-testid="last-harvest"
            />{' '}
            Last harvest of the season
          </label>
          <div style={{ color: '#667', fontSize: 12 }}>
            Ticked, the planting moves to Past and its open tasks close. Left empty, it stays Active for the
            next picking.
          </div>
          <Undecided>open tasks do not close; only the planting ends</Undecided>
          {!lastHarvest && (
            <div>
              <Undecided>left empty: the Harvest task completes, and a next picking cannot be logged</Undecided>
            </div>
          )}
          {error && <p style={{ color: '#b3261e' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button style={{ ...primaryButton, margin: 0 }} onClick={saveHarvest} data-testid="save-harvest">
              Save harvest
            </button>
            <button style={secondaryButton} onClick={() => setDialog(null)}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}

      {dialog === 'abandon' && (
        <Dialog>
          <h3 style={{ marginTop: 0 }}>Abandon this planting?</h3>
          <div style={{ color: '#667' }}>{title}</div>
          <label style={label}>Date</label>
          <input
            style={input}
            type="date"
            value={abandonDate}
            onChange={(event) => setAbandonDate(event.target.value)}
          />
          <label style={label}>Reason (optional)</label>
          {ABANDON_REASONS.map((value) => (
            <label key={value} style={{ display: 'block' }}>
              <input
                type="radio"
                name="reason"
                checked={reason === value}
                onChange={() => setReason(value)}
                data-testid={`reason-${value}`}
              />{' '}
              {value.charAt(0) + value.slice(1).toLowerCase()}
            </label>
          ))}
          <Undecided>reason stored as sent; open tasks abandoned with reason OTHER</Undecided>
          {error && <p style={{ color: '#b3261e' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              style={{ ...primaryButton, margin: 0, background: '#f4b0aa' }}
              onClick={saveAbandon}
              data-testid="confirm-abandon"
            >
              Abandon
            </button>
            <button style={secondaryButton} onClick={() => setDialog(null)}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
