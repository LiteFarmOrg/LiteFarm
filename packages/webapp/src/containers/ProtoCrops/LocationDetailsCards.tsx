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
  useGetLocationDetailsQuery,
  useSetLocationDetailsMutation,
} from '../../store/api/cropPlanProtoApi';
import { FigmaLink, ForDevs, ForUx, Seg, SelectInput, errorText, styles } from './common';

const SOIL_TEXTURES = [
  { v: 'sand', t: 'Sand' },
  { v: 'loamySand', t: 'Loamy sand' },
  { v: 'sandyLoam', t: 'Sandy loam' },
  { v: 'loam', t: 'Loam' },
  { v: 'siltLoam', t: 'Silt loam' },
  { v: 'silt', t: 'Silt' },
  { v: 'sandyClayLoam', t: 'Sandy clay loam' },
  { v: 'clayLoam', t: 'Clay loam' },
  { v: 'siltyClayLoam', t: 'Silty clay loam' },
  { v: 'sandyClay', t: 'Sandy clay' },
  { v: 'siltyClay', t: 'Silty clay' },
  { v: 'clay', t: 'Clay' },
];

const IRRIGATION_TEXT: Record<string, string> = {
  CHANNEL: 'Channel',
  DRIP: 'Drip',
  FLOOD: 'Flood',
  HAND_WATERING: 'Hand watering',
  PIVOT: 'Pivot',
  SPRINKLER: 'Sprinkler',
  SUB_SURFACE: 'Sub-surface',
};

const ORGANIC = [
  { v: 'Organic', t: 'Organic' },
  { v: 'Non-Organic', t: 'Non-organic' },
  { v: 'Transitional', t: 'Transitioning' },
] as const;

type Card = 'soil' | 'notes';

export default function LocationDetailsCards({ locationId }: { locationId: string }) {
  const { data: details } = useGetLocationDetailsQuery(locationId);
  const [save] = useSetLocationDetailsMutation();
  const [open, setOpen] = useState<Card[]>([]);
  const [texture, setTexture] = useState('');
  const [notes, setNotes] = useState<string | null>(null);
  const [error, setError] = useState('');

  const send = async (body: {
    organic_status?: string;
    notes?: string | null;
    irrigation_type_id?: number | null;
  }) => {
    setError('');
    const result = await save({ location_id: locationId, ...body });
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

  return (
    <div className={styles.section}>
      <h2>Add details when they matter</h2>
      {open.includes('soil') ? (
        <div className={styles.dcard} data-testid="card-soil">
          {head('soil', 'Soil and irrigation')}
          <div className={styles.field}>
            <label className={styles.lab}>Soil texture</label>
            <SelectInput
              value={texture}
              onChange={setTexture}
              options={SOIL_TEXTURES}
              placeholder="Pick a soil texture"
              testId="soil-texture"
            />
          </div>
          <ForDevs>
            Where is a location&apos;s soil texture stored? Nothing in LiteFarm stores one: only the
            old soil task records a texture, so this choice is not saved
          </ForDevs>
          <div className={styles.field}>
            <label className={styles.lab}>Default irrigation</label>
            <SelectInput
              value={details?.irrigation_type_id ? String(details.irrigation_type_id) : ''}
              onChange={(value) => send({ irrigation_type_id: Number(value) })}
              options={(details?.irrigation_types ?? []).map((type) => ({
                v: String(type.id),
                t: type.custom ? type.name : (IRRIGATION_TEXT[type.name] ?? type.name),
              }))}
              placeholder="Pick an irrigation type"
              testId="default-irrigation"
            />
          </div>
          {details?.has_organic_status && (
            <>
              <div className={styles.field}>
                <label className={styles.lab}>Organic status</label>
                <Seg
                  value={details.organic_status}
                  options={[...ORGANIC]}
                  onChange={(value) => send({ organic_status: value })}
                />
              </div>
              <ForUx>
                Does Transitioning ask when the transition started, as today&apos;s location form
                does?
              </ForUx>
            </>
          )}
        </div>
      ) : (
        <button className={styles.addrow} onClick={() => toggle('soil')} data-testid="open-soil">
          + Soil and irrigation
        </button>
      )}
      {open.includes('notes') ? (
        <div className={styles.dcard} data-testid="card-notes">
          {head('notes', 'Notes')}
          <div className={styles.field}>
            <label className={styles.lab}>Notes</label>
            <textarea
              className={styles.textarea}
              value={notes ?? details?.notes ?? ''}
              onChange={(event) => setNotes(event.target.value)}
              onBlur={() => notes !== null && send({ notes: notes || null })}
              data-testid="location-notes"
            />
          </div>
        </div>
      ) : (
        <button className={styles.addrow} onClick={() => toggle('notes')} data-testid="open-notes">
          + Notes
        </button>
      )}
      {open.length > 0 && (
        <ForUx>
          Do these cards save as soon as a field changes?{' '}
          <FigmaLink node="85809:88084">S6.4</FigmaLink> draws no Save button
        </ForUx>
      )}
      {error && <p className={styles.errmsg}>{error}</p>}
    </div>
  );
}
