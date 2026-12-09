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
import {
  FarmCropEdit,
  ProtoFarmCrop,
  useEditFarmCropMutation,
} from '../../store/api/cropPlanProtoApi';
import { SelectInput, errorText, styles, useNotInPrototype } from './common';

const CROP_GROUPS = [
  'Beverage and spice crops',
  'Cereals',
  'Fruit and nuts',
  'High starch root/tuber crops',
  'Leguminous crops',
  'Oilseed crops and oleaginous fruits',
  'Other crops',
  'Potatoes and yams',
  'Stimulant, spice and aromatic crops',
  'Sugar crops',
  'Vegetables and melons',
];

type Card = 'species' | 'group';

const CATALOGUE_NOTE = "From the LiteFarm catalogue. A catalogue crop's details can't be edited.";

export default function CropDetailsCards({ farmCrop }: { farmCrop: ProtoFarmCrop }) {
  const notInPrototype = useNotInPrototype();
  const [editFarmCrop] = useEditFarmCropMutation();
  const [open, setOpen] = useState<Card[]>([]);
  const [genus, setGenus] = useState<string | null>(null);
  const [species, setSpecies] = useState<string | null>(null);
  const [error, setError] = useState('');
  const { custom } = farmCrop;

  const send = async (crop: NonNullable<FarmCropEdit['crop']>) => {
    setError('');
    const result = await editFarmCrop({ id: farmCrop.id, crop });
    if ('error' in result) {
      setError(errorText(result.error));
    }
  };

  const toggle = (card: Card) =>
    setOpen(open.includes(card) ? open.filter((other) => other !== card) : [...open, card]);

  const head = (card: Card, title: string) => (
    <div className={styles.dcardHead}>
      <h3>{title}</h3>
      <button className={styles.link} onClick={() => toggle(card)}>
        close
      </button>
    </div>
  );

  const textField = (
    label: string,
    value: string | null,
    stored: string | null,
    setValue: (value: string) => void,
    key: 'crop_genus' | 'crop_specie',
  ) => (
    <div className={styles.field} style={{ flex: 1, minWidth: 0 }}>
      <label className={styles.lab}>{label}</label>
      {custom ? (
        <div className={styles.inp}>
          <input
            value={value ?? stored ?? ''}
            onChange={(event) => setValue(event.target.value)}
            onBlur={() => value !== null && send({ [key]: value.trim() || null })}
            style={{ fontStyle: 'italic' }}
            data-testid={`crop-${key}`}
          />
        </div>
      ) : (
        <div className={styles.v} data-testid={`crop-${key}`}>
          {stored ? <i>{stored}</i> : 'Not in the catalogue'}
        </div>
      )}
    </div>
  );

  return (
    <div className={styles.section}>
      <h2>Add details when they matter</h2>
      {open.includes('species') ? (
        <div className={styles.dcard} data-testid="card-species">
          {head('species', 'Genus and species')}
          <div style={{ display: 'flex', gap: 12 }}>
            {textField('Genus', genus, farmCrop.crop_genus, setGenus, 'crop_genus')}
            {textField('Species', species, farmCrop.crop_specie, setSpecies, 'crop_specie')}
          </div>
          {!custom && <p className={styles.help}>{CATALOGUE_NOTE}</p>}
        </div>
      ) : (
        <button
          className={styles.addrow}
          onClick={() => toggle('species')}
          data-testid="open-species"
        >
          + Genus and species
        </button>
      )}
      {open.includes('group') ? (
        <div className={styles.dcard} data-testid="card-group">
          {head('group', 'Crop group')}
          <div className={styles.field}>
            <label className={styles.lab}>Crop group</label>
            {custom ? (
              <SelectInput
                value={farmCrop.crop_group ?? ''}
                onChange={(value) => send({ crop_group: value })}
                options={CROP_GROUPS.map((group) => ({ v: group, t: group }))}
                placeholder="Pick a crop group"
                testId="crop-group"
              />
            ) : (
              <div className={styles.v} data-testid="crop-group">
                {farmCrop.crop_group || 'Not in the catalogue'}
              </div>
            )}
          </div>
          {!custom && <p className={styles.help}>{CATALOGUE_NOTE}</p>}
        </div>
      ) : (
        <button className={styles.addrow} onClick={() => toggle('group')} data-testid="open-group">
          + Crop group
        </button>
      )}
      {custom && (
        <button
          className={styles.addrow}
          onClick={() => notInPrototype('Nominate for the LiteFarm catalogue')}
        >
          + Nominate for the LiteFarm catalogue
        </button>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
    </div>
  );
}
