-- Rough stand-in for LF-5562, for the throwaway prototype database pg-litefarm-proto only.
-- One farm_crop per (farm, crop) from crop_variety, with the crop-level values of the variety with the
-- most plans. Hidden row: the variety named exactly like the crop (or empty), the one with the most
-- plans; otherwise a new hidden row. No placeholder or translated-name rule, no merging of duplicates.
BEGIN;

WITH plan_counts AS (
  SELECT cv.*, count(mp.management_plan_id) AS plans
  FROM crop_variety cv
  LEFT JOIN management_plan mp ON mp.crop_variety_id = cv.crop_variety_id AND NOT mp.deleted
  WHERE NOT cv.deleted AND cv.farm_id IS NOT NULL
  GROUP BY cv.crop_variety_id
),
ranked AS (
  SELECT *, row_number() OVER (PARTITION BY farm_id, crop_id ORDER BY plans DESC, created_at) AS rn
  FROM plan_counts
)
INSERT INTO farm_crop (farm_id, crop_id, lifecycle, can_be_cover_crop, days_to_harvest,
                       created_by_user_id, updated_by_user_id)
SELECT r.farm_id, r.crop_id, r.lifecycle, coalesce(r.can_be_cover_crop, false), r.harvest_days,
       '1', '1'
FROM ranked r
WHERE r.rn = 1
  AND NOT EXISTS (SELECT 1 FROM farm_crop fc WHERE fc.farm_id = r.farm_id AND fc.crop_id = r.crop_id AND NOT fc.deleted);

WITH candidates AS (
  SELECT cv.crop_variety_id, cv.farm_id, cv.crop_id,
         row_number() OVER (PARTITION BY cv.farm_id, cv.crop_id ORDER BY count(mp.management_plan_id) DESC, cv.created_at) AS rn
  FROM crop_variety cv
  JOIN crop c ON c.crop_id = cv.crop_id
  LEFT JOIN management_plan mp ON mp.crop_variety_id = cv.crop_variety_id AND NOT mp.deleted
  WHERE NOT cv.deleted
    AND (trim(coalesce(cv.crop_variety_name, '')) = '' OR lower(trim(cv.crop_variety_name)) = lower(trim(c.crop_common_name)))
    AND NOT EXISTS (SELECT 1 FROM crop_variety h WHERE h.farm_id = cv.farm_id AND h.crop_id = cv.crop_id AND h.represents_crop AND NOT h.deleted)
  GROUP BY cv.crop_variety_id
)
UPDATE crop_variety cv SET represents_crop = true
FROM candidates c
WHERE c.crop_variety_id = cv.crop_variety_id AND c.rn = 1;

INSERT INTO crop_variety (farm_id, crop_id, crop_variety_name, represents_crop, lifecycle, can_be_cover_crop,
                          harvest_days, crop_variety_photo_url,
                          created_by_user_id, updated_by_user_id, created_at, updated_at)
SELECT fc.farm_id, fc.crop_id, c.crop_common_name, true, coalesce(fc.lifecycle, 'ANNUAL'), fc.can_be_cover_crop,
       fc.days_to_harvest,
       coalesce(c.crop_photo_url, 'https://litefarm.nyc3.cdn.digitaloceanspaces.com/default_crop/v1/default.webp'),
       '1', '1', now(), now()
FROM farm_crop fc
JOIN crop c ON c.crop_id = fc.crop_id
WHERE NOT fc.deleted
  AND NOT EXISTS (SELECT 1 FROM crop_variety h WHERE h.farm_id = fc.farm_id AND h.crop_id = fc.crop_id AND h.represents_crop AND NOT h.deleted);

SELECT (SELECT count(*) FROM farm_crop WHERE NOT deleted) AS farm_crops,
       (SELECT count(*) FROM crop_variety WHERE represents_crop AND NOT deleted) AS hidden_rows,
       (SELECT count(*) FROM management_plan mp JOIN crop_variety cv USING (crop_variety_id)
         WHERE cv.represents_crop AND NOT mp.deleted) AS plans_with_no_variety,
       (SELECT count(*) FROM management_plan WHERE NOT deleted) AS plans;

COMMIT;
