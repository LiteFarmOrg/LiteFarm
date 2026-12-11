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
import { ReactNode, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import clsx from 'clsx';
import {
  PlantingDetails,
  PlantingDetailsEdit,
  PlantingMethodType,
  ProtoPlanting,
  useGetPlantingDetailsQuery,
  useSetPlantingDetailsMutation,
} from '../../store/api/cropPlanProtoApi';
import {
  FigmaLink,
  FigmaVsUx,
  ForUx,
  FyiForDevs,
  Seg,
  UxLink,
  errorText,
  styles,
  useCroplandLocations,
} from './common';
import { getManagementPlansAndTasks } from '../saga';

type Values = Record<string, number | string | boolean | null>;

const METHODS: { v: PlantingMethodType; t: string }[] = [
  { v: 'ROW_METHOD', t: 'Rows' },
  { v: 'BED_METHOD', t: 'Beds' },
  { v: 'BROADCAST_METHOD', t: 'Broadcast or drill' },
  { v: 'CONTAINER_METHOD', t: 'Container' },
];

export const missingRequired = (type: PlantingMethodType | null, values: Values): string[] => {
  if (!type) {
    return [];
  }
  const required =
    type === 'ROW_METHOD'
      ? [
          'same_length',
          ...(values.same_length === false
            ? ['total_rows_length']
            : ['number_of_rows', 'row_length']),
          'plant_spacing',
        ]
      : type === 'BED_METHOD'
        ? ['number_of_beds', 'number_of_rows_in_bed', 'bed_length', 'plant_spacing']
        : type === 'BROADCAST_METHOD'
          ? ['percentage_planted', 'seeding_rate']
          : values.in_ground === false
            ? ['in_ground', 'number_of_containers', 'plants_per_container']
            : [
                'in_ground',
                ...(values.in_ground === true
                  ? ['total_plants', ...(values.total_plants === 1 ? [] : ['plant_spacing'])]
                  : []),
              ];
  return required.filter((key) => values[key] == null || values[key] === '');
};

const YES_NO = [
  { v: 'YES', t: 'Yes' },
  { v: 'NO', t: 'No' },
] as const;

const toYesNo = (value: boolean | null | undefined) =>
  value == null ? null : value ? ('YES' as const) : ('NO' as const);

const round = (value: number) => Math.round(value * 1000) / 1000;

const NumberField = ({
  label,
  value,
  unit,
  scale = 1,
  onSave,
  testId,
  optional,
  required,
}: {
  label: string;
  value: number | string | boolean | null | undefined;
  unit?: string;
  scale?: number;
  onSave: (value: number | null) => void;
  testId: string;
  optional?: boolean;
  required?: boolean;
}) => {
  const shown = typeof value === 'number' ? String(round(value / scale)) : '';
  const [text, setText] = useState<string | null>(null);
  return (
    <div className={styles.field}>
      <label className={styles.lab}>
        {label} {optional && <span className={styles.opt}>Optional</span>}
      </label>
      <span className={clsx(styles.inp, required && styles.inpErr)}>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          value={text ?? shown}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            if (text !== null && text !== shown) {
              onSave(text === '' ? null : Number(text) * scale);
            }
            setText(null);
          }}
          data-testid={testId}
        />
        {unit && <span className={styles.unit}>{unit}</span>}
      </span>
      {required && <Required />}
    </div>
  );
};

const Required = () => <p className={styles.errmsg}>Required</p>;

const TextField = ({
  label,
  value,
  onSave,
  testId,
  placeholder,
  multiline,
}: {
  label: string;
  value: string | null;
  onSave: (value: string | null) => void;
  testId: string;
  placeholder?: string;
  multiline?: boolean;
}) => {
  const [text, setText] = useState<string | null>(null);
  const props = {
    value: text ?? value ?? '',
    placeholder,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
    onBlur: () => {
      if (text !== null && text !== (value ?? '')) {
        onSave(text.trim() ? text : null);
      }
      setText(null);
    },
    'data-testid': testId,
  };
  return (
    <div className={styles.field}>
      <label className={styles.lab}>
        {label} <span className={styles.opt}>Optional</span>
      </label>
      {multiline ? (
        <textarea className={styles.textarea} {...props} />
      ) : (
        <span className={styles.inp}>
          <input type="text" {...props} />
        </span>
      )}
    </div>
  );
};

export const plantsOf = (type: PlantingMethodType | null, values: Values) => {
  const n = (key: string) => (typeof values[key] === 'number' ? (values[key] as number) : 0);
  if (type === 'ROW_METHOD') {
    const length =
      values.same_length === false ? n('total_rows_length') : n('number_of_rows') * n('row_length');
    return n('plant_spacing') ? Math.floor(length / n('plant_spacing')) : null;
  }
  if (type === 'BED_METHOD') {
    return n('plant_spacing')
      ? Math.floor(
          (n('number_of_beds') * n('number_of_rows_in_bed') * n('bed_length')) / n('plant_spacing'),
        )
      : null;
  }
  if (type === 'CONTAINER_METHOD') {
    const total =
      values.in_ground === false
        ? n('number_of_containers') * n('plants_per_container')
        : n('total_plants');
    return total || null;
  }
  return null;
};

const massText = (kg: number) => (kg < 1 ? `${round(kg * 1000)} g` : `${round(kg)} kg`);

function MethodCard({
  details,
  send,
  onClose,
  saveRow,
  transplanted,
  seedingPlace,
  showRequired,
}: {
  details: PlantingDetails;
  send: (body: PlantingDetailsEdit) => void;
  onClose: () => void;
  saveRow: ReactNode;
  transplanted: boolean;
  seedingPlace: string;
  showRequired: boolean;
}) {
  const [draftType, setDraftType] = useState<PlantingMethodType | null>(details.method.type);
  const [draft, setDraft] = useState<Values>({});
  const type = draftType;
  const values: Values = {
    ...(details.method.type === type ? details.method.values : {}),
    ...draft,
  };
  const setValues = (next: Values) => {
    setDraft({ ...draft, ...next });
    send({ method: { type, values: { ...values, ...next } } });
  };
  const missing = showRequired ? missingRequired(type, values) : [];
  const req = (key: string) => missing.includes(key);
  const plants = plantsOf(type, values);
  const seedNeed =
    plants && details.average_seed_weight ? plants * details.average_seed_weight : null;
  const harvest = plants && details.yield_per_plant ? plants * details.yield_per_plant : null;
  const [unitPick, setUnitPick] = useState<string | null>(null);
  const seedUnit =
    unitPick ??
    (details.estimated_seeds != null && details.estimated_seeds_unit === 'kg' ? 'kg' : 'g');
  const length = (key: string, label: string) => (
    <NumberField
      label={label}
      value={values[key]}
      unit="m"
      onSave={(value) => setValues({ [key]: value, [`${key}_unit`]: 'm' })}
      testId={`method-${key}`}
      required={req(key)}
    />
  );
  const spacing = (
    <NumberField
      label="Plant spacing"
      value={values.plant_spacing}
      unit="cm"
      scale={0.01}
      onSave={(value) => setValues({ plant_spacing: value, plant_spacing_unit: 'cm' })}
      testId="method-plant_spacing"
      required={req('plant_spacing')}
    />
  );
  const count = (key: string, label: string) => (
    <NumberField
      label={label}
      value={values[key]}
      onSave={(value) => setValues({ [key]: value == null ? null : Math.round(value) })}
      testId={`method-${key}`}
      required={req(key)}
    />
  );

  return (
    <div className={styles.dcard} data-testid="card-method">
      <div className={styles.dcardHead}>
        <h3>Planting method &amp; seeding</h3>
        <button className={styles.link} onClick={onClose}>
          close
        </button>
      </div>
      {details.seeding_task && (
        <p className={styles.help} data-testid="method-seeding-task">
          Saved to the Seeding task{transplanted ? `, in ${seedingPlace}` : ''}.
        </p>
      )}
      {transplanted && (
        <ForUx>
          Started from seed and transplanted: this card describes the sowing in the seedling
          location. How it is planted in the field (rows, beds), which the Transplant task shows,
          can&apos;t be entered anywhere. Does the card ask for both?
        </ForUx>
      )}
      <div className={styles.field}>
        <span className={styles.lab}>How is it planted?</span>
        <Seg
          value={type}
          options={METHODS}
          onChange={(value) => {
            setDraftType(value);
            setDraft({});
            send({ method: { type: value, values: {} } });
          }}
        />
      </div>
      <ForUx>
        Planting depth is part of the planting method&apos;s questions (Rows, Beds, Container), so
        it is saved only when a method is picked. Planting notes, seed amount and the seed questions
        are saved without one. On the Seeding task, a planting with no method shows its notes and
        seed amount, but no depth, and none of the other spacing details today&apos;s task asks with
        a method (row or bed width, the space between rows or beds). Should depth be saved without a
        method too?
      </ForUx>
      {type === 'ROW_METHOD' && (
        <>
          <div className={styles.two}>
            {count('number_of_rows', '# of rows')}
            {length('row_length', 'Length of row')}
          </div>
          <div className={styles.field}>
            <span className={styles.lab}>Are your rows all the same length?</span>
            <Seg
              value={toYesNo(values.same_length as boolean | null)}
              options={[...YES_NO]}
              onChange={(value) => setValues({ same_length: value === 'YES' })}
            />
            {req('same_length') && <Required />}
          </div>
          {values.same_length === false && length('total_rows_length', 'Total length of rows')}
          {spacing}
        </>
      )}
      {type === 'BED_METHOD' && (
        <>
          <div className={styles.two}>
            {count('number_of_beds', '# of beds')}
            {count('number_of_rows_in_bed', 'Rows per bed')}
          </div>
          {length('bed_length', 'Length of bed')}
          {spacing}
        </>
      )}
      {type === 'BROADCAST_METHOD' && (
        <>
          <NumberField
            label="Percentage of the location planted"
            value={values.percentage_planted}
            unit="%"
            onSave={(value) =>
              setValues({
                percentage_planted: value,
                area_used:
                  value != null && details.location_area_m2 != null
                    ? (details.location_area_m2 * value) / 100
                    : null,
                area_used_unit: 'ha',
              })
            }
            testId="method-percentage_planted"
            required={req('percentage_planted')}
          />
          <NumberField
            label="Seeding rate"
            value={values.seeding_rate}
            unit="kg/ha"
            scale={0.0001}
            onSave={(value) => setValues({ seeding_rate: value })}
            testId="method-seeding_rate"
            required={req('seeding_rate')}
          />
        </>
      )}
      {type === 'CONTAINER_METHOD' && (
        <>
          <div className={styles.field}>
            <span className={styles.lab}>Are the plants in the ground?</span>
            <Seg
              value={toYesNo(values.in_ground as boolean | null)}
              options={[...YES_NO]}
              onChange={(value) => setValues({ in_ground: value === 'YES' })}
            />
            {req('in_ground') && <Required />}
          </div>
          {values.in_ground === true && (
            <>
              {count('total_plants', '# of plants')}
              {spacing}
            </>
          )}
          {values.in_ground === false && (
            <>
              <div className={styles.two}>
                {count('number_of_containers', '# of containers')}
                {count('plants_per_container', 'Plants per container')}
              </div>
              <TextField
                label="Container type"
                value={(values.container_type as string) ?? null}
                onSave={(value) => setValues({ container_type: value })}
                testId="method-container_type"
              />
            </>
          )}
        </>
      )}
      {plants != null && (
        <p className={styles.note} data-testid="method-estimate">
          About {plants} plants.
          {seedNeed != null && ` Estimated seed required ${massText(seedNeed)}.`}
          {harvest != null && ` Estimated harvest ${massText(harvest)}.`}
        </p>
      )}
      <h3 className={styles.dcardSub}>Seeding guidance</h3>
      {type && (
        <>
          {type !== 'BROADCAST_METHOD' && (
            <NumberField
              label="Planting depth"
              value={values.planting_depth}
              unit="cm"
              scale={0.01}
              onSave={(value) => setValues({ planting_depth: value, planting_depth_unit: 'cm' })}
              testId="method-planting_depth"
              optional
            />
          )}
        </>
      )}
      <TextField
        label="Planting notes"
        value={details.planting_notes}
        onSave={(value) => send({ planting_notes: value })}
        testId="method-planting_notes"
        multiline
      />
      <h3 className={styles.dcardSub}>Seed amount</h3>
      <div className={styles.two}>
        <NumberField
          label="Amount"
          value={details.estimated_seeds}
          scale={seedUnit === 'g' ? 0.001 : 1}
          onSave={(value) => send({ estimated_seeds: value, estimated_seeds_unit: seedUnit })}
          testId="seed-amount"
          optional
        />
        <div className={styles.field}>
          <span className={styles.lab}>Unit</span>
          <Seg
            value={seedUnit}
            options={[
              { v: 'g', t: 'g' },
              { v: 'kg', t: 'kg' },
            ]}
            onChange={(value) => {
              setUnitPick(value);
              send({ estimated_seeds_unit: value });
            }}
          />
        </div>
      </div>
      <TextField
        label="Supplier"
        value={details.seed_supplier}
        onSave={(value) => send({ seed_supplier: value })}
        testId="seed-supplier"
      />
      {seedNeed != null && (
        <p className={styles.help}>
          Estimated need from the planting method: {massText(seedNeed)}.
        </p>
      )}
      <h3 className={styles.dcardSub}>Organic certification</h3>
      <div className={styles.field}>
        <span className={styles.lab}>
          Is the seed or crop certified organic? <span className={styles.opt}>Optional</span>
        </span>
        <Seg
          value={toYesNo(details.organic)}
          options={[...YES_NO]}
          onChange={(value) =>
            send({ organic: value === 'YES', ...(value === 'YES' && { searched: null }) })
          }
        />
      </div>
      {details.organic === false && (
        <div className={styles.field}>
          <span className={styles.lab}>
            Did you perform a commercial availability search?{' '}
            <span className={styles.opt}>Optional</span>
          </span>
          <Seg
            value={toYesNo(details.searched)}
            options={[...YES_NO]}
            onChange={(value) => send({ searched: value === 'YES' })}
          />
        </div>
      )}
      <div className={styles.field}>
        <span className={styles.lab}>
          Is this crop genetically engineered? <span className={styles.opt}>Optional</span>
        </span>
        <Seg
          value={toYesNo(details.genetically_engineered)}
          options={[...YES_NO]}
          onChange={(value) => send({ genetically_engineered: value === 'YES' })}
        />
      </div>
      <div className={styles.field}>
        <span className={styles.lab}>
          Have the seeds for this crop been treated? <span className={styles.opt}>Optional</span>
        </span>
        <Seg
          value={details.treated}
          options={[...YES_NO, { v: 'NOT_SURE', t: 'Not sure' }]}
          onChange={(value) => send({ treated: value })}
        />
      </div>
      {saveRow}
    </div>
  );
}

const LB = 0.45359237;

function HarvestCard({
  details,
  send,
  onClose,
  saveRow,
}: {
  details: PlantingDetails;
  send: (body: PlantingDetailsEdit) => void;
  onClose: () => void;
  saveRow: ReactNode;
}) {
  const [unitPick, setUnitPick] = useState<string | null>(null);
  const unit =
    unitPick ??
    (details.estimated_yield != null && details.estimated_yield_unit === 'lb' ? 'lb' : 'kg');
  const plants = plantsOf(details.method.type, details.method.values);
  const fromMethod = plants && details.yield_per_plant ? plants * details.yield_per_plant : null;
  return (
    <div className={styles.dcard} data-testid="card-harvest">
      <div className={styles.dcardHead}>
        <h3>Harvest</h3>
        <button className={styles.link} onClick={onClose}>
          close
        </button>
      </div>
      <div className={styles.two}>
        <NumberField
          label="Estimated harvest"
          value={details.estimated_yield}
          scale={unit === 'lb' ? LB : 1}
          onSave={(value) => send({ estimated_yield: value, estimated_yield_unit: unit })}
          testId="harvest-estimated-yield"
        />
        <div className={styles.field}>
          <span className={styles.lab}>Unit</span>
          <Seg
            value={unit}
            options={[
              { v: 'kg', t: 'kg' },
              { v: 'lb', t: 'lb' },
            ]}
            onChange={(value) => {
              setUnitPick(value);
              send({ estimated_yield_unit: value });
            }}
          />
        </div>
      </div>
      {fromMethod != null && (
        <p className={styles.help} data-testid="harvest-from-method">
          Calculated from {plants} plants: {round(unit === 'lb' ? fromMethod / LB : fromMethod)}{' '}
          {unit}.
        </p>
      )}
      <TextField
        label="Harvest notes"
        value={details.harvest_notes}
        onSave={(value) => send({ harvest_notes: value })}
        testId="harvest-notes"
        placeholder="What to watch for, how to cut, where it goes."
        multiline
      />
      {saveRow}
    </div>
  );
}

const TERMINATION_METHODS = [
  { v: 'MOWING', t: 'Mowing' },
  { v: 'ROLLER_CRIMPING', t: 'Roller-crimping' },
  { v: 'TILLAGE', t: 'Tillage' },
  { v: 'WINTER_KILL', t: 'Winter-kill' },
  { v: 'OTHER', t: 'Other' },
];

function TerminationCard({
  details,
  send,
  onClose,
  saveRow,
}: {
  details: PlantingDetails;
  send: (body: PlantingDetailsEdit) => void;
  onClose: () => void;
  saveRow: ReactNode;
}) {
  return (
    <div className={styles.dcard} data-testid="card-termination">
      <div className={styles.dcardHead}>
        <h3>Termination</h3>
        <button className={styles.link} onClick={onClose}>
          close
        </button>
      </div>
      <div className={styles.field}>
        <span className={styles.lab}>
          How will it be terminated? <span className={styles.opt}>Optional</span>
        </span>
        <Seg
          value={details.termination_method}
          options={TERMINATION_METHODS}
          onChange={(value) => send({ termination_method: value })}
        />
      </div>
      <TextField
        label="Termination notes"
        value={details.termination_notes}
        onSave={(value) => send({ termination_notes: value })}
        testId="termination-notes"
        placeholder="When to terminate, what to watch for."
        multiline
      />
      <FyiForDevs>
        no design or today&apos;s app has a list of termination methods, so this short one is made
        up. The method is stored in management_plan.termination_method, a column added by the
        prototype-only migration 20261203000000_termination_method.js; the notes are the Termination
        task&apos;s notes
      </FyiForDevs>
      {saveRow}
    </div>
  );
}

type Card = 'method' | 'end';

export const SaveRow = ({
  onSave,
  disabled,
  testId,
}: {
  onSave: () => void;
  disabled: boolean;
  testId: string;
}) => (
  <button
    className={clsx(styles.btn, styles.primary, styles.sm)}
    style={{ alignSelf: 'flex-start', minWidth: 128 }}
    onClick={onSave}
    disabled={disabled}
    data-testid={testId}
  >
    Save
  </button>
);

export default function PlantingDetailsCards({ planting }: { planting: ProtoPlanting }) {
  const { data: details, refetch } = useGetPlantingDetailsQuery(planting.id, {
    refetchOnMountOrArgChange: true,
  });
  const [save, { isLoading: saving }] = useSetPlantingDetailsMutation();
  const dispatch = useDispatch();
  const [open, setOpen] = useState<Card[]>([]);
  const [error, setError] = useState('');
  const [showRequired, setShowRequired] = useState(false);
  const { nameOf } = useCroplandLocations();
  const pending = useRef<Partial<Record<Card, PlantingDetailsEdit>>>({});
  const [, setVersion] = useState(0);

  const stage = (card: Card) => (body: PlantingDetailsEdit) => {
    pending.current = { ...pending.current, [card]: { ...pending.current[card], ...body } };
    setVersion((version) => version + 1);
  };
  const viewOf = (card: Card): PlantingDetails | undefined => {
    const staged = pending.current[card];
    if (!details || !staged) {
      return details;
    }
    const { method, ...rest } = staged;
    return {
      ...details,
      ...(rest as Partial<PlantingDetails>),
      method: method ? { type: method.type, values: method.values ?? {} } : details.method,
    };
  };
  const saveCard = async (card: Card) => {
    const body = pending.current[card];
    if (!body) {
      setOpen(open.filter((other) => other !== card));
      return;
    }
    setError('');
    if (card === 'method') {
      const view = viewOf('method')!;
      if (missingRequired(view.method.type, view.method.values as Values).length) {
        setShowRequired(true);
        return;
      }
    }
    const result = await save({ id: planting.id, ...body });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    dispatch(getManagementPlansAndTasks());
    pending.current = { ...pending.current, [card]: undefined };
    setShowRequired(false);
    setOpen((cards) => cards.filter((other) => other !== card));
  };
  const toggle = (card: Card) => {
    pending.current = { ...pending.current, [card]: undefined };
    setShowRequired(false);
    if (!open.includes(card)) {
      refetch();
    }
    setOpen(open.includes(card) ? open.filter((other) => other !== card) : [...open, card]);
  };
  const saveRow = (card: Card) => (
    <SaveRow onSave={() => saveCard(card)} disabled={saving} testId={`save-${card}`} />
  );

  const endCard = planting.cover_crop
    ? ['Termination', 'Method and notes']
    : ['Harvest', 'Expected yield, harvest notes'];

  return (
    <div className={styles.section}>
      <h2>Add details when they matter</h2>
      {details && open.includes('method') ? (
        <MethodCard
          details={viewOf('method')!}
          send={stage('method')}
          onClose={() => toggle('method')}
          saveRow={saveRow('method')}
          transplanted={planting.starting_from === 'SEED_TRANSPLANT'}
          seedingPlace={
            details.seeding_task?.location_id
              ? nameOf(details.seeding_task.location_id)
              : 'the seedling location'
          }
          showRequired={showRequired}
        />
      ) : (
        <button
          className={styles.addrowTwo}
          onClick={() => toggle('method')}
          data-testid="open-method"
        >
          <span>+ Planting method &amp; seeding</span>
          <span className={styles.d}>
            {details?.method.type
              ? METHODS.find((method) => method.v === details.method.type)?.t
              : 'Spacing, seed amount, seeding guidance'}
          </span>
        </button>
      )}
      {details && open.includes('end') && !planting.cover_crop && (
        <HarvestCard
          details={viewOf('end')!}
          send={stage('end')}
          onClose={() => toggle('end')}
          saveRow={saveRow('end')}
        />
      )}
      {details && open.includes('end') && planting.cover_crop && (
        <TerminationCard
          details={viewOf('end')!}
          send={stage('end')}
          onClose={() => toggle('end')}
          saveRow={saveRow('end')}
        />
      )}
      {!(details && open.includes('end')) && (
        <button className={styles.addrowTwo} onClick={() => toggle('end')} data-testid="open-end">
          <span>+ {endCard[0]}</span>
          <span className={styles.d}>
            {!planting.cover_crop && details?.estimated_yield != null
              ? `About ${round(
                  details.estimated_yield_unit === 'lb'
                    ? details.estimated_yield / LB
                    : details.estimated_yield,
                )} ${details.estimated_yield_unit === 'lb' ? 'lb' : 'kg'}`
              : planting.cover_crop && details?.termination_method
                ? TERMINATION_METHODS.find((method) => method.v === details.termination_method)?.t
                : endCard[1]}
          </span>
        </button>
      )}
      {planting.cover_crop && (
        <>
          <FigmaVsUx>
            <FigmaLink node="85809:86963" /> draws no Termination card on a planting page; the{' '}
            <UxLink /> has &quot;+ Termination · Method and notes&quot; as a stub
          </FigmaVsUx>
          <ForUx>
            Is there a Termination card on a cover crop&apos;s planting page, and what does it hold?
          </ForUx>
        </>
      )}
      {open.length > 0 && (
        <ForUx>
          Each card saves only when Save is tapped, and close drops unsaved changes. Is this
          correct? Does it need a Cancel button too?
        </ForUx>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
      <p className={styles.help}>All optional. Fill in what helps.</p>
    </div>
  );
}
