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

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Button from '../../components/Form/Button';
import { useAddFarmCropMutation, useGetFarmCropsQuery } from '../../store/api/cropPlanProtoApi';
import i18n from '../../locales/i18n';
import {
  BASE,
  Back,
  CatalogueCrop,
  CropPhoto,
  CropThumb,
  Undecided,
  cropName,
  errorText,
  lifecycleText,
  styles,
  useCatalogue,
} from './common';

const catalogueName = (crop: CatalogueCrop) => i18n.t(`crop:${crop.crop_translation_key}`);

export function AddCropSearch() {
  const navigate = useNavigate();
  const catalogue = useCatalogue();
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const [search, setSearch] = useState('');

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return [];
    }
    return catalogue
      .filter((crop) => !crop.deleted && catalogueName(crop).toLowerCase().includes(term))
      .slice(0, 20);
  }, [catalogue, search]);

  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <h2 className={styles.title}>Add a crop</h2>
      <p className={styles.subtitle}>Pick it from the catalogue.</p>
      <input
        className={styles.input}
        placeholder="Search the catalogue"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        autoFocus
      />
      {matches.length > 0 && (
        <p className={styles.caption} style={{ margin: '20px 0 8px' }}>
          From the LiteFarm catalogue
        </p>
      )}
      {matches.map((crop) => {
        const onFarm = farmCrops.find((farmCrop) => farmCrop.crop_id === crop.crop_id);
        return (
          <div key={crop.crop_id} className={styles.cardRow}>
            <div className={styles.rowMain}>
              <CropThumb src={crop.crop_photo_url} name={catalogueName(crop)} />
              <div>
                <div className={styles.cardTitle}>{catalogueName(crop)}</div>
                <div className={styles.caption}>
                  {lifecycleText(crop.lifecycle)} · {crop.crop_group ?? 'no group'}
                  {crop.farm_id && ' · custom crop'}
                </div>
              </div>
            </div>
            {onFarm ? (
              <Link to={`${BASE}/${onFarm.id}`} className={styles.smallLink}>
                Already on your farm ›
              </Link>
            ) : (
              <a
                href="#"
                className={styles.smallLink}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(`${BASE}/add/new?crop_id=${crop.crop_id}`);
                }}
              >
                Add ›
              </a>
            )}
          </div>
        );
      })}
      {search.trim() && matches.length === 0 ? (
        <>
          <p className={styles.caption} style={{ margin: '20px 0 8px' }}>
            Not in the catalogue
          </p>
          <div className={styles.cardRow}>
            <div className={styles.rowMain}>
              <CropThumb name={search} />
              <div>
                <div className={styles.cardTitle}>{search.trim()}</div>
                <div className={styles.caption}>Add it as a custom crop</div>
              </div>
            </div>
            <Link
              to={`${BASE}/add/new?custom=${encodeURIComponent(search.trim())}`}
              className={styles.smallLink}
            >
              Add ›
            </Link>
          </div>
        </>
      ) : (
        <>
          <p style={{ marginTop: 24, marginBottom: 0 }}>Not in the catalogue?</p>
          <Link
            to={`${BASE}/add/new?custom=${encodeURIComponent(search.trim())}`}
            className={styles.link}
            style={{ fontWeight: 600, fontSize: 16 }}
          >
            + Create a custom crop
          </Link>
        </>
      )}
      <div style={{ marginTop: 16 }}>
        <Undecided>
          catalogue = today&apos;s GET /crop/farm/:farm_id; &quot;already on your farm&quot; = same crop_id as a
          farm crop
        </Undecided>
      </div>
    </div>
  );
}

export function NewCropForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const catalogue = useCatalogue();
  const [addFarmCrop, { isLoading }] = useAddFarmCropMutation();
  const crop_id = params.get('crop_id') ? Number(params.get('crop_id')) : null;
  const isCustom = crop_id === null;
  const catalogueCrop = catalogue.find((crop) => crop.crop_id === crop_id);

  const [name, setName] = useState(params.get('custom') ?? '');
  const [lifecycle, setLifecycle] = useState<'ANNUAL' | 'PERENNIAL' | null>(null);
  const [days, setDays] = useState('');
  const [cover, setCover] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [prefilled, setPrefilled] = useState(false);

  useEffect(() => {
    if (catalogueCrop && !prefilled) {
      setName(catalogueName(catalogueCrop));
      setLifecycle(catalogueCrop.lifecycle);
      setDays(catalogueCrop.harvest_days ? String(catalogueCrop.harvest_days) : '');
      setCover(Boolean(catalogueCrop.can_be_cover_crop));
      setPrefilled(true);
    }
  }, [catalogueCrop, prefilled]);

  const save = async () => {
    setError('');
    const values = {
      lifecycle,
      can_be_cover_crop: Boolean(cover),
      days_to_harvest: days ? Number(days) : null,
    };
    const body = isCustom
      ? { ...values, new_crop: { crop_common_name: name.trim() } }
      : {
          ...values,
          crop_id: crop_id as number,
          name_override:
            catalogueCrop && name.trim() !== catalogueName(catalogueCrop) ? name.trim() : null,
        };
    const result = await addFarmCrop(body);
    if ('error' in result) {
      setError(errorText(result.error));
      return;
    }
    navigate(`${BASE}/${result.data.id}/start`);
  };

  const choice = (selected: boolean) => (selected ? styles.choiceOn : styles.choice);

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/add`}>Crops</Back>
      <h2 className={styles.title}>New crop{catalogueCrop ? ` · ${catalogueName(catalogueCrop)}` : ''}</h2>
      <p className={styles.subtitle}>{isCustom ? 'A custom crop.' : 'From the LiteFarm catalogue.'}</p>
      {isCustom ? (
        <Undecided>custom crop: same fields as a catalogue crop; no crop group, genus or species asked</Undecided>
      ) : (
        <div className={styles.center}>
          <CropPhoto src={catalogueCrop?.crop_photo_url} className={styles.circlePhoto} />
          <span className={styles.caption}>Catalogue photo</span>
        </div>
      )}
      <label className={styles.label}>Crop name</label>
      <input className={styles.input} value={name} onChange={(event) => setName(event.target.value)} />
      {!isCustom && (
        <Undecided>a changed name is saved as name_override; the catalogue crop stays the same</Undecided>
      )}
      <label className={styles.label}>Lifecycle</label>
      <div className={styles.choices}>
        <button className={choice(lifecycle === 'ANNUAL')} onClick={() => setLifecycle('ANNUAL')}>
          Annual
        </button>
        <button className={choice(lifecycle === 'PERENNIAL')} onClick={() => setLifecycle('PERENNIAL')}>
          Perennial
        </button>
      </div>
      {!isCustom && (
        <p className={styles.hint}>
          {lifecycleText(catalogueCrop?.lifecycle ?? null)}, from the catalogue. Change it if you grow it longer.
        </p>
      )}
      <label className={styles.label}>Days to harvest</label>
      <input
        className={styles.input}
        type="number"
        value={days}
        onChange={(event) => setDays(event.target.value)}
        placeholder="days"
      />
      {!isCustom && <p className={styles.hint}>From the catalogue. Change it if your seed says otherwise.</p>}
      <label className={styles.label}>Can this be grown as a cover crop?</label>
      <div className={styles.choices}>
        <button className={choice(cover === true)} onClick={() => setCover(true)}>
          Yes
        </button>
        <button className={choice(cover === false)} onClick={() => setCover(false)}>
          No
        </button>
      </div>
      <p className={styles.hint}>If yes, each planting asks whether it is one. If no, plantings never ask.</p>
      <hr className={styles.divider} />
      {error && <p className={styles.error}>{error}</p>}
      <Button color="primary" fullLength disabled={isLoading || !name.trim()} onClick={save}>
        Save crop
      </Button>
    </div>
  );
}

export function PlanOrLog() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === Number(farmCropId));
  const [choice, setChoice] = useState<'plan' | 'log'>('plan');

  const option = (value: 'plan' | 'log', title: string, text: string) => (
    <div onClick={() => setChoice(value)} className={choice === value ? styles.optionOn : styles.option}>
      <div>
        <div className={styles.optionTitle}>{title}</div>
        <div className={styles.optionText}>{text}</div>
      </div>
      <span className={choice === value ? styles.radioDotOn : styles.radioDot} />
    </div>
  );

  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <h2 className={styles.title}>What would you like to do?</h2>
      <p className={styles.subtitle}>How are you recording this {cropName(farmCrop)} planting?</p>
      {option('plan', 'Plan ahead', "I'm planning to plant this soon.")}
      {option('log', 'Log now', "It's already in the ground, or already happened.")}
      {choice === 'log' && <p className={styles.error}>Log now is not in the prototype.</p>}
      <Button
        color="primary"
        fullLength
        className={styles.primary}
        disabled={choice === 'log'}
        onClick={() => navigate(`${BASE}/${farmCropId}/plan`)}
      >
        Continue
      </Button>
      <div style={{ marginTop: 24, paddingLeft: 8 }}>
        <Link to={BASE} style={{ color: 'inherit', fontWeight: 600, textDecoration: 'none' }}>
          Not ready? I&apos;ll decide later
        </Link>
        <div className={styles.caption}>The crop is saved without a plan.</div>
      </div>
    </div>
  );
}
