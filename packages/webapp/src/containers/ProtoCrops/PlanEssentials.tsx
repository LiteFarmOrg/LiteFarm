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
import { useNavigate, useParams } from 'react-router-dom';
import {
  StartingFrom,
  useAddPlantingsMutation,
  useAddVarietyMutation,
  useGetFarmCropsQuery,
} from '../../store/api/cropPlanProtoApi';
import Button from '../../components/Form/Button';
import {
  BASE,
  Back,
  Undecided,
  addDays,
  cropName,
  errorText,
  formatDate,
  lifecycleText,
  styles,
  today,
  useCroplandLocations,
  varietyName,
} from './common';

type VarietyId = string | null;
const keyOf = (id: VarietyId) => id ?? 'none';

const STARTING_FROM: { value: StartingFrom; text: string }[] = [
  { value: 'DIRECT_SEED', text: 'Direct seed' },
  { value: 'SEED_TRANSPLANT', text: 'Seed → transplant' },
  { value: 'SEEDLING', text: 'Seedling' },
];

export default function PlanEssentials() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { cropland, nameOf } = useCroplandLocations();
  const [addVariety] = useAddVarietyMutation();
  const [addPlantings, { isLoading }] = useAddPlantingsMutation();

  const [selected, setSelected] = useState<VarietyId[]>([]);
  const [newVariety, setNewVariety] = useState<{ name: string; days: string } | null>(null);
  const [startingFrom, setStartingFrom] = useState<StartingFrom>('DIRECT_SEED');
  const [cover, setCover] = useState(false);
  const [sowingDate, setSowingDate] = useState(today());
  const [transplantDate, setTransplantDate] = useState('');
  const [nurseryId, setNurseryId] = useState('');
  const [finalId, setFinalId] = useState('');
  const [harvestDate, setHarvestDate] = useState('');
  const [terminationDate, setTerminationDate] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [changing, setChanging] = useState<string | null>(null);
  const [shares, setShares] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  if (!farmCrop) {
    return <div className={styles.page}>Loading…</div>;
  }

  const toggle = (id: VarietyId) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );

  const plantingIds: VarietyId[] = selected.length ? selected : [null];
  const transplant = startingFrom === 'SEED_TRANSPLANT';

  const locationOf = (id: VarietyId) => overrides[keyOf(id)] || finalId;
  const explicitShare = (id: VarietyId) =>
    shares[keyOf(id)] !== undefined && shares[keyOf(id)] !== '' ? Number(shares[keyOf(id)]) : null;
  const shareOf = (id: VarietyId) => {
    const explicit = explicitShare(id);
    if (explicit !== null) {
      return explicit;
    }
    const sharing = plantingIds.filter(
      (other) => locationOf(other) === locationOf(id) && explicitShare(other) === null,
    ).length;
    return Math.floor((100 / sharing) * 100) / 100;
  };

  const daysFor = (id: VarietyId) => {
    if (id === null) {
      return { days: farmCrop.days_to_harvest, from: cropName(farmCrop) };
    }
    const variety = farmCrop.varieties.find((other) => other.id === id);
    return variety?.days_to_harvest != null
      ? { days: variety.days_to_harvest, from: variety.name }
      : { days: farmCrop.days_to_harvest, from: cropName(farmCrop) };
  };
  const missingDays = !cover && plantingIds.some((id) => daysFor(id).days == null);

  const saveVariety = async () => {
    if (!newVariety?.name.trim()) {
      return;
    }
    const result = await addVariety({
      farm_crop_id,
      name: newVariety.name.trim(),
      days_to_harvest: newVariety.days ? Number(newVariety.days) : null,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    setSelected((current) => [...current, result.data.id]);
    setNewVariety(null);
  };

  const create = async () => {
    setError('');
    const final_overrides = plantingIds
      .filter((id) => overrides[keyOf(id)] || explicitShare(id) !== null)
      .map((id) => ({
        variety_id: id,
        location_id: locationOf(id),
        share_percent: explicitShare(id),
      }));
    const result = await addPlantings({
      farm_crop_id,
      variety_ids: plantingIds,
      starting_from: startingFrom,
      cover_crop: cover,
      sowing_date: sowingDate,
      transplant_date: transplant ? transplantDate || null : null,
      harvest_date: !cover && harvestDate ? harvestDate : null,
      termination_date: cover ? terminationDate || null : null,
      nursery: transplant && nurseryId ? { location_id: nurseryId } : null,
      final: { location_id: finalId },
      final_overrides,
    });
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(`${BASE}/${farm_crop_id}`);
  };

  const choiceStyle = (on: boolean) => (on ? styles.choiceOn : styles.choice);

  const taskWords = [
    startingFrom === 'SEEDLING' ? 'Planting' : 'Seeding',
    ...(transplant ? ['Transplant'] : []),
    cover ? 'Termination' : 'Harvest',
  ];

  const changingId = plantingIds.find((id) => keyOf(id) === changing);

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/${farm_crop_id}/start`}>Plan or Log</Back>
      <h2 className={styles.title} style={{ marginBottom: 8 }}>
        Plan essentials
      </h2>

      <label className={styles.label}>Crop</label>
      <div className={styles.input} style={{ display: 'inline-flex', alignItems: 'center', width: 'auto', minWidth: '50%', fontWeight: 600, borderRadius: 20 }}>
        {cropName(farmCrop)}
      </div>
      <p className={styles.tealHint}>{lifecycleText(farmCrop.lifecycle)} · set on the crop</p>

      <label className={styles.label}>
        <span>Variety</span>
        <span>Optional</span>
      </label>
      <div className={styles.card} data-testid="variety-list">
        {farmCrop.varieties.map((variety) => (
          <label key={variety.id} className={styles.checkRow}>
            <input
              type="checkbox"
              checked={selected.includes(variety.id)}
              onChange={() => toggle(variety.id)}
            />
            <span>
              {variety.name}
              {variety.days_to_harvest != null && (
                <span className={styles.caption}> · {variety.days_to_harvest} days</span>
              )}
            </span>
          </label>
        ))}
        <label className={styles.checkRow}>
          <input type="checkbox" checked={selected.includes(null)} onChange={() => toggle(null)} />
          <span>No variety</span>
        </label>
        {newVariety ? (
          <div className={styles.inlineFields}>
            <input
              className={styles.input}
              style={{ background: 'var(--White)', flex: 3 }}
              placeholder="Variety name"
              value={newVariety.name}
              onChange={(event) => setNewVariety({ ...newVariety, name: event.target.value })}
            />
            <input
              className={styles.input}
              style={{ background: 'var(--White)', flex: 1.4 }}
              placeholder="days"
              type="number"
              value={newVariety.days}
              onChange={(event) => setNewVariety({ ...newVariety, days: event.target.value })}
            />
            <Button color="secondary-2" sm onClick={saveVariety}>
              Add
            </Button>
          </div>
        ) : (
          <a
            href="#"
            className={styles.smallLink}
            style={{ display: 'block', marginTop: 6, fontWeight: 600 }}
            onClick={(event) => {
              event.preventDefault();
              setNewVariety({ name: '', days: '' });
            }}
          >
            + New variety
          </a>
        )}
      </div>
      {!selected.length && <Undecided>nothing picked = one planting with No variety</Undecided>}
      {newVariety && (
        <Undecided>+ New variety saves the variety at once (POST), even if this form is cancelled</Undecided>
      )}

      <label className={styles.label}>{transplant ? 'Final location' : 'Location'}</label>
      <select
        className={styles.input}
        value={finalId}
        onChange={(event) => setFinalId(event.target.value)}
        data-testid="final-location"
      >
        <option value="">Pick a field</option>
        {cropland.map((location) => (
          <option key={location.location_id} value={location.location_id}>
            {location.name}
          </option>
        ))}
      </select>

      <label className={styles.label}>{startingFrom === 'SEEDLING' ? 'Planting date' : 'Sowing date'}</label>
      <input
        className={styles.input}
        type="date"
        value={sowingDate}
        onChange={(event) => setSowingDate(event.target.value)}
        data-testid="sowing-date"
      />

      <label className={styles.label}>Starting from</label>
      <div className={styles.choices}>
        {STARTING_FROM.map((option) => (
          <button
            key={option.value}
            className={choiceStyle(startingFrom === option.value)}
            onClick={() => setStartingFrom(option.value)}
          >
            {option.text}
          </button>
        ))}
      </div>
      {startingFrom === 'SEEDLING' && (
        <Undecided>Seedling: Figma draws no fields; one Planting task, straight into the final location</Undecided>
      )}

      {transplant && (
        <>
          <label className={styles.label}>
            <span>Seedling location (nursery)</span>
            <span>Optional</span>
          </label>
          <select
            className={styles.input}
            value={nurseryId}
            onChange={(event) => setNurseryId(event.target.value)}
            data-testid="nursery"
          >
            <option value="">— optional —</option>
            {cropland.map((location) => (
              <option key={location.location_id} value={location.location_id}>
                {location.name}
              </option>
            ))}
          </select>
          {!nurseryId && <Undecided>no nursery: a nursery row with no location; Transplant task still made</Undecided>}
          {nurseryId && plantingIds.length > 1 && (
            <Undecided>nursery share split evenly too ({Math.floor((100 / plantingIds.length) * 100) / 100}% each); Figma shows none</Undecided>
          )}
          <label className={styles.label}>Transplant date</label>
          <input
            className={styles.input}
            type="date"
            value={transplantDate}
            onChange={(event) => setTransplantDate(event.target.value)}
            data-testid="transplant-date"
          />
        </>
      )}

      {farmCrop.can_be_cover_crop && (
        <>
          <label className={styles.label}>Is this planting a cover crop?</label>
          <div className={styles.choices}>
            <button className={choiceStyle(cover)} onClick={() => setCover(true)}>
              Yes
            </button>
            <button className={choiceStyle(!cover)} onClick={() => setCover(false)}>
              No
            </button>
          </div>
          <Undecided>where the cover crop question sits; Figma S2.8 not read for this prototype</Undecided>
        </>
      )}

      {cover ? (
        <>
          <label className={styles.label}>Termination date</label>
          <input
            className={styles.input}
            type="date"
            value={terminationDate}
            onChange={(event) => setTerminationDate(event.target.value)}
          />
        </>
      ) : (
        missingDays && (
          <>
            <label className={styles.label}>Harvest date</label>
            <input
              className={styles.input}
              type="date"
              value={harvestDate}
              onChange={(event) => setHarvestDate(event.target.value)}
            />
            <Undecided>no days to harvest on a picked variety or the crop: one harvest date for every planting in the form</Undecided>
          </>
        )
      )}

      {finalId && (
        <>
          <label className={styles.label}>
            <span>Share of {nameOf(finalId)}</span>
            <span className={styles.tealHint} style={{ margin: 0, fontSize: 11 }}>
              Even split · edit
            </span>
          </label>
          {plantingIds.map((id) => {
            const { days, from } = daysFor(id);
            const end = cover
              ? terminationDate
              : harvestDate || (days != null && sowingDate ? addDays(sowingDate, days) : '');
            return (
              <div key={keyOf(id)} className={styles.shareRow}>
                <div>
                  <div style={{ fontSize: 16, lineHeight: '24px' }}>{varietyName(farmCrop, id)}</div>
                  <div className={styles.caption}>
                    {nameOf(locationOf(id))} ·{' '}
                    <a
                      href="#"
                      className={styles.smallLink}
                      style={{ fontSize: 11 }}
                      onClick={(event) => {
                        event.preventDefault();
                        setChanging(changing === keyOf(id) ? null : keyOf(id));
                      }}
                    >
                      change
                    </a>
                  </div>
                  <div className={styles.caption}>
                    {formatDate(sowingDate)} → {cover ? 'terminate' : 'harvest'} around {formatDate(end)}
                    {!cover && !harvestDate && days != null && ` (${days} days from ${from}, counted from sowing)`}
                  </div>
                </div>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                  <input
                    className={styles.shareInput}
                    placeholder={String(shareOf(id))}
                    value={shares[keyOf(id)] ?? ''}
                    onChange={(event) => setShares({ ...shares, [keyOf(id)]: event.target.value })}
                    data-testid={`share-${keyOf(id)}`}
                  />
                  %
                </span>
              </div>
            );
          })}
          {plantingIds.length > 1 && (
            <Undecided>even split: {shareOf(plantingIds[0])}% each (floor to 2 decimals); Figma shows 34/33/33</Undecided>
          )}
          <Undecided>
            default is an even split of this form&apos;s plantings; &quot;What&apos;s free&quot; (other plantings in the
            location) not built
          </Undecided>
          {!cover && !harvestDate && (
            <Undecided>days to harvest counted from sowing; F2.3 says from transplant</Undecided>
          )}
          <Undecided>Figma&apos;s timeline preview bar is not built</Undecided>
        </>
      )}

      {changing !== null && changingId !== undefined && (
        <div className={styles.sheetOverlay} onClick={() => setChanging(null)}>
          <div className={styles.sheet} data-testid="move-options" onClick={(event) => event.stopPropagation()}>
            <div className={styles.sheetHandle} />
            <h3 className={styles.dialogTitle}>Where does {varietyName(farmCrop, changingId)} go?</h3>
            <p className={styles.subtitle}>
              In the ground {formatDate(sowingDate)} onwards.
            </p>
            {cropland.map((location) => (
              <label
                key={location.location_id}
                className={locationOf(changingId) === location.location_id ? styles.moveOptionOn : styles.moveOption}
              >
                <input
                  type="radio"
                  checked={locationOf(changingId) === location.location_id}
                  onChange={() => {
                    setOverrides({
                      ...overrides,
                      [keyOf(changingId)]: location.location_id === finalId ? '' : location.location_id,
                    });
                    setChanging(null);
                  }}
                />
                <span>
                  {location.name}
                  {location.location_id === finalId && <div className={styles.caption}>Now</div>}
                </span>
              </label>
            ))}
            <p className={styles.caption} style={{ marginTop: 12 }}>
              Only {varietyName(farmCrop, changingId)} moves. Dates and the nursery stay shared.
            </p>
            <Undecided>F2.10 lists what else is in each location; not built (no free-space query)</Undecided>
            <div className={styles.sheetButtons}>
              <a
                href="#"
                className={styles.link}
                style={{ color: 'var(--Colors-Neutral-Neutral-500)' }}
                onClick={(event) => {
                  event.preventDefault();
                  setChanging(null);
                }}
              >
                Cancel
              </a>
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 32 }}>
        {error && <p className={styles.error}>{error}</p>}
        <Button
          color="primary"
          fullLength
          disabled={isLoading || !finalId || !sowingDate}
          onClick={create}
          data-testid="create-plantings"
        >
          {plantingIds.length > 1 ? `Create ${plantingIds.length} plantings` : 'Create planting'}
        </Button>
        <p className={styles.tealHint} style={{ textAlign: 'center', marginTop: 8 }}>
          Creates {taskWords.slice(0, -1).join(', ')} and {taskWords[taskWords.length - 1]} tasks
          {plantingIds.length > 1 ? ' for each planting' : ''}.
        </p>
        {plantingIds.length > 1 && (
          <Undecided>
            the {plantingIds.length} plantings are &quot;planned together&quot; (one management_plan_group); no name
            asked, each is named after its variety
          </Undecided>
        )}
      </div>
    </div>
  );
}
