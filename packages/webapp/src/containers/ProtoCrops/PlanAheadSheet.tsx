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
import { useState } from 'react';
import clsx from 'clsx';
import {
  PlanAheadType,
  ProtoPlanting,
  useAddPlanAheadTaskMutation,
  useGetPlanAheadOptionsQuery,
} from '../../store/api/cropPlanProtoApi';
import {
  DateInput,
  ForUx,
  Seg,
  SelectInput,
  Sheet,
  addDays,
  errorText,
  formatDate,
  styles,
  today,
  startOf,
} from './common';

export const PLAN_AHEAD: { label: string; type: PlanAheadType; offset: number }[] = [
  { label: 'Field prep', type: 'FIELD_WORK_TASK', offset: -14 },
  { label: 'Soil amendment', type: 'SOIL_AMENDMENT_TASK', offset: -7 },
  { label: 'Irrigation', type: 'IRRIGATION_TASK', offset: 0 },
];

export const PLAN_AHEAD_HARVEST = {
  label: 'Harvest',
  type: 'HARVEST_TASK' as PlanAheadType,
  offset: 0,
};

const UNITS = ['kg', 'lb', 'l', 'gal'];

const words = (key: string) =>
  key === 'PH'
    ? 'pH'
    : key.charAt(0) +
      key.slice(1).toLowerCase().replace(/_/g, ' ').replace('furrow hole', 'furrow / hole');

export const planAheadDueDate = (planting: ProtoPlanting, offset: number) => {
  const start = startOf(planting);
  const fromSowing = start ? addDays(start.slice(0, 10), offset) : today();
  return fromSowing < today() ? today() : fromSowing;
};

export default function PlanAheadSheet({
  planting,
  label,
  type,
  offset,
  locationName,
  subtitle,
  beforeTransplant,
  onClose,
}: {
  planting: ProtoPlanting;
  label: string;
  type: PlanAheadType;
  offset: number;
  locationName: string;
  subtitle: string;
  beforeTransplant: boolean;
  onClose: () => void;
}) {
  const { data: options } = useGetPlanAheadOptionsQuery();
  const [addTask, { isLoading: saving }] = useAddPlanAheadTaskMutation();
  const [fieldWorkType, setFieldWorkType] = useState('');
  const [irrigationType, setIrrigationType] = useState('');
  const [measuring, setMeasuring] = useState<'VOLUME' | 'DEPTH' | null>(null);
  const [method, setMethod] = useState('');
  const [product, setProduct] = useState('');
  const [purposes, setPurposes] = useState<number[]>([]);
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [harvestDue, setHarvestDue] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');

  const harvest = type === 'HARVEST_TASK';
  const due = harvest ? harvestDue : planAheadDueDate(planting, offset);
  const copiedFrom = planting.tasks.find(
    (task) => task.type === 'HARVEST_TASK' && !task.completed && !task.abandoned,
  );

  const missing = harvest
    ? !harvestDue
    : type === 'FIELD_WORK_TASK'
      ? !fieldWorkType
      : type === 'IRRIGATION_TASK'
        ? !irrigationType || !measuring
        : !method || !product || !purposes.length || !(Number(quantity) > 0);

  const save = async () => {
    setTried(true);
    setError('');
    if (missing) {
      return;
    }
    const result = await addTask({
      id: planting.id,
      type,
      due_date: due,
      ...(type === 'FIELD_WORK_TASK' && { field_work_type_id: Number(fieldWorkType) }),
      ...(type === 'IRRIGATION_TASK' && {
        irrigation_type_id: Number(irrigationType),
        measuring_type: measuring!,
      }),
      ...(type === 'SOIL_AMENDMENT_TASK' && {
        method_id: Number(method),
        product_id: Number(product),
        purpose_ids: purposes,
        quantity: Number(quantity),
        quantity_unit: unit,
      }),
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    onClose();
  };

  return (
    <Sheet onClose={onClose}>
      <h2>{label}</h2>
      <p className={styles.sub} style={{ margin: 0 }}>
        {subtitle} · {locationName}
      </p>
      {harvest ? (
        <>
          <div className={styles.field}>
            <label className={styles.lab}>Due</label>
            <DateInput
              value={harvestDue}
              onChange={setHarvestDue}
              testId="plan-ahead-harvest-due"
              error={tried && !harvestDue}
            />
          </div>
          <p className={styles.help} data-testid="plan-ahead-harvest-copies">
            {copiedFrom
              ? `Same assignee and notes as the Harvest task due ${formatDate(copiedFrom.due_date)}.`
              : 'Unassigned, with no notes.'}
          </p>
        </>
      ) : (
        <p className={styles.help} data-testid="plan-ahead-due">
          Due {formatDate(due)}. Unassigned.
        </p>
      )}
      {!harvest && (
        <ForUx>
          We decided to open this short pop-up, asking only what today&apos;s add-task flow requires
          for this task. No Figma screen draws what the plan-ahead buttons open. Is a pop-up right,
          or should they open the add-task flow?
        </ForUx>
      )}
      {!harvest && (
        <ForUx>
          When is a plan-ahead task due? It is set from the sowing date, as in the UX prototype:
          field prep 2 weeks before, soil amendment 1 week before, irrigation on the day, and never
          before today
        </ForUx>
      )}
      {beforeTransplant && (
        <ForUx>
          Before the transplant, does a plan-ahead task go in the field or in the seedling location?
          It goes in {locationName}, the field
        </ForUx>
      )}

      {type === 'FIELD_WORK_TASK' && (
        <div className={styles.field}>
          <label className={styles.lab}>Type of field work</label>
          <SelectInput
            value={fieldWorkType}
            onChange={setFieldWorkType}
            options={(options?.field_work_types ?? []).map((option) => ({
              v: String(option.id),
              t: option.name,
            }))}
            placeholder="Pick a type"
            testId="plan-ahead-field-work-type"
            error={tried && !fieldWorkType}
          />
        </div>
      )}

      {type === 'IRRIGATION_TASK' && (
        <>
          <div className={styles.field}>
            <label className={styles.lab}>Type of irrigation</label>
            <SelectInput
              value={irrigationType}
              onChange={(value) => {
                setIrrigationType(value);
                const picked = options?.irrigation_types.find(
                  (option) => String(option.id) === value,
                );
                setMeasuring((picked?.measuring_type as 'VOLUME' | 'DEPTH') ?? null);
              }}
              options={(options?.irrigation_types ?? []).map((option) => ({
                v: String(option.id),
                t: option.custom ? option.name : words(option.name),
              }))}
              placeholder="Pick a type"
              testId="plan-ahead-irrigation-type"
              error={tried && !irrigationType}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.lab}>How do you measure water use?</span>
            <Seg
              value={measuring}
              onChange={setMeasuring}
              options={[
                { v: 'VOLUME', t: 'Volume' },
                { v: 'DEPTH', t: 'Depth' },
              ]}
            />
          </div>
        </>
      )}

      {type === 'SOIL_AMENDMENT_TASK' && (
        <>
          <div className={styles.field}>
            <label className={styles.lab}>Application method</label>
            <SelectInput
              value={method}
              onChange={setMethod}
              options={(options?.soil_amendment_methods ?? []).map((option) => ({
                v: String(option.id),
                t: words(option.key),
              }))}
              placeholder="Pick a method"
              testId="plan-ahead-method"
              error={tried && !method}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.lab}>Product</label>
            <SelectInput
              value={product}
              onChange={setProduct}
              options={(options?.soil_amendment_products ?? []).map((option) => ({
                v: String(option.id),
                t: option.name,
              }))}
              placeholder={
                options && !options.soil_amendment_products.length
                  ? 'No soil amendment products on this farm'
                  : 'Pick a product'
              }
              testId="plan-ahead-product"
              error={tried && !product}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.lab}>Purpose</span>
            <div className={styles.reasons}>
              {(options?.soil_amendment_purposes ?? []).map((purpose) => {
                const picked = purposes.includes(purpose.id);
                return (
                  <button
                    key={purpose.id}
                    className={clsx(styles.btn, picked ? styles.teal : styles.secondary, styles.sm)}
                    aria-pressed={picked}
                    onClick={() =>
                      setPurposes(
                        picked
                          ? purposes.filter((id) => id !== purpose.id)
                          : [...purposes, purpose.id],
                      )
                    }
                    data-testid={`plan-ahead-purpose-${purpose.key}`}
                  >
                    {words(purpose.key)}
                  </button>
                );
              })}
            </div>
            {tried && !purposes.length && <p className={styles.errmsg}>Pick a purpose.</p>}
          </div>
          <div className={styles.field}>
            <label className={styles.lab}>Quantity</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <span className={clsx(styles.inp, tried && !(Number(quantity) > 0) && styles.inpErr)}>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  placeholder="e.g. 50"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  data-testid="plan-ahead-quantity"
                />
              </span>
              <div style={{ width: 110 }}>
                <SelectInput
                  value={unit}
                  onChange={setUnit}
                  options={UNITS.map((value) => ({ v: value, t: value }))}
                  placeholder="Unit"
                  testId="plan-ahead-unit"
                />
              </div>
            </div>
          </div>
        </>
      )}

      {tried && missing && type !== 'SOIL_AMENDMENT_TASK' && (
        <p className={styles.errmsg}>
          {harvest ? 'Pick the date of the harvest.' : 'Fill in the fields above.'}
        </p>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
      <div className={styles.acts}>
        <button className={clsx(styles.btn, styles.secondary, styles.md)} onClick={onClose}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.md)}
          onClick={save}
          disabled={saving}
          data-testid="plan-ahead-save"
        >
          Add task
        </button>
      </div>
    </Sheet>
  );
}
