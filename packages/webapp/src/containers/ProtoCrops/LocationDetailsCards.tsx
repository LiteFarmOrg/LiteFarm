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

import { useRef, useState } from 'react';
import { useSetLocationDetailsMutation } from '../../store/api/cropPlanProtoApi';
import { useLocationDetails } from './farmReads';
import { useIsOffline } from '../hooks/useOfflineDetector/useIsOffline';
import {
  DateInput,
  ForDevs,
  ForUx,
  OnlineOnly,
  Seg,
  SelectInput,
  errorText,
  formatShort,
  styles,
} from './common';
import { SaveRow } from './PlantingDetailsCards';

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

type Body = {
  organic_status?: string;
  transition_date?: string;
  notes?: string | null;
  irrigation_type_id?: number | null;
};

export default function LocationDetailsCards({ locationId }: { locationId: string }) {
  const { data: details } = useLocationDetails(locationId);
  const offline = useIsOffline();
  const [save, { isLoading: saving }] = useSetLocationDetailsMutation();
  const [open, setOpen] = useState<Card[]>([]);
  const [error, setError] = useState('');
  const pending = useRef<Partial<Record<Card, Body>>>({});
  const [, setVersion] = useState(0);

  const send = async (body: Body) => {
    setError('');
    const result = await save({ location_id: locationId, ...body });
    if ('error' in result) {
      setError(errorText(result.error));
      return false;
    }
    return true;
  };

  const stage = (card: Card, body: Body) => {
    pending.current = { ...pending.current, [card]: { ...pending.current[card], ...body } };
    setVersion((version) => version + 1);
  };

  const saveCard = async (card: Card) => {
    const body = pending.current[card];
    if (body && (await send(body))) {
      pending.current = { ...pending.current, [card]: undefined };
      setVersion((version) => version + 1);
    }
  };

  const toggle = (card: Card) => {
    pending.current = { ...pending.current, [card]: undefined };
    setOpen(open.includes(card) ? open.filter((other) => other !== card) : [...open, card]);
  };

  const irrigationId = pending.current.soil?.irrigation_type_id ?? details?.irrigation_type_id;
  const notes =
    pending.current.notes && 'notes' in pending.current.notes
      ? pending.current.notes.notes
      : details?.notes;

  const head = (card: Card, title: string) => (
    <div className={styles.dcardHead}>
      <h3>{title}</h3>
      <button className={styles.link} onClick={() => toggle(card)}>
        close
      </button>
    </div>
  );

  return (
    <>
      {details?.has_organic_status && (
        <div className={styles.section}>
          <h2>Organic status</h2>
          <Seg
            value={details.organic_status}
            options={[...ORGANIC]}
            disabled={offline}
            onChange={(value) =>
              send(
                value === 'Transitional'
                  ? {
                      organic_status: value,
                      transition_date:
                        details.transition_date?.slice(0, 10) ??
                        new Date().toISOString().split('T')[0],
                    }
                  : { organic_status: value },
              )
            }
          />
          {details.organic_status === 'Transitional' && (
            <div className={styles.field}>
              <label className={styles.lab}>Eligible transition date</label>
              {offline ? (
                <div className={styles.v}>{formatShort(details.transition_date)}</div>
              ) : (
                <DateInput
                  value={details.transition_date?.slice(0, 10) ?? ''}
                  onChange={(value) => value && send({ transition_date: value })}
                  testId="transition-date"
                />
              )}
            </div>
          )}
        </div>
      )}
      <OnlineOnly>
        <div className={styles.section}>
          <h2>Add details when they matter</h2>
          {open.includes('soil') ? (
            <div className={styles.dcard} data-testid="card-soil">
              {head('soil', 'Soil and irrigation')}
              <div className={styles.field}>
                <label className={styles.lab}>Default irrigation</label>
                <SelectInput
                  value={irrigationId ? String(irrigationId) : ''}
                  onChange={(value) => stage('soil', { irrigation_type_id: Number(value) })}
                  options={(details?.irrigation_types ?? []).map((type) => ({
                    v: String(type.id),
                    t: type.custom ? type.name : (IRRIGATION_TEXT[type.name] ?? type.name),
                  }))}
                  placeholder="Pick an irrigation type"
                  testId="default-irrigation"
                />
              </div>
              <SaveRow onSave={() => saveCard('soil')} disabled={saving} testId="save-soil" />
            </div>
          ) : (
            <button
              className={styles.addrow}
              onClick={() => toggle('soil')}
              data-testid="open-soil"
            >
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
                  value={notes ?? ''}
                  onChange={(event) => stage('notes', { notes: event.target.value || null })}
                  data-testid="location-notes"
                />
              </div>
              <SaveRow onSave={() => saveCard('notes')} disabled={saving} testId="save-notes" />
            </div>
          ) : (
            <button
              className={styles.addrow}
              onClick={() => toggle('notes')}
              data-testid="open-notes"
            >
              + Notes
            </button>
          )}
          {open.length > 0 && (
            <ForUx>
              Each card saves only when Save is tapped, and close drops unsaved changes. Is this
              correct? Does it need a Cancel button too?
            </ForUx>
          )}
          {error && <p className={styles.errmsg}>{error}</p>}
        </div>
      </OnlineOnly>
      {offline && (
        <ForDevs>
          Offline, the details cards are hidden with the other edit controls, so the soil,
          irrigation and notes saved here can&apos;t be read. Should they show read-only offline?
        </ForDevs>
      )}
    </>
  );
}
