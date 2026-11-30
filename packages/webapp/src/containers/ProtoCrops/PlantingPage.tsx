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
import { Link, useParams } from 'react-router-dom';
import clsx from 'clsx';
import {
  CompleteTaskPath,
  ProtoPlantingTask,
  useAbandonPlantingMutation,
  useCompleteTaskMutation,
  useGetFarmCropsQuery,
  useGetPlantingQuery,
  useGetPlantingsQuery,
} from '../../store/api/cropPlanProtoApi';
import PlantIcon from '../../assets/images/task/Plant.svg?react';
import TransplantIcon from '../../assets/images/task/Transplant.svg?react';
import HarvestIcon from '../../assets/images/task/Harvest.svg?react';
import FieldWorkIcon from '../../assets/images/task/FieldWork.svg?react';
import {
  BASE,
  Back,
  CalendarIcon,
  DateInput,
  FigmaVsUx,
  Sheet,
  StatusTag,
  Undecided,
  cropName,
  errorText,
  formatDate,
  formatShort,
  pct,
  plantingName,
  styles,
  today,
  useCroplandLocations,
  useNotInPrototype,
  varietyName,
} from './common';

const TASK_WORDS: Record<string, string> = {
  PLANT_TASK: 'Seeding',
  TRANSPLANT_TASK: 'Transplant',
  HARVEST_TASK: 'Harvest',
  TERMINATION_TASK: 'Termination',
};

const TASK_ICONS: Record<string, typeof PlantIcon> = {
  PLANT_TASK: PlantIcon,
  TRANSPLANT_TASK: TransplantIcon,
  HARVEST_TASK: HarvestIcon,
  TERMINATION_TASK: FieldWorkIcon,
};

const ABANDON_REASONS = ['FLOODED', 'PESTS', 'DROUGHT', 'FROST', 'OTHER'];
const PREP = ['Field prep', 'Soil amendment', 'Irrigation'];

type NextStep = {
  text: string;
  task: ProtoPlantingTask;
  path: CompleteTaskPath;
  kind: 'simple' | 'harvest';
};

const KV = ({ k, children, dim }: { k: string; children: ReactNode; dim?: boolean }) => (
  <div>
    <div className={styles.k}>{k}</div>
    <div className={clsx(styles.v, dim && styles.dim)}>{children}</div>
  </div>
);

export default function PlantingPage() {
  const notInPrototype = useNotInPrototype();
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
  const [abandonPlanting, { isLoading: abandoning }] = useAbandonPlantingMutation();

  const [dialog, setDialog] = useState<'harvest' | 'abandon' | 'menu' | null>(null);
  const [harvestDate, setHarvestDate] = useState(today());
  const [amount, setAmount] = useState('');
  const [lastHarvest, setLastHarvest] = useState(false);
  const [abandonDate, setAbandonDate] = useState(today());
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (isLoading || !planting) {
    return <div className={styles.page}>Loading…</div>;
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
      setHarvestDate(today());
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
  const dateLabel = planned
    ? planting.starting_from === 'SEED_TRANSPLANT'
      ? 'Seedling sowing date'
      : planting.starting_from === 'SEEDLING'
        ? 'Planting date'
        : 'Sowing date'
    : planting.starting_from === 'SEEDLING'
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
          <StatusTag status={planting.status} />
          {isFetching && <span className={styles.help}>refreshing…</span>}
        </div>
      </div>

      {next && (
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={onPrimary}
          disabled={completing}
          data-testid="primary-action"
        >
          {next.text}
        </button>
      )}
      {next?.text === 'Mark as planted' && (
        <Undecided>
          no date asked; sends the device&apos;s today as complete_date (the API works out status with the farm&apos;s today).
          Seeding task assigned to you if unassigned
        </Undecided>
      )}
      {next?.text === 'Mark as transplanted' && (
        <>
          <p className={styles.help} style={{ marginTop: -8 }}>
            Seedlings are in {planting.nursery?.location_id ? nameOf(planting.nursery.location_id) : 'the nursery'}.
            Transplant into {nameOf(planting.final.location_id)} planned for {formatShort(planting.transplant_date)}.
          </p>
          <Undecided>
            no date asked; sends today. Done before the planned date, the transplant date and harvest estimate stay as
            planned
          </Undecided>
          <FigmaVsUx>Figma: nothing moves when transplanted early; UX prototype: the transplant date becomes today and draft tasks follow</FigmaVsUx>
        </>
      )}
      {next?.text === 'Mark as terminated' && (
        <Undecided>no Figma screen; completing the Termination task ends the planting</Undecided>
      )}
      {!ended && !next && harvest?.completed && (
        <>
          <button className={clsx(styles.btn, styles.primary, styles.block)} disabled>
            Log a harvest
          </button>
          <Undecided>a second harvest is not built: the only Harvest task is already complete</Undecided>
        </>
      )}
      {!ended && !next && !harvest?.completed && (
        <Undecided>no next step: every task is closed but the planting is still {planting.status}</Undecided>
      )}
      {planting.status === 'HARVESTED' && (
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() => notInPrototype('Duplicate for next season')}
        >
          Duplicate for next season
        </button>
      )}
      {planting.status === 'ABANDONED' && (
        <button
          className={clsx(styles.btn, styles.primary, styles.block)}
          onClick={() =>
            notInPrototype(
              'Restore',
              'Figma: back to Active, reopens the Harvest task; plan chunk 7: reopens every task abandoned with it',
            )
          }
        >
          Restore
        </button>
      )}
      {error && !dialog && <p className={styles.errmsg}>{error}</p>}

      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Details</h2>
          <button className={styles.link} onClick={() => notInPrototype('Edit details')}>
            Edit
          </button>
        </div>
        <div className={styles.kv}>
          <KV k="Variety">
            {variety ? variety.name : 'None'}
            {!ended && (
              <button
                className={clsx(styles.link, styles.inlineLink)}
                onClick={() => notInPrototype('changing the variety')}
              >
                {variety ? 'change' : 'add'}
              </button>
            )}
          </KV>
          {farmCrop?.can_be_cover_crop && (
            <KV k="Grown as">{planting.cover_crop ? 'Cover crop' : 'A crop to harvest'}</KV>
          )}
          <KV k={dateLabel}>{formatDate(planting.sowing_date)}</KV>
          {planting.starting_from === 'SEED_TRANSPLANT' && (
            <>
              <KV k={planned || transplantOpen ? 'Transplant date' : 'Transplanted'}>
                {formatDate(planting.transplant_date)}
              </KV>
              <KV k="Seedling location" dim={!planting.nursery?.location_id}>
                {planting.nursery?.location_id
                  ? `${nameOf(planting.nursery.location_id)}${planting.nursery.share_percent != null ? ` · ${pct(planting.nursery.share_percent)}` : ''}`
                  : 'Not set'}
              </KV>
            </>
          )}
          <KV k="Location">{where}</KV>
          {!planting.cover_crop && (
            <KV k="Days to harvest" dim={days == null}>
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
          ) : (
            <KV k="Estimated harvest">around {formatDate(planting.harvest_date)}</KV>
          )}
          {together.length > 0 && (
            <KV k="Planned together with">
              {together.map((other) => (
                <Link
                  key={other.id}
                  to={`${BASE}/planting/${other.id}`}
                  className={styles.link}
                  style={{ marginRight: 8, fontSize: 13 }}
                >
                  {varietyName(farmCrop, other.variety_id)}
                </Link>
              ))}
            </KV>
          )}
        </div>
        <span className={styles.help}>
          {planting.final.share_set_by_user ? 'Share set by you' : 'Share: even split'} · planting #{planting.id}
        </span>
      </div>

      <div className={styles.section}>
        <h2>Add details when they matter</h2>
        {[
          ['Planting method & seeding', 'Spacing, seed amount, seeding guidance'],
          planting.cover_crop ? ['Termination', 'Method and notes'] : ['Harvest', 'Expected yield, harvest notes'],
        ].map(([label, detail]) => (
          <button key={label} className={styles.addrowTwo} onClick={() => notInPrototype(label)}>
            <span>+ {label}</span>
            <span className={styles.d}>{detail}</span>
          </button>
        ))}
      </div>

      <div className={styles.section}>
        <h2>Tasks</h2>
        {!ended && (
          <>
            <p className={styles.qaLab}>Plan ahead</p>
            <div className={styles.quickadd} aria-label="Plan ahead">
              {PREP.map((prep) => (
                <button key={prep} onClick={() => notInPrototype(`+ ${prep} task`, 'due date offset from sowing (UX prototype: 2 weeks, 1 week, same day)')}>
                  + {prep}
                </button>
              ))}
            </div>
          </>
        )}
        <div className={styles.rows}>
          {planting.tasks.map((task) => {
            const Icon = TASK_ICONS[task.type] ?? FieldWorkIcon;
            const who = task.assignee?.first_name;
            return (
              <button
                key={task.task_id}
                className={styles.tcard}
                onClick={() => notInPrototype('the task page')}
                data-testid={`task-${task.task_id}`}
              >
                <Icon className={styles.ti} />
                <span className={styles.tb}>
                  <span className={styles.tt}>{TASK_WORDS[task.type] ?? task.type}</span>
                  <span className={styles.tc}>
                    {cropName(farmCrop)}
                    {planting.variety_id ? ` | ${varietyName(farmCrop, planting.variety_id)}` : ''}
                  </span>
                  <span className={styles.tm}>
                    <span>
                      <i className={clsx(styles.av, !who && styles.avNone)}>{who ? who[0] : '?'}</i>
                      {who ?? 'Unassigned'}
                    </span>
                    <span>
                      <CalendarIcon className="" />
                      {formatDate(task.completed ? task.complete_date : task.due_date)}
                    </span>
                  </span>
                </span>
                <StatusTag status={task.completed ? 'COMPLETED' : task.abandoned ? 'ABANDONED' : 'PLANNED'} />
              </button>
            );
          })}
        </div>
        <FigmaVsUx>Figma: plain task rows (&quot;Seeding · due May 3&quot;, &quot;no instructions yet&quot;); UX prototype: task cards with icon, assignee and date</FigmaVsUx>
      </div>

      {dialog === 'menu' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>{title}</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            <StatusTag status={planting.status} /> {nameOf(planting.final.location_id)}
          </p>
          <div className={styles.rows}>
            <button className={styles.row} onClick={() => notInPrototype('Edit details')}>
              <span className={styles.main}>
                <span className={styles.t}>Edit details</span>
              </span>
            </button>
            {!ended && (
              <button className={styles.row} onClick={() => notInPrototype('Copy to another location')}>
                <span className={styles.main}>
                  <span className={styles.t}>Copy to another location</span>
                  <span className={styles.m}>Same crop, variety and dates. You pick where.</span>
                </span>
              </button>
            )}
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
                  <span className={styles.m}>Keeps the record and abandons its open tasks. Restore any time.</span>
                </span>
              </button>
            )}
            <button className={styles.row} onClick={() => notInPrototype('Delete this planting')}>
              <span className={styles.main}>
                <span className={styles.t} style={{ color: 'var(--p-red)' }}>
                  Delete this planting
                </span>
              </span>
            </button>
          </div>
          <button className={clsx(styles.btn, styles.ghost, styles.md)} onClick={() => setDialog(null)}>
            Cancel
          </button>
        </Sheet>
      )}

      {dialog === 'harvest' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>Log a harvest</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            {title} · {nameOf(planting.final.location_id)}
          </p>
          <div className={styles.field}>
            <label className={styles.lab}>Date</label>
            <DateInput value={harvestDate} onChange={setHarvestDate} testId="harvest-date" />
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
          <Undecided>unit fixed to kg; Figma shows a unit but no picker</Undecided>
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
              Ticked, the planting moves to Past and its open tasks close. Left empty, it stays Active for the next
              picking.
            </p>
          </div>
          <Undecided>open tasks do not close; only the planting ends</Undecided>
          {!lastHarvest && (
            <Undecided>left empty: the Harvest task completes, and a next picking cannot be logged</Undecided>
          )}
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button
              className={clsx(styles.btn, styles.primary, styles.md)}
              onClick={saveHarvest}
              disabled={completing}
              data-testid="save-harvest"
            >
              Save harvest
            </button>
          </div>
        </Sheet>
      )}

      {dialog === 'abandon' && (
        <Sheet onClose={() => setDialog(null)}>
          <h2>Abandon this planting?</h2>
          <p className={styles.sub} style={{ margin: 0 }}>
            The record stays, and its open tasks are abandoned. You can restore it.
          </p>
          <div className={styles.field}>
            <span className={styles.lab}>
              What happened? <span className={styles.opt}>Optional</span>
            </span>
            <div className={styles.reasons}>
              {ABANDON_REASONS.map((value) => (
                <button
                  key={value}
                  className={clsx(styles.btn, reason === value ? styles.teal : styles.secondary, styles.sm)}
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
          <FigmaVsUx>Figma: asks the date, reason as a picker; UX prototype: no date (today), reason as buttons</FigmaVsUx>
          <Undecided>reason stored as sent; open tasks abandoned with reason OTHER</Undecided>
          {error && <p className={styles.errmsg}>{error}</p>}
          <div className={styles.acts}>
            <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={() => setDialog(null)}>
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
