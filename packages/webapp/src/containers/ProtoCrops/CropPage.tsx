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

import { Link, useNavigate, useParams } from 'react-router-dom';
import Button from '../../components/Form/Button';
import { useGetFarmCropsQuery, useGetPlantingsQuery } from '../../store/api/cropPlanProtoApi';
import {
  BASE,
  Back,
  StatusTag,
  cropName,
  formatDate,
  lifecycleText,
  styles,
  useCroplandLocations,
  varietyName,
} from './common';

export default function CropPage() {
  const navigate = useNavigate();
  const { farmCropId } = useParams();
  const farm_crop_id = Number(farmCropId);
  const { data: farmCrops = [] } = useGetFarmCropsQuery();
  const farmCrop = farmCrops.find((crop) => crop.id === farm_crop_id);
  const { data: plantings = [], isLoading } = useGetPlantingsQuery(farm_crop_id);
  const { nameOf } = useCroplandLocations();

  const groups: (string | null)[] = [
    ...(farmCrop?.varieties.map((variety) => variety.id) ?? []),
    null,
  ];
  const varietyCount = farmCrop?.varieties.length ?? 0;

  return (
    <div className={styles.page}>
      <Back to={BASE}>Crops</Back>
      <h2 className={styles.title}>{cropName(farmCrop)}</h2>
      <p className={styles.subtitle}>
        {lifecycleText(farmCrop?.lifecycle ?? null)} ·{' '}
        {varietyCount ? `${varietyCount} ${varietyCount === 1 ? 'variety' : 'varieties'}` : 'no varieties'}
      </p>
      <Button
        color={plantings.length ? 'secondary-2' : 'primary'}
        fullLength
        className={styles.primary}
        onClick={() => navigate(`${BASE}/${farm_crop_id}/plan`)}
      >
        Add a planting
      </Button>

      <h3 className={styles.section}>Plantings</h3>
      {isLoading && <p className={styles.caption}>Loading…</p>}
      {!isLoading && !plantings.length && (
        <p className={styles.caption}>
          Nothing planned or growing.
          <br />
          Plan it, or log what&apos;s already in the ground.
        </p>
      )}
      {groups.map((variety_id) => {
        const inGroup = plantings.filter((planting) => planting.variety_id === variety_id);
        if (!inGroup.length) {
          return null;
        }
        return (
          <div key={variety_id ?? 'none'}>
            <div className={styles.subheading}>{varietyName(farmCrop, variety_id)}</div>
            {inGroup.map((planting) => (
              <Link
                key={planting.id}
                to={`${BASE}/planting/${planting.id}`}
                data-testid={`planting-link-${planting.id}`}
                className={styles.cardRow}
              >
                <div>
                  <div className={styles.cardTitle}>
                    {nameOf(planting.final.location_id)} · {planting.final.share_percent ?? '—'}%
                  </div>
                  <div className={styles.caption}>
                    {planting.status === 'PLANNED' ? 'Sowing' : 'Sown'} {formatDate(planting.sowing_date)} ·{' '}
                    {planting.cover_crop
                      ? `terminate ${formatDate(planting.termination_date)}`
                      : `harvest around ${formatDate(planting.harvest_date)}`}{' '}
                    · #{planting.id}
                  </div>
                </div>
                <StatusTag status={planting.status} />
              </Link>
            ))}
          </div>
        );
      })}

      <h3 className={styles.section}>Varieties</h3>
      {varietyCount ? (
        farmCrop?.varieties.map((variety) => (
          <div key={variety.id} className={styles.cardRow}>
            <div>
              <div className={styles.cardTitle}>{variety.name}</div>
              <div className={styles.caption}>
                {variety.days_to_harvest != null
                  ? `${variety.days_to_harvest} days · set on variety`
                  : `${farmCrop.days_to_harvest ?? '—'} days · from the crop`}{' '}
                · {plantings.filter((planting) => planting.variety_id === variety.id).length} plantings
              </div>
            </div>
          </div>
        ))
      ) : (
        <p className={styles.caption}>No varieties yet. Add one while planning.</p>
      )}

      <h3 className={styles.section}>About this crop</h3>
      <div className={styles.detail}>
        <div className={styles.detailLabel}>Lifecycle</div>
        <div className={styles.detailValue}>{lifecycleText(farmCrop?.lifecycle ?? null)}</div>
      </div>
      <div className={styles.detail}>
        <div className={styles.detailLabel}>Can be a cover crop</div>
        <div className={styles.detailValue}>{farmCrop?.can_be_cover_crop ? 'Yes' : 'No'}</div>
      </div>
    </div>
  );
}
