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
import {
  BASE,
  Back,
  Undecided,
  addDays,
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
    return <div style={page}>Loading…</div>;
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

  const choiceStyle = (on: boolean) => ({
    ...secondaryButton,
    marginRight: 6,
    background: on ? '#d7eee0' : '#f0f1f3',
    fontWeight: on ? 700 : 400,
  });

  const taskWords = [
    startingFrom === 'SEEDLING' ? 'Planting' : 'Seeding',
    ...(transplant ? ['Transplant'] : []),
    cover ? 'Termination' : 'Harvest',
  ];

  return (
    <div style={page}>
      <Back to={`${BASE}/${farm_crop_id}/start`}>Plan or Log</Back>
      <h2>Plan essentials</h2>

      <label style={label}>Crop</label>
      <div style={{ ...card, fontWeight: 700 }}>{cropName(farmCrop)}</div>
      <div style={{ color: '#2f7a4f', fontSize: 12 }}>
        {farmCrop.lifecycle ? farmCrop.lifecycle.toLowerCase() : 'no lifecycle'} · set on the crop
      </div>

      <label style={label}>
        Variety <span style={{ float: 'right', fontSize: 12 }}>Optional</span>
      </label>
      <div style={card} data-testid="variety-list">
        {farmCrop.varieties.map((variety) => (
          <label key={variety.id} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={selected.includes(variety.id)}
              onChange={() => toggle(variety.id)}
            />{' '}
            {variety.name}
            {variety.days_to_harvest != null && (
              <span style={{ color: '#667' }}> · {variety.days_to_harvest} days</span>
            )}
          </label>
        ))}
        <label style={{ display: 'block' }}>
          <input type="checkbox" checked={selected.includes(null)} onChange={() => toggle(null)} />{' '}
          No variety
        </label>
        {newVariety ? (
          <div style={{ marginTop: 8 }}>
            <input
              style={{ ...input, width: '55%' }}
              placeholder="Variety name"
              value={newVariety.name}
              onChange={(event) => setNewVariety({ ...newVariety, name: event.target.value })}
            />{' '}
            <input
              style={{ ...input, width: '25%' }}
              placeholder="days"
              type="number"
              value={newVariety.days}
              onChange={(event) => setNewVariety({ ...newVariety, days: event.target.value })}
            />{' '}
            <button style={secondaryButton} onClick={saveVariety}>
              Add
            </button>
          </div>
        ) : (
          <a
            href="#"
            style={{ color: '#2f7a4f', display: 'block', marginTop: 6 }}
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

      <label style={label}>Starting from</label>
      {STARTING_FROM.map((option) => (
        <button
          key={option.value}
          style={choiceStyle(startingFrom === option.value)}
          onClick={() => setStartingFrom(option.value)}
        >
          {option.text}
        </button>
      ))}
      {startingFrom === 'SEEDLING' && (
        <div>
          <Undecided>Seedling: Figma draws no fields; one Planting task, straight into the final location</Undecided>
        </div>
      )}

      {farmCrop.can_be_cover_crop && (
        <>
          <label style={label}>Is this planting a cover crop?</label>
          <button style={choiceStyle(cover)} onClick={() => setCover(true)}>
            Yes
          </button>
          <button style={choiceStyle(!cover)} onClick={() => setCover(false)}>
            No
          </button>
          <div>
            <Undecided>where the cover crop question sits; Figma S2.8 not read for this prototype</Undecided>
          </div>
        </>
      )}

      <label style={label}>{startingFrom === 'SEEDLING' ? 'Planting date' : 'Sowing date'}</label>
      <input
        style={input}
        type="date"
        value={sowingDate}
        onChange={(event) => setSowingDate(event.target.value)}
        data-testid="sowing-date"
      />

      {transplant && (
        <>
          <label style={label}>Seedling location (nursery)</label>
          <select
            style={input}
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
          <label style={label}>Transplant date</label>
          <input
            style={input}
            type="date"
            value={transplantDate}
            onChange={(event) => setTransplantDate(event.target.value)}
            data-testid="transplant-date"
          />
        </>
      )}

      <label style={label}>{transplant ? 'Final location' : 'Location'}</label>
      <select
        style={input}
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

      {cover ? (
        <>
          <label style={label}>Termination date</label>
          <input
            style={input}
            type="date"
            value={terminationDate}
            onChange={(event) => setTerminationDate(event.target.value)}
          />
        </>
      ) : (
        missingDays && (
          <>
            <label style={label}>Harvest date</label>
            <input
              style={input}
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
          <label style={label}>
            Share of {nameOf(finalId)}
            <span style={{ float: 'right', color: '#2f7a4f', fontSize: 12 }}>Even split · edit</span>
          </label>
          {plantingIds.map((id) => {
            const { days, from } = daysFor(id);
            const end = cover
              ? terminationDate
              : harvestDate || (days != null && sowingDate ? addDays(sowingDate, days) : '');
            return (
              <div key={keyOf(id)} style={{ ...card, background: 'white', border: '1px solid #ddd' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{varietyName(farmCrop, id)}</strong>
                  <span>
                    <input
                      style={{ ...input, width: 70, textAlign: 'right' }}
                      placeholder={String(shareOf(id))}
                      value={shares[keyOf(id)] ?? ''}
                      onChange={(event) => setShares({ ...shares, [keyOf(id)]: event.target.value })}
                      data-testid={`share-${keyOf(id)}`}
                    />{' '}
                    %
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#667' }}>
                  {nameOf(locationOf(id))} ·{' '}
                  <a
                    href="#"
                    style={{ color: '#2f7a4f' }}
                    onClick={(event) => {
                      event.preventDefault();
                      setChanging(changing === keyOf(id) ? null : keyOf(id));
                    }}
                  >
                    change
                  </a>
                </div>
                {changing === keyOf(id) && (
                  <div style={{ marginTop: 6 }} data-testid="move-options">
                    <div>Where does {varietyName(farmCrop, id)} go?</div>
                    {cropland.map((location) => (
                      <label key={location.location_id} style={{ display: 'block' }}>
                        <input
                          type="radio"
                          checked={locationOf(id) === location.location_id}
                          onChange={() => {
                            setOverrides({
                              ...overrides,
                              [keyOf(id)]: location.location_id === finalId ? '' : location.location_id,
                            });
                            setChanging(null);
                          }}
                        />{' '}
                        {location.name}
                      </label>
                    ))}
                    <div style={{ fontSize: 12, color: '#667' }}>
                      Only {varietyName(farmCrop, id)} moves. Dates and the nursery stay shared.
                    </div>
                    <Undecided>F2.10 lists what else is in each location; not built (no free-space query)</Undecided>
                  </div>
                )}
                <div style={{ fontSize: 12, color: '#667' }}>
                  {formatDate(sowingDate)} → {cover ? 'terminate' : 'harvest'} around {formatDate(end)}
                  {!cover && !harvestDate && days != null && ` (${days} days from ${from}, counted from sowing)`}
                </div>
              </div>
            );
          })}
          {plantingIds.length > 1 && (
            <Undecided>even split: {shareOf(plantingIds[0])}% each (floor to 2 decimals); Figma shows 34/33/33</Undecided>
          )}
          <div>
            <Undecided>
              default is an even split of this form&apos;s plantings; &quot;What&apos;s free&quot; (other plantings in
              the location) not built
            </Undecided>
          </div>
          {!cover && !harvestDate && (
            <div>
              <Undecided>days to harvest counted from sowing; F2.3 says from transplant</Undecided>
            </div>
          )}
        </>
      )}

      {error && <p style={{ color: '#b3261e' }}>{error}</p>}
      <button
        style={primaryButton}
        disabled={isLoading || !finalId || !sowingDate}
        onClick={create}
        data-testid="create-plantings"
      >
        {plantingIds.length > 1 ? `Create ${plantingIds.length} plantings` : 'Create planting'}
      </button>
      <p style={{ textAlign: 'center', color: '#2f7a4f', fontSize: 12 }}>
        Creates {taskWords.slice(0, -1).join(', ')} and {taskWords[taskWords.length - 1]} tasks
        {plantingIds.length > 1 ? ' for each planting' : ''}.
      </p>
      {plantingIds.length > 1 && (
        <Undecided>
          the {plantingIds.length} plantings are &quot;planned together&quot; (one management_plan_group); no name asked,
          each is named after its variety
        </Undecided>
      )}
    </div>
  );
}
