export interface SampleDatasetSpec {
  id: string;
  title: string;
  fileName: string;
  subtitle: string;
  csvGenerator: () => string;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function generateSaasChurnCsv(): string {
  const rand = seededRandom(4201);
  const plans = ['Starter', 'Growth', 'Business', 'Enterprise'];
  const regions = ['North America', 'EMEA', 'APAC', 'LATAM'];
  const channels = ['Organic Search', 'Partner Referral', 'Outbound Sales', 'Product-Led'];
  const headers = [
    'account_id',
    'signup_date',
    'plan_tier',
    'region',
    'acquisition_channel',
    'tenure_months',
    'monthly_recurring_revenue',
    'active_seats',
    'weekly_login_days',
    'support_tickets_90d',
    'nps_score',
    'autopay_enabled',
    'churned',
  ];

  const rows: string[] = [headers.join(',')];
  for (let i = 1; i <= 240; i++) {
    const accountId = `ACC-${String(10000 + i)}`;
    const plan = plans[Math.floor(rand() * plans.length)];
    const region = regions[Math.floor(rand() * regions.length)];
    const channel = channels[Math.floor(rand() * channels.length)];
    const tenure = Math.max(1, Math.round(rand() * 42));
    const baseMrr = plan === 'Starter' ? 49 : plan === 'Growth' ? 199 : plan === 'Business' ? 599 : 1850;
    const mrr = Number((baseMrr * (0.85 + rand() * 0.45)).toFixed(2));
    const seats = plan === 'Starter' ? Math.ceil(rand() * 4) : plan === 'Growth' ? Math.ceil(rand() * 15) : Math.ceil(rand() * 65);
    const loginDays = Math.min(7, Math.max(0, Math.round(rand() * 7)));
    const tickets = Math.floor(Math.pow(rand(), 2) * 14);
    const npsMissing = rand() < 0.18;
    const nps = npsMissing ? '' : String(Math.min(10, Math.max(0, Math.round(6 + rand() * 4 - tickets * 0.35))));
    const autopay = rand() > 0.22 ? 'true' : 'false';

    const year = 2023 + Math.floor(rand() * 3);
    const month = String(1 + Math.floor(rand() * 12)).padStart(2, '0');
    const day = String(1 + Math.floor(rand() * 28)).padStart(2, '0');
    const signupDate = `${year}-${month}-${day}`;

    // Churn signal driven by low login frequency, high tickets, short tenure, no autopay
    const churnScore =
      (loginDays <= 1 ? 0.35 : 0) +
      (tickets >= 6 ? 0.3 : 0) +
      (tenure <= 4 ? 0.2 : 0) +
      (autopay === 'false' ? 0.15 : 0) +
      rand() * 0.25;
    const churned = churnScore > 0.62 ? '1' : '0';

    const mrrField = rand() < 0.04 ? '' : String(mrr);
    rows.push(
      [
        accountId,
        signupDate,
        plan,
        region,
        channel,
        tenure,
        mrrField,
        seats,
        loginDays,
        tickets,
        nps,
        autopay,
        churned,
      ].join(','),
    );
  }
  return rows.join('\n');
}

function generateRetailDemandCsv(): string {
  const rand = seededRandom(8192);
  const storeTypes = ['Urban Flagship', 'Suburban Mall', 'Outlet'];
  const categories = ['Footwear', 'Outerwear', 'Accessories'];
  const headers = [
    'date',
    'store_id',
    'store_format',
    'product_category',
    'unit_price',
    'discount_pct',
    'promo_campaign',
    'avg_temp_c',
    'foot_traffic_index',
    'units_sold',
    'gross_revenue',
  ];

  const rows: string[] = [headers.join(',')];
  const start = new Date('2025-01-05T00:00:00Z');
  for (let w = 0; w < 64; w++) {
    const d = new Date(start.getTime() + w * 7 * 86400000);
    const dateStr = d.toISOString().slice(0, 10);
    const seasonalWave = Math.sin((w / 52) * 2 * Math.PI);
    const tempC = Number((15 + 11 * seasonalWave + (rand() - 0.5) * 3).toFixed(1));

    for (let s = 1; s <= 3; s++) {
      const storeId = `STR-0${s}`;
      const storeFormat = storeTypes[s - 1];
      const cat = categories[(w + s) % categories.length];
      const unitPrice = cat === 'Outerwear' ? 145 : cat === 'Footwear' ? 98 : 42;
      const promo = rand() < 0.28;
      const discountPct = promo ? Number((10 + rand() * 25).toFixed(1)) : 0;
      const traffic = Number((100 + seasonalWave * 22 + (promo ? 24 : 0) + (rand() - 0.5) * 14).toFixed(1));
      const baseUnits = cat === 'Accessories' ? 180 : cat === 'Footwear' ? 110 : 75;
      const units = Math.max(
        12,
        Math.round(baseUnits * (traffic / 100) * (1 + discountPct / 95) + (rand() - 0.5) * 18),
      );
      const rev = Number((units * unitPrice * (1 - discountPct / 100)).toFixed(2));
      const trafficField = rand() < 0.05 ? '' : String(traffic);

      rows.push(
        [
          dateStr,
          storeId,
          storeFormat,
          cat,
          unitPrice,
          discountPct,
          promo ? 'Yes' : 'No',
          tempC,
          trafficField,
          units,
          rev,
        ].join(','),
      );
    }
  }
  return rows.join('\n');
}

function generateHospitalOperationsCsv(): string {
  const rand = seededRandom(5519);
  const departments = ['Cardiology', 'Orthopedics', 'General Medicine', 'Neurology', 'Pulmonology'];
  const admissionSources = ['Emergency', 'Elective Referral', 'Transfer'];
  const insurance = ['Commercial', 'Public Payer', 'Self-Pay'];
  const headers = [
    'encounter_uid',
    'department',
    'admission_source',
    'payer_type',
    'patient_age',
    'comorbidity_index',
    'prior_visits_12m',
    'lab_panel_count',
    'length_of_stay_days',
    'total_billed_usd',
    'discharge_note_summary',
  ];

  const noteTemplates = [
    'Routine post-procedure recovery with outpatient follow-up scheduled',
    'Acute symptom stabilization required extended telemetry monitoring and medication adjustment',
    'Uncomplicated inpatient stay with physical therapy clearance prior to home discharge',
    'Multi-disciplinary consult completed for chronic condition flare management',
  ];

  const rows: string[] = [headers.join(',')];
  for (let i = 1; i <= 180; i++) {
    const uid = `ENC-${70000 + i}`;
    const dept = departments[Math.floor(rand() * departments.length)];
    const source = admissionSources[Math.floor(rand() * admissionSources.length)];
    const payer = insurance[Math.floor(rand() * insurance.length)];
    const age = Math.min(92, Math.max(19, Math.round(32 + rand() * 56)));
    const comorbidity = Math.floor(Math.pow(rand(), 1.6) * 7);
    const priorVisits = Math.floor(Math.pow(rand(), 2) * 8);
    const labs = Math.max(1, Math.round(3 + comorbidity * 2.2 + rand() * 6));
    const los = Number(
      Math.max(
        1,
        1.4 + comorbidity * 0.9 + (source === 'Emergency' ? 1.8 : 0.4) + Math.pow(rand(), 2) * 5.5,
      ).toFixed(1),
    );
    const cost = Number((1800 + los * 1450 + labs * 190 + (rand() - 0.5) * 900).toFixed(2));
    const note = noteTemplates[Math.floor(rand() * noteTemplates.length)];

    rows.push(
      [
        uid,
        dept,
        source,
        payer,
        age,
        rand() < 0.07 ? '' : comorbidity,
        priorVisits,
        labs,
        los,
        cost,
        `"${note}"`,
      ].join(','),
    );
  }
  return rows.join('\n');
}

export const SAMPLE_DATASETS: SampleDatasetSpec[] = [
  {
    id: 'saas-churn',
    title: 'SaaS Account Churn',
    fileName: 'saas_account_churn.csv',
    subtitle: '240 rows · 13 mixed numeric, categorical, date & binary columns',
    csvGenerator: generateSaasChurnCsv,
  },
  {
    id: 'retail-demand',
    title: 'Retail Demand & Revenue',
    fileName: 'retail_weekly_demand.csv',
    subtitle: '192 rows · 11 time-indexed pricing, promotion & unit volume columns',
    csvGenerator: generateRetailDemandCsv,
  },
  {
    id: 'clinical-ops',
    title: 'Inpatient Operations & Cost',
    fileName: 'inpatient_operations.csv',
    subtitle: '180 rows · 11 skewed cost, length-of-stay & clinical note columns',
    csvGenerator: generateHospitalOperationsCsv,
  },
];
