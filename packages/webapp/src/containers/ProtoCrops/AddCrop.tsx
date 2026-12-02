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
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { useDispatch } from 'react-redux';
import {
  ProtoFarmCrop,
  useAddFarmCropMutation,
  useGetFarmCropsQuery,
} from '../../store/api/cropPlanProtoApi';
import i18n from '../../locales/i18n';
import { uploadImage } from '../ImagePickerWrapper/saga';
import {
  BASE,
  Back,
  CatalogueCrop,
  transplantOffsetOf,
  ChevronRight,
  CropThumb,
  CtaBar,
  FigmaVsUx,
  FigmaLink,
  UxLink,
  Seg,
  ForDevs,
  ForUx,
  FyiForDevs,
  cropName,
  errorText,
  lifecycleText,
  photoOf,
  styles,
  useCatalogue,
  useNotInPrototype,
} from './common';

const catalogueName = (crop: CatalogueCrop) => i18n.t(`crop:${crop.crop_translation_key}`);

const onFarmStatus = (farmCrop: ProtoFarmCrop) =>
  farmCrop.counts.active > 0
    ? 'active'
    : farmCrop.counts.planned > 0
      ? 'planned'
      : 'nothing planned';

export function AddCropSearch() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const [params] = useSearchParams();
  const catalogue = useCatalogue();
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const [search, setSearch] = useState(params.get('q') ?? '');

  const term = search.trim().toLowerCase();
  const onFarm = useMemo(
    () =>
      term ? farmCrops.filter((farmCrop) => cropName(farmCrop).toLowerCase().includes(term)) : [],
    [farmCrops, term],
  );
  const matches = useMemo(() => {
    if (!term) {
      return [];
    }
    return catalogue
      .filter(
        (crop) =>
          !crop.deleted &&
          !farmCrops.some((farmCrop) => farmCrop.crop_id === crop.crop_id) &&
          catalogueName(crop).toLowerCase().includes(term),
      )
      .slice(0, 20);
  }, [catalogue, farmCrops, term]);

  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <div className={styles.head}>
        <h1>Add a crop</h1>
        <p className={styles.sub}>Pick it from the catalogue.</p>
      </div>
      <div className={styles.inp}>
        <input
          type="text"
          placeholder="Type a crop name"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          autoComplete="off"
          autoFocus
          data-testid="catalogue-search"
        />
        {search && (
          <button className={styles.clear} aria-label="Clear" onClick={() => setSearch('')}>
            ×
          </button>
        )}
      </div>
      {onFarm.length > 0 && (
        <>
          <p className={styles.grouplab}>Already on your farm</p>
          <div className={styles.rows}>
            {onFarm.map((farmCrop) => (
              <div
                key={farmCrop.id}
                className={clsx(styles.row, styles.rowOnFarm)}
                data-testid={`on-farm-${farmCrop.id}`}
              >
                <CropThumb src={photoOf(farmCrop, catalogue)} name={cropName(farmCrop)} />
                <span className={styles.main}>
                  <span className={styles.t}>{cropName(farmCrop)}</span>
                  <span className={styles.m}>
                    {farmCrop.varieties.length
                      ? `${farmCrop.varieties.map((variety) => variety.name).join(', ')} · `
                      : ''}
                    {onFarmStatus(farmCrop)}
                  </span>
                </span>
                <span className={styles.rowActions}>
                  <button
                    className={clsx(styles.btn, styles.teal, styles.md)}
                    onClick={() => navigate(`${BASE}/${farmCrop.id}/plan`)}
                  >
                    Plan ahead
                  </button>
                  <button
                    className={clsx(styles.btn, styles.teal, styles.md)}
                    onClick={() => notInPrototype('Log now (the Log form is out of scope)')}
                  >
                    Log now
                  </button>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {matches.length > 0 && (
        <>
          <p className={styles.grouplab}>From the LiteFarm catalogue</p>
          <div className={styles.rows}>
            {matches.map((crop) => (
              <button
                key={crop.crop_id}
                className={styles.row}
                onClick={() => navigate(`${BASE}/add/new?crop_id=${crop.crop_id}`)}
              >
                <CropThumb src={crop.crop_photo_url} name={catalogueName(crop)} />
                <span className={styles.main}>
                  <span className={styles.t}>{catalogueName(crop)}</span>
                  <span className={styles.m}>
                    {lifecycleText(crop.lifecycle)}
                    {crop.can_be_cover_crop ? ' · can be a cover crop' : ''} ·{' '}
                    {crop.crop_group ?? 'no group'}
                    {crop.farm_id && ' · custom crop'}
                  </span>
                </span>
                <span className={styles.go}>Add ›</span>
              </button>
            ))}
          </div>
        </>
      )}
      {term && !onFarm.length && !matches.length ? (
        <>
          <p className={styles.grouplab}>Not in the catalogue</p>
          <div className={styles.rows}>
            <button
              className={styles.row}
              onClick={() =>
                navigate(`${BASE}/add/new?custom=${encodeURIComponent(search.trim())}`)
              }
            >
              <CropThumb name={search} />
              <span className={styles.main}>
                <span className={styles.t}>{search.trim()}</span>
                <span className={styles.m}>Add it as a custom crop</span>
              </span>
              <span className={styles.go}>Add ›</span>
            </button>
          </div>
        </>
      ) : (
        <button
          className={styles.addrow}
          onClick={() => navigate(`${BASE}/add/new?custom=${encodeURIComponent(search.trim())}`)}
        >
          + Not in the catalogue? Create a custom crop
        </button>
      )}
      <ForDevs>
        The catalogue list comes from today&apos;s GET /crop/farm/:farm_id: LiteFarm&apos;s crops
        plus this farm&apos;s custom crops. None of the planned new endpoints returns the catalogue.
        So either this endpoint stays when the old /crop endpoints are removed (recommended), or a
        new catalogue endpoint is added
      </ForDevs>
    </div>
  );
}

export function NewCropForm() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const [params] = useSearchParams();
  const catalogue = useCatalogue();
  const [addFarmCrop, { isLoading }] = useAddFarmCropMutation();
  const crop_id = params.get('crop_id') ? Number(params.get('crop_id')) : null;
  const isCustom = crop_id === null;
  const catalogueCrop = catalogue.find((crop) => crop.crop_id === crop_id);

  const [name, setName] = useState(params.get('custom') ?? '');
  const [lifecycle, setLifecycle] = useState<'ANNUAL' | 'PERENNIAL' | null>(
    isCustom ? 'ANNUAL' : null,
  );
  const [days, setDays] = useState('');
  const [cover, setCover] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const dispatch = useDispatch();

  const pickPhoto = (file?: File) => {
    if (!file) {
      return;
    }
    setUploading(true);
    dispatch(
      // @ts-expect-error
      uploadImage({
        file,
        targetRoute: 'crop',
        onUploadSuccess: (url: string) => {
          setPhoto(url);
          setUploading(false);
        },
        onUploadFail: () => setUploading(false),
      }),
    );
  };

  useEffect(() => {
    if (catalogueCrop && !prefilled) {
      setName(catalogueName(catalogueCrop));
      setLifecycle(catalogueCrop.lifecycle);
      setDays(
        catalogueCrop.harvest_days
          ? String(Math.max(catalogueCrop.harvest_days - transplantOffsetOf(catalogueCrop), 0))
          : '',
      );
      setCover(catalogueCrop.can_be_cover_crop ? 'yes' : 'no');
      setPrefilled(true);
    }
  }, [catalogueCrop, prefilled]);

  const save = async () => {
    setError('');
    const values = {
      lifecycle,
      can_be_cover_crop: cover === 'yes',
      days_to_harvest: days ? Number(days) : null,
    };
    const body = isCustom
      ? { ...values, photo_override: photo, new_crop: { crop_common_name: name.trim() } }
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
    navigate(`${BASE}/${result.data.id}/start?from=new`);
  };

  return (
    <div className={styles.page}>
      <Back to={`${BASE}/add`}>Add a crop</Back>
      <div className={styles.head}>
        <h1>{catalogueCrop ? `New crop · ${catalogueName(catalogueCrop)}` : 'New crop'}</h1>
        {catalogueCrop && <p className={styles.sub}>From the LiteFarm catalogue.</p>}
      </div>
      {isCustom ? (
        <>
          <label className={clsx(styles.row, styles.rowFlat)} data-testid="custom-photo">
            <CropThumb src={photo ?? undefined} name={name || 'New crop'} />
            <span className={styles.main}>
              <span className={styles.t}>
                {uploading ? 'Uploading…' : photo ? 'Change photo' : '+ Add photo'}
              </span>
              <span className={styles.m}>Optional</span>
            </span>
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => pickPhoto(event.target.files?.[0])}
            />
          </label>
          <ForUx>
            <FigmaLink node="85809:88480">Figma&apos;s custom crop form</FigmaLink> asks no crop
            group, genus or species. Figma asks for them later, as optional details on the crop page
            (<FigmaLink node="85809:86735">S1.1</FigmaLink>,{' '}
            <FigmaLink node="85809:87864">S6.2</FigmaLink>). Today&apos;s app asks for them when the
            crop is made, and requires the crop group. Is it intended that a custom crop can be
            added without them?
          </ForUx>
          <ForDevs>
            The plans put the crop page&apos;s details cards in the follow-up release, so until then
            a custom crop can&apos;t get a crop group, genus or species at all
          </ForDevs>
        </>
      ) : (
        catalogueCrop && (
          <>
            <button
              className={clsx(styles.row, styles.rowFlat)}
              onClick={() => notInPrototype('changing the catalogue photo')}
            >
              <CropThumb src={catalogueCrop.crop_photo_url} name={catalogueName(catalogueCrop)} />
              <span className={styles.main}>
                <span className={styles.t}>{catalogueName(catalogueCrop)}</span>
                <span className={styles.m}>
                  {catalogueCrop.crop_group ?? 'no group'} ·{' '}
                  {catalogueCrop.harvest_days
                    ? `${catalogueCrop.harvest_days} days to harvest`
                    : 'no harvest estimate'}
                  , from the catalogue
                </span>
              </span>
            </button>
            <FigmaVsUx>
              <FigmaLink node="85809:88198" />: the catalogue photo, with &quot;change&quot; to pick
              your own. <UxLink />: a crop row with a thumbnail; the photo can&apos;t be changed.
              Can the farmer change a catalogue crop&apos;s photo when adding it?
            </FigmaVsUx>
          </>
        )
      )}
      <div className={styles.field}>
        <label className={styles.lab}>Crop name</label>
        <div className={styles.inp}>
          <input
            placeholder="e.g. Fonio"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </div>
      {!isCustom && (
        <>
          <ForUx>
            Is renaming a catalogue crop intended? Or is the crop name field (
            <FigmaLink node="85809:88198">Figma F1.3</FigmaLink>) there only so a custom crop can be
            named, and read-only for a catalogue crop? If renamed, the crop shows the farmer&apos;s
            name in every language, instead of a translation
          </ForUx>
          <FyiForDevs>a changed name is saved as farm_crop.name_override</FyiForDevs>
        </>
      )}
      <div className={styles.field}>
        <span className={styles.lab}>Lifecycle</span>
        <Seg
          value={lifecycle}
          options={[
            { v: 'ANNUAL', t: 'Annual' },
            { v: 'PERENNIAL', t: 'Perennial' },
          ]}
          onChange={setLifecycle}
        />
        <p className={styles.help}>
          {isCustom
            ? 'Change it if this crop lives longer than a season.'
            : 'From the catalogue. Change it if you grow it longer.'}
        </p>
      </div>
      <div className={styles.field}>
        <label className={styles.lab}>
          Days to harvest
          {lifecycle === 'PERENNIAL' && <span className={styles.opt}>Optional</span>}
        </label>
        <div className={styles.inp}>
          <input
            type="number"
            min="1"
            placeholder="e.g. 90"
            value={days}
            onChange={(event) => setDays(event.target.value)}
            data-testid="crop-days"
          />
          <span className={styles.unit}>days</span>
        </div>
        <p className={styles.help}>
          {catalogueCrop?.harvest_days
            ? 'From the catalogue. Change it if your seed says otherwise.'
            : 'From sowing, or from transplant if you transplant. A rough number is fine.'}
        </p>
      </div>
      <div className={styles.field}>
        <span className={styles.lab}>Can this be grown as a cover crop?</span>
        <Seg
          value={cover}
          options={[
            { v: 'yes', t: 'Yes' },
            { v: 'no', t: 'No' },
          ]}
          onChange={setCover}
        />
        <p className={styles.help}>
          If yes, each planting asks whether it is one. If no, plantings never ask.
        </p>
      </div>
      {error && <p className={styles.errmsg}>{error}</p>}
      <CtaBar>
        <button className={clsx(styles.btn, styles.ghost, styles.sm)} onClick={() => navigate(-1)}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.sm)}
          disabled={isLoading || !name.trim()}
          onClick={save}
        >
          Save crop
        </button>
      </CtaBar>
    </div>
  );
}

export function PlanOrLog() {
  const navigate = useNavigate();
  const notInPrototype = useNotInPrototype();
  const { farmCropId } = useParams();
  const [params] = useSearchParams();
  const fromNew = params.get('from') === 'new';
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === Number(farmCropId));
  const [choice, setChoice] = useState<'plan' | 'log'>('plan');
  const perennial = farmCrop?.lifecycle === 'PERENNIAL';
  const name = cropName(farmCrop);

  const option = (value: 'plan' | 'log', title: string, text: string) => (
    <button
      className={styles.choice}
      role="radio"
      aria-checked={choice === value}
      onClick={() => {
        setChoice(value);
        if (value === 'log') {
          notInPrototype('Log now (the Log form is out of scope)');
        }
      }}
    >
      <span className={styles.dot} />
      <span>
        <span className={styles.t}>{title}</span>
        <span className={styles.d}>{text}</span>
      </span>
    </button>
  );

  return (
    <div className={styles.page}>
      <Back to={fromNew ? BASE : `${BASE}/${farmCropId}`}>{fromNew ? 'Crops' : name}</Back>
      {fromNew && (
        <div className={styles.banner}>
          <span>
            <b>{name}</b> is on your farm now.
          </span>
        </div>
      )}
      <div className={styles.head}>
        <h1>What would you like to do?</h1>
        <p className={styles.sub}>How are you recording this {name} planting?</p>
      </div>
      <div className={styles.rows} role="radiogroup">
        {option(
          'plan',
          'Plan ahead',
          perennial ? 'New trees or plants, going in soon.' : "I'm planning to plant this soon.",
        )}
        {option(
          'log',
          'Log now',
          perennial
            ? 'Already growing here, even if they went in years ago.'
            : "It's already in the ground, or already happened.",
        )}
      </div>
      <FigmaVsUx>
        Should the fork open with Plan ahead already picked (<FigmaLink node="85809:88223" />
        ), or with nothing picked (<UxLink />
        )?
      </FigmaVsUx>
      {fromNew && (
        <div className={styles.section}>
          <button
            className={styles.link}
            style={{ alignSelf: 'flex-start' }}
            onClick={() => navigate(BASE)}
          >
            Not ready? I&apos;ll decide later
          </button>
          <p className={styles.help}>{name} stays on your farm under Crops without a plan.</p>
        </div>
      )}
      <CtaBar>
        <button className={clsx(styles.btn, styles.ghost, styles.sm)} onClick={() => navigate(-1)}>
          Cancel
        </button>
        <button
          className={clsx(styles.btn, styles.primary, styles.sm)}
          disabled={choice === 'log'}
          onClick={() => navigate(`${BASE}/${farmCropId}/plan`)}
        >
          Continue <ChevronRight />
        </button>
      </CtaBar>
    </div>
  );
}
