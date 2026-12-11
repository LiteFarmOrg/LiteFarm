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
import { ReactNode, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  CompleteTaskPath,
  ProtoPlanting,
  ProtoPlantingTask,
  useAbandonPlantingMutation,
  useSetSeedlingLocationMutation,
  useCompleteTaskMutation,
  useDeletePlantingMutation,
  useEditPlantingMutation,
  useGetFarmCropsQuery,
  useGetPlantingQuery,
  useGetPlantingsQuery,
  useLogHarvestMutation,
} from '../../store/api/cropPlanProtoApi';
import PlanAheadSheet, { PLAN_AHEAD, PLAN_AHEAD_HARVEST } from './PlanAheadSheet';
import EditDetailsSheet from './EditDetailsSheet';
import VarietyPickSheet from './VarietyPickSheet';
import PlantingDetailsCards from './PlantingDetailsCards';
import PlantingTaskCards from './PlantingTaskCards';
import {
  BASE,
  Back,
  DateInput,
  FigmaVsUx,
  FigmaLink,
  UxLink,
  Sheet,
  StatusTag,
  tagOf,
  ForDevs,
  ForUx,
  cropName,
  errorText,
  formatDate,
  formatShort,
  pct,
  plantingName,
  styles,
  today,
  useCroplandLocations,
  varietyName,
  SelectInput,
  startOf,
  daysLabel,
  defaultNextHarvest,
  useToast,
  addDays,
} from './common';

const TASK_WORDS: Record<string, string> = {
  PLANT_TASK: 'Seeding',
  TRANSPLANT_TASK: 'Transplant',
  HARVEST_TASK: 'Harvest',
  TERMINATION_TASK: 'Termination',
  FIELD_WORK_TASK: 'Field work',
  SOIL_AMENDMENT_TASK: 'Soil amendment',
  IRRIGATION_TASK: 'Irrigation',
};

const ABANDON_REASONS = ['FLOODED', 'PESTS', 'DROUGHT', 'FROST', 'OTHER'];
const PERENNIAL_ABANDON_REASONS = ['REMOVED', 'DIED', 'PESTS', 'DROUGHT', 'FROST', 'OTHER'];

type MarkStage = 'plant_task' | 'transplant_task' | 'harvest';

const MARK_TEXT = {
  plant_task: 'Mark as planted',
  transplant_task: 'Mark as transplanted',
};

const SECTION_LABEL: Record<MarkStage, string> = {
  plant_task: 'Seeding task',
  transplant_task: 'Transplant task',
  harvest: 'Harvest',
};

type NextStep = {
  text: string;
  task: ProtoPlantingTask;
  path: CompleteTaskPath;
  kind: 'simple' | 'harvest';
};

const sowingText = (planting: ProtoPlanting) => {
  const start = startOf(planting);
  if (!start) {
    return 'Not known';
  }
  if (planting.sowing_date_precision === 'MONTH') {
    const month = new Date(`${start.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `${month} (approximate)`;
  }
  return formatDate(start);
};

const KG_PER: Record<string, number> = { kg: 1, lb: 0.45359237, mt: 1000, t: 1000 };
const kgOf = (task: ProtoPlantingTask) =>
  task.harvested ? task.harvested.quantity * (KG_PER[task.harvested.unit] ?? 1) : 0;
const kgText = (kg: number) => `${Math.round(kg).toLocaleString('en')} kg`;

const KV = ({ k, children, dim }: { k: string; children: ReactNode; dim?: boolean }) => (
  <div>
    <div className={styles.k}>{k}</div>
    <div className={clsx(styles.v, dim && styles.dim)}>{children}</div>
  </div>
);

export default function PlantingPage() {
  const navigate = useNavigate();
  const { plantingId } = useParams();
  const id = Number(plantingId);
  const { data: planting, isLoading, isFetching } = useGetPlantingQuery(id);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === planting?.farm_crop_id);
  const { data: siblings = [] } = useGetPlantingsQuery(planting?.farm_crop_id ?? 0, {
    skip: !planting,
  });
  const { cropland, nameOf } = useCroplandLocations();
  const [setSeedlingLocation, { isLoading: savingSeedling }] = useSetSeedlingLocationMutation();
  const [completeTask, { isLoading: completing }] = useCompleteTaskMutation();
  const [abandonPlanting, { isLoading: abandoning }] = useAbandonPlantingMutation();
  const [logHarvest, { isLoading: logging }] = useLogHarvestMutation();
  const [deletePlanting, { isLoading: deleting }] = useDeletePlantingMutation();

  const [dialog, setDialog] = useState<
    'abandon' | 'menu' | 'seedling' | 'edit' | 'variety' | 'delete' | 'mark' | null
  >(null);
  const [sections, setSections] = useState<MarkStage[]>([]);
  const [markDates, setMarkDates] = useState<Record<MarkStage, string>>({
    plant_task: today(),
    transplant_task: today(),
    harvest: today(),
  });
  const [tickedForUpdate, setTickedForUpdate] = useState(false);
  const [markLocation, setMarkLocation] = useState('');
  const [editPlanting, { isLoading: moving }] = useEditPlantingMutation();
  const [planAhead, setPlanAhead] = useState<
    (typeof PLAN_AHEAD)[number] | typeof PLAN_AHEAD_HARVEST | null
  >(null);
  const [seedlingPick, setSeedlingPick] = useState('');
  const [amount, setAmount] = useState('');
  const [lastHarvest, setLastHarvest] = useState(false);
  const [nextHarvest, setNextHarvest] = useState<string | null>(null);
  const toast = useToast();
  const [abandonDate, setAbandonDate] = useState(today());
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (isLoading || !planting) {
    return <div className={styles.page}>Loading…</div>;
  }

  const taskOf = (type: string) => planting.tasks.find((task) => task.type === type);
  const open = (task?: ProtoPlantingTask) => task && !task.completed && !task.abandoned;
  const ended = planting.status === 'HARVESTED' || planting.status === 'ABANDONED';
  const perennial = farmCrop?.lifecycle === 'PERENNIAL';

  const plant = taskOf('PLANT_TASK');
  const transplantTask = taskOf('TRANSPLANT_TASK');
  const harvest =
    planting.tasks.find((task) => task.type === 'HARVEST_TASK' && open(task)) ??
    taskOf('HARVEST_TASK');
  const harvestDates = planting.tasks
    .filter((task) => task.type === 'HARVEST_TASK' && task.completed && task.complete_date)
    .map((task) => task.complete_date!.slice(0, 10));
  const completesHarvestTask =
    Boolean(open(harvest)) &&
    (!perennial || (harvest!.due_date ?? '').slice(0, 10) <= markDates.harvest);
  const makesNextHarvest = perennial && (!open(harvest) || completesHarvestTask);
  const nextHarvestValue = nextHarvest ?? defaultNextHarvest(harvestDates, markDates.harvest);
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
      openSheet('harvest');
      return;
    }
    if (next.path === 'plant_task' || next.path === 'transplant_task') {
      openSheet(next.path);
      return;
    }
    await run(next.path, next.task.task_id, { complete_date: today() });
  };

  const plannedDateOf = (stage: MarkStage) => {
    const planned =
      stage === 'plant_task'
        ? startOf(planting)
        : stage === 'transplant_task'
          ? planting.transplant_date
          : null;
    return planned && planned.slice(0, 10) <= today() ? planned.slice(0, 10) : today();
  };

  const STAGE_ORDER: MarkStage[] = ['plant_task', 'transplant_task', 'harvest'];
  const stageOpen = (stage: MarkStage) =>
    stage === 'harvest' ||
    Boolean(open(taskOf(stage === 'plant_task' ? 'PLANT_TASK' : 'TRANSPLANT_TASK')));

  const openSheet = (target: MarkStage, tickLast = false) => {
    setError('');
    const shown = STAGE_ORDER.slice(0, STAGE_ORDER.indexOf(target) + 1).filter(stageOpen);
    setSections(shown);
    setMarkDates({
      plant_task: shown.length > 1 ? plannedDateOf('plant_task') : today(),
      transplant_task: shown.length > 1 ? plannedDateOf('transplant_task') : today(),
      harvest: today(),
    });
    setMarkLocation(planting.final.location_id ?? '');
    setAmount('');
    setNextHarvest(null);
    setLastHarvest(tickLast);
    setTickedForUpdate(tickLast);
    setDialog('mark');
  };

  const setMarkDate = (stage: MarkStage) => (value: string) =>
    setMarkDates((dates) => ({ ...dates, [stage]: value }));

  const saveHarvestSection = async () => {
    const date = markDates.harvest;
    const next_harvest_date = makesNextHarvest ? nextHarvestValue : null;
    if (!completesHarvestTask) {
      const result = await logHarvest({
        id,
        date,
        amount: amount ? Number(amount) : null,
        last_harvest: !perennial && lastHarvest,
        next_harvest_date,
      });
      if ('error' in result) {
        setError(errorText(result.error));
        return false;
      }
      return true;
    }
    const task: Record<string, unknown> = { complete_date: date };
    if (amount) {
      task.harvest_task = {
        task_id: harvest!.task_id,
        actual_quantity: Number(amount),
        actual_quantity_unit: 'kg',
      };
    }
    return run('harvest_task', harvest!.task_id, {
      task,
      harvest_uses: [],
      last_harvest: !perennial && lastHarvest,
      next_harvest_date,
    });
  };

  const saveSheet = async () => {
    setError('');
    if (sections.some((stage) => stage !== 'harvest' && markDates[stage] > today())) {
      setError('The date can’t be in the future.');
      return;
    }
    if (sections.includes('harvest') && makesNextHarvest && nextHarvestValue <= markDates.harvest) {
      setError('The next harvest comes after this one.');
      return;
    }
    for (const [index, stage] of sections.entries()) {
      let ok: boolean;
      if (stage === 'harvest') {
        ok = await saveHarvestSection();
      } else {
        if (
          stage === 'transplant_task' &&
          markLocation &&
          markLocation !== planting.final.location_id
        ) {
          const result = await editPlanting({
            id,
            final: {
              location_id: markLocation,
              share_percent: planting.final.share_percent ?? 100,
            },
            location_change: 'CORRECTION',
          });
          if ('error' in result) {
            setError(errorText(result.error));
            setSections(sections.slice(index));
            return;
          }
        }
        const task = taskOf(stage === 'plant_task' ? 'PLANT_TASK' : 'TRANSPLANT_TASK')!;
        ok = await run(stage, task.task_id, { complete_date: markDates[stage] });
      }
      if (!ok) {
        setSections(sections.slice(index));
        return;
      }
    }
    if (sections.includes('harvest') && perennial) {
      toast(
        `Harvest logged${amount ? `, ${Number(amount).toLocaleString('en')} kg` : ''}. Still Active.${
          makesNextHarvest ? ` Next Harvest task: ${formatDate(nextHarvestValue)}.` : ''
        }`,
      );
    }
    setSections([]);
    setDialog(null);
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

  const shortName = planting.variety_id
    ? varietyName(farmCrop, planting.variety_id)
    : cropName(farmCrop);
  const place = nameOf(planting.final.location_id);
  const update = !planting.needs_update
    ? null
    : planting.needs_update === 'PLANT_TASK'
      ? {
          question: `Was ${shortName} planted in ${place}?`,
          yes: 'Yes, planted',
          stage: 'plant_task' as MarkStage,
        }
      : planting.needs_update === 'TRANSPLANT_TASK'
        ? {
            question: `Was ${shortName} transplanted into ${place}?`,
            yes: 'Yes, transplanted',
            stage: 'transplant_task' as MarkStage,
          }
        : {
            question: `Was ${shortName} in ${place} harvested?`,
            yes: 'Yes, harvested',
            stage: 'harvest' as MarkStage,
          };

  const workDone = planting.tasks
    .filter((task) => task.completed || task.abandoned)
    .map(
      (task) => `${TASK_WORDS[task.type] ?? task.type} ${task.completed ? 'done' : 'abandoned'}`,
    );
  const ownTaskCount = planting.tasks.length;

  const variety = planting.variety_id
    ? farmCrop?.varieties.find((other) => other.id === planting.variety_id)
    : undefined;
  const days = variety?.days_to_harvest ?? farmCrop?.days_to_harvest;
  const daysFrom = variety?.days_to_harvest != null ? variety.name : cropName(farmCrop);
  const together = siblings.filter((other) => planting.planted_together_with.includes(other.id));
  const title = plantingName(farmCrop, planting.variety_id);
  const where = `${nameOf(planting.final.location_id)} · ${pct(planting.final.share_percent)}`;
  const planned = planting.status === 'PLANNED';
  const transplantOpen = Boolean(open(transplantTask));
  const harvestsDone = planting.tasks
    .filter((task) => task.type === 'HARVEST_TASK' && task.completed)
    .sort((a, b) => (b.complete_date ?? '').localeCompare(a.complete_date ?? ''));
  const harvestedKg = harvestsDone.reduce((sum, task) => sum + kgOf(task), 0);
  const yearAgo = addDays(today(), -365);
  const lastYearKg = harvestsDone
    .filter((task) => (task.complete_date ?? '') > yearAgo)
    .reduce((sum, task) => sum + kgOf(task), 0);
  const openHarvest = planting.tasks.find(
    (task) => task.type === 'HARVEST_TASK' && !task.completed && !task.abandoned,
  );
  const dateLabel = perennial
    ? planned
      ? 'Planting date'
      : 'Planted'
    : planned
      ? planting.starting_from === 'SEED_TRANSPLANT'
        ? 'Seedling sowing date'
        : planting.starting_from === 'SEEDLING'
          ? 'Planting date'
          : 'Sowing date'
      : planting.starting_from === 'SEEDLING' || planting.starting_from === 'NOT_SURE'
        ? 'Planted'
        : 'Sown';

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/${planting.farm_crop_id}`}>{cropName(farmCrop)}</Back>
      <div className={styles.head}>
        <div className={styles.titleRow}>
          <h1>{title}</h1>
          <button
            className={styles.kebab}
            aria-label="More actions"
            onClick={() => setDialog('menu')}
            data-testid="planting-menu"
          >
            •••
          </button>
        </div>
        <p className={styles.sub} style={{ margin: 0 }}>
          {where}
        </p>
        <div className={styles.chipRow} data-testid="planting-status">
          <StatusTag status={tagOf(planting)} />
          {isFetching && <span className={styles.help}>refreshing…</span>}
        </div>
      </div>

      {update && (
        <div className={styles.updateBox} data-testid="needs-update">
          <p className={styles.updateQ}>{update.question}</p>
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => {
                setAbandonDate(today());
                setDialog('abandon');
              }}
              data-testid="update-no"
            >
              Didn&apos;t work out
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              onClick={() => openSheet(update.stage, update.stage === 'harvest' && !perennial)}
              disabled={completing}
              data-testid="update-yes"
            >
              {update.yes}
            </button>
          </div>
        </div>
      )}
      {update && <ForUx>Does this look correct for the Needs update buttons?</ForUx>}
      {update?.stage === 'harvest' && !perennial && (
        <ForUx>
          Yes, harvested opens one sheet: the open Seeding and Transplant tasks on top, each with
          its planned date filled in, and the harvest below, as the last harvest of the season. Like
          any last harvest, it abandons the other open tasks only this planting uses, and unlinks
          the ones it shares. Does this one sheet look correct?
        </ForUx>
      )}
      {update?.stage === 'harvest' && perennial && (
        <ForUx>
          Yes, harvested opens one sheet: the open Seeding and Transplant tasks on top, each with
          its planned date filled in, and the harvest below. Does this one sheet look correct?
        </ForUx>
      )}
      {next && !update && (
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={onPrimary}
          disabled={completing}
          data-testid="primary-action"
        >
          {next.text}
        </button>
      )}
      {next && (
        <ForUx>
          Who can tap Mark as …: anyone on the farm, workers included, or only some roles?
        </ForUx>
      )}
      {next?.text === 'Mark as transplanted' && !update && (
        <p className={styles.help} style={{ marginTop: -8 }}>
          Seedlings are in{' '}
          {planting.nursery?.location_id ? nameOf(planting.nursery.location_id) : 'the nursery'}.
          Transplant into {nameOf(planting.final.location_id)} planned for{' '}
          {formatShort(planting.transplant_date)}.
        </p>
      )}
      {next?.text === 'Mark as terminated' && (
        <ForUx>How does a cover crop planting end? No screen draws it</ForUx>
      )}
      {!ended && !next && (harvest?.completed || !harvest) && (
        <>
          <button
            className={clsx(styles.btn, styles.primary, styles.block)}
            onClick={() => openSheet('harvest')}
            data-testid="log-another-harvest"
          >
            Log a harvest
          </button>
          <ForDevs>
            Which permission does a later picking need? It creates a task (add:task), which workers
            lack, so a worker can log the first harvest but not the next
          </ForDevs>
        </>
      )}
      {!ended && !next && !update && harvest && !harvest.completed && (
        <ForDevs>
          no next step: every task is closed but the planting is still {planting.status}
        </ForDevs>
      )}
      {ended && !perennial && (
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() =>
            navigate(`${BASE}/${planting.farm_crop_id}/plan?from=${planting.id}&mode=duplicate`)
          }
          data-testid="duplicate"
        >
          Duplicate for next season
        </button>
      )}
      {error && !dialog && <p className={styles.errmsg}>{error}</p>}

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Details</h2>
          {!ended && (
            <button
              className={styles.link}
              onClick={() => setDialog('edit')}
              data-testid="edit-details"
            >
              Edit
            </button>
          )}
        </div>
        {ended && (
          <ForUx>
            Can a Past planting&apos;s details be edited, for example a wrong sowing date? Edit is
            hidden here
          </ForUx>
        )}
        <div className={styles.kv}>
          <KV k="Variety">
            {variety ? variety.name : 'None'}
            {!ended && (
              <button
                className={clsx(styles.link, styles.inlineLink)}
                onClick={() => setDialog('variety')}
                data-testid="change-variety"
              >
                {variety ? 'change' : 'add'}
              </button>
            )}
          </KV>
          {farmCrop?.can_be_cover_crop && (
            <KV k="Grown as">{planting.cover_crop ? 'Cover crop' : 'A crop to harvest'}</KV>
          )}
          <KV k={dateLabel} dim={!startOf(planting) && !planting.approximate_age}>
            {sowingText(planting)}
            {!startOf(planting) && planting.approximate_age ? ` · ${planting.approximate_age}` : ''}
          </KV>
          {planting.approximate_age && startOf(planting) && (
            <KV k="Approximate age">{planting.approximate_age}</KV>
          )}
          {planting.starting_from === 'SEED_TRANSPLANT' && planting.nursery && (
            <>
              <KV k={planned || transplantOpen ? 'Transplant date' : 'Transplanted'}>
                {formatDate(planting.transplant_date)}
              </KV>
              <KV k="Seedling location" dim={!planting.nursery?.location_id}>
                {planting.nursery?.location_id ? (
                  <Link
                    className={styles.link}
                    to={`${BASE}/location/${planting.nursery.location_id}`}
                    data-testid="seedling-location-link"
                  >
                    {nameOf(planting.nursery.location_id)}
                    {planting.nursery.share_percent != null
                      ? ` · ${pct(planting.nursery.share_percent)}`
                      : ''}
                  </Link>
                ) : (
                  'Not set'
                )}
                {!ended && (!transplantTask || open(transplantTask)) && (
                  <button
                    className={clsx(styles.link, styles.inlineLink)}
                    onClick={() => {
                      setError('');
                      setSeedlingPick(planting.nursery?.location_id ?? '');
                      setDialog('seedling');
                    }}
                    data-testid="edit-seedling-location"
                  >
                    {planting.nursery?.location_id ? 'change' : 'add'}
                  </button>
                )}
              </KV>
            </>
          )}
          <KV k="Location">
            {planting.final.location_id ? (
              <Link
                className={styles.link}
                to={`${BASE}/location/${planting.final.location_id}`}
                data-testid="location-link"
              >
                {where}
              </Link>
            ) : (
              where
            )}
          </KV>
          {!planting.cover_crop && (
            <KV k={daysLabel(farmCrop?.lifecycle)} dim={days == null}>
              {days != null ? `${days} days · from ${daysFrom}` : 'Not set'}
            </KV>
          )}
          {planting.status === 'HARVESTED' ? (
            <KV k={planting.cover_crop ? 'Terminated' : 'Harvested'}>
              {formatDate(planting.cover_crop ? planting.termination_date : planting.harvest_date)}
            </KV>
          ) : planting.status === 'ABANDONED' ? (
            <KV k="Abandoned">Yes</KV>
          ) : planting.cover_crop ? (
            <KV k="Termination date">{formatDate(planting.termination_date)}</KV>
          ) : perennial ? (
            <KV k="Next harvest" dim={!openHarvest}>
              {openHarvest ? formatDate(openHarvest.due_date) : 'No open Harvest task'}
            </KV>
          ) : (
            <KV k="Estimated harvest" dim={!planting.harvest_date}>
              {planting.harvest_date
                ? `around ${formatDate(planting.harvest_date)}`
                : 'No estimate'}
            </KV>
          )}
        </div>
        <span className={styles.help}>planting #{planting.id}</span>
      </div>
      <PlantingDetailsCards planting={planting} />

      {perennial && harvestsDone.length > 0 && (
        <div className={styles.section} data-testid="harvests">
          <div className={styles.sectionHead}>
            <h2>Harvests</h2>
            <span className={styles.opt}>
              {harvestsDone.length} ·{' '}
              {harvestedKg ? `${kgText(harvestedKg)} in total` : 'no amounts yet'}
            </span>
          </div>
          {lastYearKg > 0 && (
            <p className={styles.help} style={{ marginTop: -4 }}>
              {kgText(lastYearKg)} in the last 12 months
            </p>
          )}
          <div className={styles.rows}>
            {harvestsDone.map((task) => (
              <div key={task.task_id} className={clsx(styles.row, styles.rowFlat)}>
                <span className={styles.main}>
                  <span className={styles.t}>{formatDate(task.complete_date)}</span>
                  <span className={styles.m}>
                    {task.harvested ? kgText(kgOf(task)) : 'No amount'} ·{' '}
                    {task.assignee?.first_name ?? 'Unassigned'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={styles.section}>
        <h2>Tasks</h2>
        {!ended && (
          <>
            <p className={styles.qaLab}>Plan ahead</p>
            <div className={styles.quickadd} aria-label="Plan ahead">
              {PLAN_AHEAD.map((item) => (
                <button
                  key={item.type}
                  onClick={() => setPlanAhead(item)}
                  data-testid={`plan-ahead-${item.type}`}
                >
                  + {item.label}
                </button>
              ))}
              {perennial && planting.status === 'ACTIVE' && (
                <button
                  onClick={() => setPlanAhead(PLAN_AHEAD_HARVEST)}
                  data-testid="plan-ahead-HARVEST_TASK"
                >
                  + Harvest
                </button>
              )}
            </div>
            {perennial && planting.status === 'ACTIVE' && (
              <ForUx>
                Most perennial plantings in LiteFarm have one Harvest task at a time. Some farmers
                plan several pickings ahead, often a few weeks apart: about 360 perennial plantings
                had several harvests added on the same day. Should + Harvest be here?
              </ForUx>
            )}
          </>
        )}
        <PlantingTaskCards
          tasks={planting.tasks}
          cropVarietyName={
            planting.variety_id ? varietyName(farmCrop, planting.variety_id) : cropName(farmCrop)
          }
          nameOf={nameOf}
        />
      </div>

      {together.length > 0 && (
        <>
          <p className={styles.togetherNote}>
            Planned together with{' '}
            {new Intl.ListFormat('en', { type: 'conjunction' }).format(
              together.map((other) => varietyName(farmCrop, other.variety_id)),
            )}
            . Edits here change this planting only.
          </p>
          <FigmaVsUx>
            <FigmaLink node="85809:88782">Figma F2.7</FigmaLink> shows which plantings were planned
            together; the <UxLink /> doesn&apos;t
          </FigmaVsUx>
          <ForUx>
            Does the planting page show which plantings were planned together, and does the task
            list group their tasks (<FigmaLink node="85809:88837">Figma F2.8</FigmaLink>)?
          </ForUx>
        </>
      )}

      {planAhead && (
        <PlanAheadSheet
          planting={planting}
          label={planAhead.label}
          type={planAhead.type}
          offset={planAhead.offset}
          locationName={nameOf(planting.final.location_id)}
          subtitle={title}
          beforeTransplant={transplantOpen}
          onClose={() => setPlanAhead(null)}
        />
      )}

      {dialog === 'edit' && (
        <EditDetailsSheet planting={planting} farmCrop={farmCrop} onClose={() => setDialog(null)} />
      )}

      {dialog === 'variety' && (
        <VarietyPickSheet
          planting={planting}
          farmCrop={farmCrop}
          locationName={nameOf(planting.final.location_id)}
          onClose={() => setDialog(null)}
        />
      )}

      {dialog === 'menu' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>{title}</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            <StatusTag status={tagOf(planting)} /> {nameOf(planting.final.location_id)}
          </p>
          <div className={styles.rows}>
            {!ended && (
              <button
                className={styles.row}
                onClick={() => setDialog('edit')}
                data-testid="menu-edit-details"
              >
                <span className={styles.main}>
                  <span className={styles.t}>Edit details</span>
                </span>
              </button>
            )}
            {perennial && (
              <button
                className={styles.row}
                onClick={() =>
                  navigate(
                    `${BASE}/${planting.farm_crop_id}/start?${new URLSearchParams({
                      ...(planting.final.location_id && { location: planting.final.location_id }),
                      ...(planting.variety_id && { variety: planting.variety_id }),
                    })}`,
                  )
                }
                data-testid="add-more-plants"
              >
                <span className={styles.main}>
                  <span className={styles.t}>Add more trees or plants</span>
                  <span className={styles.m}>
                    A new planting of {title}. Plan new ones, or log ones already growing.
                  </span>
                </span>
              </button>
            )}
            <button
              className={styles.row}
              onClick={() =>
                navigate(`${BASE}/${planting.farm_crop_id}/plan?from=${planting.id}&mode=copy`)
              }
              data-testid="copy-planting"
            >
              <span className={styles.main}>
                <span className={styles.t}>Copy to another location</span>
                <span className={styles.m}>Same crop, variety and dates. You pick where.</span>
              </span>
            </button>
            {!ended && (
              <button
                className={styles.row}
                onClick={() => {
                  setAbandonDate(today());
                  setDialog('abandon');
                }}
                data-testid="abandon"
              >
                <span className={styles.main}>
                  <span className={styles.t}>Abandon this planting</span>
                  <span className={styles.m}>Keeps the record and abandons its open tasks.</span>
                </span>
              </button>
            )}
            <button
              className={styles.row}
              onClick={() => {
                setError('');
                setDialog('delete');
              }}
              data-testid="delete-planting"
            >
              <span className={styles.main}>
                <span className={styles.t} style={{ color: 'var(--p-red)' }}>
                  Delete this planting
                </span>
              </span>
            </button>
          </div>
          <button
            className={clsx(styles.btn, styles.ghost, styles.md)}
            onClick={() => setDialog(null)}
          >
            Cancel
          </button>
        </Sheet>
      )}

      {dialog === 'delete' && (
        <Sheet onClose={() => setDialog(null)}>
          {workDone.length ? (
            <>
              <h2>{title} can&apos;t be deleted</h2>
              <p className={styles.sub} style={{ margin: 0 }} data-testid="delete-refused">
                Work is recorded on it: {workDone.join(', ')}. Abandon it instead to keep the record
                and close its open tasks.
              </p>
            </>
          ) : (
            <>
              <h2>Delete this planting?</h2>
              <p className={styles.sub} style={{ margin: 0 }} data-testid="delete-confirm-text">
                {title} in {nameOf(planting.final.location_id)} is removed for good, with its{' '}
                {ownTaskCount} {ownTaskCount === 1 ? 'task' : 'tasks'}. Assignees are told.
              </p>
            </>
          )}
          <ForUx>
            We decided to ask before deleting. No Figma screen draws what Delete this planting does
            after the tap. A planting with a completed or abandoned task can&apos;t be deleted, as
            today: the farmer abandons it instead. Is that right?
          </ForUx>
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDialog(null)}
            >
              {workDone.length ? 'Close' : 'Keep it'}
            </button>
            {workDone.length ? (
              !ended && (
                <button
                  className={clsx(styles.btn, styles.primary, styles.md)}
                  onClick={() => {
                    setAbandonDate(today());
                    setDialog('abandon');
                  }}
                  data-testid="delete-abandon-instead"
                >
                  Abandon instead
                </button>
              )
            ) : (
              <button
                className={clsx(styles.btn, styles.dangerFill, styles.md)}
                disabled={deleting}
                onClick={async () => {
                  setError('');
                  const result = await deletePlanting(id);
                  if ('error' in result) {
                    setError(errorText(result.error));
                    return;
                  }
                  navigate(`${BASE}/${planting.farm_crop_id}`);
                }}
                data-testid="confirm-delete-planting"
              >
                Delete planting
              </button>
            )}
          </div>
        </Sheet>
      )}

      {dialog === 'mark' && sections.length > 0 && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>
            {sections.includes('harvest')
              ? 'Log a harvest'
              : MARK_TEXT[sections[sections.length - 1] as keyof typeof MARK_TEXT]}
          </h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            {title} · {nameOf(planting.final.location_id)}
          </p>
          {sections.map((stage) => (
            <div
              key={stage}
              className={clsx(sections.length > 1 && styles.sheetSection)}
              data-testid={`section-${stage}`}
            >
              {sections.length > 1 && (
                <p className={styles.sheetSectionLab}>{SECTION_LABEL[stage]}</p>
              )}
              {stage === 'harvest' ? (
                <>
                  <div className={styles.field}>
                    <label className={styles.lab}>
                      {sections.length > 1 ? 'Harvested on' : 'Date'}
                    </label>
                    <DateInput
                      value={markDates.harvest}
                      onChange={setMarkDate('harvest')}
                      testId="harvest-date"
                    />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.lab}>
                      Amount <span className={styles.opt}>Optional</span>
                    </label>
                    <span className={styles.inp}>
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        placeholder="e.g. 120"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        data-testid="harvest-amount"
                      />
                      <span className={styles.unit}>kg</span>
                    </span>
                  </div>
                  <ForUx>
                    Which unit does a harvest amount use? Figma shows &quot;220 kg&quot; but no unit
                    picker
                  </ForUx>
                  {makesNextHarvest && (
                    <div className={styles.field}>
                      <label className={styles.lab}>Next harvest</label>
                      <DateInput
                        value={nextHarvestValue}
                        onChange={setNextHarvest}
                        testId="next-harvest"
                      />
                      <p className={styles.help}>
                        {harvestDates.filter((date) => date < markDates.harvest).length
                          ? 'The same gap as between the last two harvests. Change it if you expect it sooner or later.'
                          : 'A year after this one. Change it if you expect it sooner.'}
                      </p>
                    </div>
                  )}
                  {perennial ? (
                    <p className={styles.help} data-testid="perennial-harvest-help">
                      {cropName(farmCrop)} is a perennial, so the planting stays Active. Log each
                      picking here.
                    </p>
                  ) : (
                    <div className={styles.field}>
                      <button
                        className={styles.check}
                        role="checkbox"
                        aria-checked={lastHarvest}
                        onClick={() => setLastHarvest(!lastHarvest)}
                        data-testid="last-harvest"
                      >
                        <span className={styles.box} />
                        Last harvest of the season
                      </button>
                      <p className={styles.help}>
                        Ticked, the planting moves to Past and its open tasks close. Left empty, it
                        stays Active for the next picking.
                      </p>
                    </div>
                  )}
                  {tickedForUpdate && (
                    <ForUx>
                      We tick Last harvest of the season when you answer Yes, harvested, because the
                      planting was overdue. Should it start ticked, here or on every harvest?
                    </ForUx>
                  )}
                  {!perennial && (
                    <ForDevs>
                      When the last harvest closes the planting&apos;s open tasks, are they
                      abandoned, as Abandon does, or completed?
                    </ForDevs>
                  )}
                </>
              ) : (
                <>
                  <div className={styles.field}>
                    <label className={styles.lab}>
                      {stage === 'transplant_task' ? 'Transplanted on' : 'Planted on'}
                    </label>
                    <DateInput
                      value={markDates[stage]}
                      onChange={setMarkDate(stage)}
                      max={today()}
                      error={markDates[stage] > today()}
                      testId={sections.length > 1 ? `mark-date-${stage}` : 'mark-date'}
                    />
                  </div>
                  {stage === 'transplant_task' && (
                    <div className={styles.field}>
                      <label className={styles.lab}>Into</label>
                      <SelectInput
                        value={markLocation}
                        onChange={setMarkLocation}
                        options={cropland
                          .filter(
                            (location) => location.location_id !== planting.nursery?.location_id,
                          )
                          .map((location) => ({ v: location.location_id, t: location.name }))}
                        placeholder="Pick a location"
                        testId="mark-location"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDialog(null)}
            >
              Cancel
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              onClick={saveSheet}
              disabled={completing || moving || logging}
              data-testid={sections.includes('harvest') ? 'save-harvest' : 'confirm-mark'}
            >
              {sections.includes('harvest') ? 'Save harvest' : 'Confirm'}
            </button>
          </div>
        </Sheet>
      )}

      {dialog === 'seedling' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>Seedling location</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            Where the seedlings grow until they go into {nameOf(planting.final.location_id)}.
          </p>
          <div className={styles.field}>
            <SelectInput
              value={seedlingPick}
              onChange={setSeedlingPick}
              options={cropland
                .filter((location) => location.location_id !== planting.final.location_id)
                .map((location) => ({ v: location.location_id, t: location.name }))}
              placeholder="Greenhouse, nursery, or add it later"
              testId="seedling-location-select"
            />
          </div>
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDialog(null)}
            >
              Cancel
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              disabled={savingSeedling || !seedlingPick}
              onClick={async () => {
                const result = await setSeedlingLocation({ id, location_id: seedlingPick });
                if ('error' in result) {
                  setError(errorText(result.error));
                  return;
                }
                setDialog(null);
              }}
              data-testid="save-seedling-location"
            >
              Save
            </button>
          </div>
        </Sheet>
      )}

      {dialog === 'abandon' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>Abandon this planting?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            The record stays, and its open tasks are abandoned.
          </p>
          <div className={styles.field}>
            <span className={styles.lab}>
              What happened? <span className={styles.opt}>Optional</span>
            </span>
            <div className={styles.reasons}>
              {(perennial ? PERENNIAL_ABANDON_REASONS : ABANDON_REASONS).map((value) => (
                <button
                  key={value}
                  className={clsx(
                    styles.btn,
                    reason === value ? styles.teal : styles.secondary,
                    styles.sm,
                  )}
                  aria-pressed={reason === value}
                  onClick={() => setReason(reason === value ? null : value)}
                  data-testid={`reason-${value}`}
                >
                  {value.charAt(0) + value.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <p className={styles.help}>Helps you and the research. Never required.</p>
          </div>
          <div className={styles.field}>
            <label className={styles.lab}>Date</label>
            <DateInput value={abandonDate} onChange={setAbandonDate} testId="abandon-date" />
          </div>
          <FigmaVsUx>
            <FigmaLink node="85809:87164" />: asks the date, reason as a picker; <UxLink />: no date
            (today), reason as buttons
          </FigmaVsUx>
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button
              className={clsx(styles.btn, styles.secondary, styles.md)}
              onClick={() => setDialog(null)}
            >
              Keep it
            </button>
            <button
              className={clsx(styles.btn, styles.dangerFill, styles.md)}
              onClick={saveAbandon}
              disabled={abandoning}
              data-testid="confirm-abandon"
            >
              Abandon planting
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
