const API = 'http://localhost:5002';
const EMAIL = process.env.LF_EMAIL ?? 'kathyavini@gmail.com';
const PASSWORD = process.env.LF_PASSWORD ?? 'Pass123!';

let headers = { 'Content-Type': 'application/json' };
let failures = 0;

const call = async (label, method, path, body, { expect = [200, 201], quiet = false } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  const ok = expect.includes(res.status);
  if (!ok) {
    failures += 1;
  }
  console.log(`\n${ok ? 'OK ' : 'FAIL'} ${res.status} ${method} ${path}  (${label})`);
  if (body) {
    console.log('  request:', JSON.stringify(body));
  }
  if (!quiet) {
    console.log('  response:', JSON.stringify(json, null, 2).split('\n').join('\n  '));
  }
  return json;
};

const today = new Date().toISOString().split('T')[0];
const addDays = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split('T')[0];
};

const login = await call(
  'login',
  'POST',
  '/login',
  { user: { email: EMAIL, password: PASSWORD }, screenSize: { screen_width: 1, screen_height: 1 } },
  { quiet: true },
);
const user_id = login.user.user_id;
headers = { ...headers, Authorization: `Bearer ${login.id_token}`, user_id };

const userFarms = await call('farms', 'GET', `/user_farm/user/${user_id}`, null, { quiet: true });
const FARM_ID = process.env.LF_FARM_ID ?? '5951cf9c-ebbd-11ed-a17e-acde48001122';
const farm = userFarms.find((userFarm) => userFarm.farm_id === FARM_ID);
const farm_id = farm.farm_id;
headers = { ...headers, farm_id };
console.log(`\nfarm: ${farm.farm_name} (${farm_id})`);

const locations = await call('locations', 'GET', `/location/farm/${farm_id}`, null, { quiet: true });
const cropland = locations.filter((location) =>
  ['field', 'garden', 'greenhouse', 'bed', 'buffer_zone'].some((type) => location[type]),
);
const pick = (type) => locations.find((location) => location[type]) ?? cropland[0];
const field = pick('field');
const garden = pick('garden');
const greenhouse = pick('greenhouse');
console.log(`locations: field=${field.name}, garden=${garden.name}, greenhouse=${greenhouse.name}`);

const before = await call('S0.1 crops landing', 'GET', '/farm_crop', null, { quiet: true });
console.log(`  ${before.length} farm crops; first:`, JSON.stringify(before[0]));

const catalogue = await call('F1.2 catalogue', 'GET', `/crop/farm/${farm_id}`, null, { quiet: true });
const grown = new Set(before.map((farmCrop) => farmCrop.crop_id));
const free = catalogue.filter((crop) => !crop.farm_id && !grown.has(crop.crop_id) && !crop.deleted);
const vegetable = free.find((crop) => !crop.can_be_cover_crop && crop.lifecycle === 'ANNUAL' && crop.harvest_days);
const coverCrop = free.find((crop) => crop.can_be_cover_crop && crop.crop_id !== vegetable.crop_id);

const added = await call('F1.2 add catalogue crop', 'POST', '/farm_crop', { crop_id: vegetable.crop_id });
await call('F1.2 add same crop again (refused)', 'POST', '/farm_crop', { crop_id: vegetable.crop_id }, { expect: [409] });

const customName = `Proto fonio ${Date.now()}`;
const custom = await call('F1.3 new custom crop', 'POST', '/farm_crop', {
  new_crop: { crop_common_name: customName, crop_group: 'Cereals' },
  lifecycle: 'ANNUAL',
  days_to_harvest: 90,
  can_be_cover_crop: true,
});
await call(
  'F1.3 same custom crop again (refused)',
  'POST',
  '/farm_crop',
  { new_crop: { crop_common_name: customName } },
  { expect: [409] },
);

const early = await call('S2.1 + Add variety', 'POST', `/farm_crop/${added.id}/variety`, {
  name: 'Proto Early',
  days_to_harvest: 60,
});
const late = await call('S2.1 + Add variety', 'POST', `/farm_crop/${added.id}/variety`, {
  name: 'Proto Late',
});

const plantings = await call('F2.5 create 3 plantings (seed -> transplant, one override)', 'POST', '/planting', {
  farm_crop_id: added.id,
  variety_ids: [early.id, late.id, null],
  starting_from: 'SEED_TRANSPLANT',
  sowing_date: today,
  transplant_date: addDays(30),
  harvest_date: null,
  nursery: { location_id: greenhouse.location_id },
  final: { location_id: field.location_id },
  final_overrides: [{ variety_id: null, location_id: garden.location_id }],
});

await call('S2.1 create with no variety picked at all (refused)', 'POST', '/planting', {
  farm_crop_id: added.id,
  variety_ids: [],
  starting_from: 'DIRECT_SEED',
  sowing_date: today,
  final: { location_id: field.location_id },
}, { expect: [400] });

const [coverPlanting] = await call('S2.8 cover crop planting, direct seed', 'POST', '/planting', {
  farm_crop_id: custom.id,
  variety_ids: [null],
  starting_from: 'DIRECT_SEED',
  cover_crop: true,
  sowing_date: today,
  termination_date: addDays(60),
  final: { location_id: field.location_id, share_percent: 40 },
});

await call('S0.1 crops landing after', 'GET', '/farm_crop', null, { quiet: true }).then((farmCrops) =>
  console.log('  ', JSON.stringify(farmCrops.find((farmCrop) => farmCrop.id === added.id))),
);
await call('S2/S3 plantings of the crop', 'GET', `/planting?farm_crop_id=${added.id}`, null, { quiet: true }).then(
  (list) => console.log(`  ${list.length} plantings, statuses ${list.map((planting) => planting.status)}`),
);

const first = plantings[0];
const taskOf = (planting, type) => planting.tasks.find((task) => task.type === type);

await call('S3.1 Mark as planted', 'PATCH', `/task/complete/plant_task/${taskOf(first, 'PLANT_TASK').task_id}`, {
  complete_date: today,
});
await call('S3.4c Mark as transplanted', 'PATCH', `/task/complete/transplant_task/${taskOf(first, 'TRANSPLANT_TASK').task_id}`, {
  complete_date: today,
});
await call('S3.4b Log a harvest, last of the season', 'PATCH', `/task/complete/harvest_task/${taskOf(first, 'HARVEST_TASK').task_id}`, {
  task: { complete_date: today },
  harvest_uses: [],
  last_harvest: true,
});
const harvested = await call('S3.1 planting page after last harvest', 'GET', `/planting/${first.id}`);
if (harvested.status !== 'HARVESTED') {
  failures += 1;
  console.log('FAIL expected HARVESTED');
}

await call('Termination ends the cover crop', 'PATCH', `/task/complete/field_work_task/${taskOf(coverPlanting, 'TERMINATION_TASK').task_id}`, {
  complete_date: today,
});
const terminated = await call('cover crop planting after termination', 'GET', `/planting/${coverPlanting.id}`, null, { quiet: true });
console.log(`  cover crop status: ${terminated.status}`);
if (terminated.status !== 'HARVESTED') {
  failures += 1;
  console.log('FAIL expected HARVESTED');
}

const abandoned = await call('S3.5 Abandon', 'PATCH', `/planting/${plantings[1].id}/abandon`, {
  abandon_date: today,
  abandon_reason: 'FLOODED',
});
if (abandoned.status !== 'ABANDONED') {
  failures += 1;
  console.log('FAIL expected ABANDONED');
}

const forbidden = ['crop_variety_id', 'represents_crop', 'management_plan_id', 'planting_management_plan_id', 'crop_management_plan'];
const newShapes = JSON.stringify([
  await call('review rule: farm crops', 'GET', '/farm_crop', null, { quiet: true }),
  await call('review rule: plantings', 'GET', `/planting?farm_crop_id=${added.id}`, null, { quiet: true }),
]);
const leaks = forbidden.filter((name) => newShapes.includes(`"${name}"`));
console.log(`\nreview rule: ${leaks.length ? `FAIL leaks ${leaks}` : 'OK, no old names in the new responses'}`);
failures += leaks.length;

console.log(`\n${failures ? `${failures} FAILURES` : 'ALL PASSED'}`);
process.exit(failures ? 1 : 0);
