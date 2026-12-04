export interface SampleDatasetDescriptor {
  slug: string;
  name: string;
  filename: string;
  domain: string;
  description: string;
  recommendedTarget: string;
  problemType: 'classification' | 'regression';
  rowCount: number;
  csvContent: string;
}

function makePrng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateStudentCsv(): string {
  const rng = makePrng(101);
  const headers = [
    'student_id',
    'study_hours_per_week',
    'attendance_pct',
    'prior_gpa',
    'tutoring_sessions',
    'parental_education',
    'test_prep_completed',
    'final_exam_score',
    'passed',
  ];
  const eduLevels = ['High School', 'Bachelor', 'Master', 'Associate', 'bachelor ', 'HIGH SCHOOL'];
  const prep = ['Completed', 'None', 'completed'];
  const rows: string[] = [headers.join(',')];

  for (let i = 1; i <= 180; i++) {
    const study = Number((4 + rng() * 24).toFixed(1));
    const attendance = Number((60 + rng() * 39).toFixed(1));
    const priorGpa = Number((1.9 + rng() * 2.1).toFixed(2));
    const tutoring = Math.floor(rng() * 6);
    const eduRaw = eduLevels[Math.floor(rng() * (rng() < 0.12 ? 6 : 4))];
    const prepRaw = prep[Math.floor(rng() * (rng() < 0.1 ? 3 : 2))];
    const prepBonus = prepRaw.toLowerCase() === 'completed' ? 6.5 : 0;
    const noise = (rng() - 0.5) * 10;
    const score = Math.min(
      100,
      Math.max(
        28,
        Number(
          (
            14 +
            study * 1.35 +
            attendance * 0.24 +
            priorGpa * 6.5 +
            tutoring * 1.2 +
            prepBonus +
            noise
          ).toFixed(1)
        )
      )
    );
    const passed = score >= 72 ? 'Yes' : 'No';

    // Inject realistic missing cells & outliers
    const studyStr = rng() < 0.04 ? '' : String(i === 19 ? 68 : study);
    const attStr = rng() < 0.03 ? '' : String(attendance);
    const line = [
      `STU-${1000 + i}`,
      studyStr,
      attStr,
      priorGpa,
      tutoring,
      `"${eduRaw}"`,
      prepRaw,
      score,
      passed,
    ].join(',');
    rows.push(line);
    if (i === 15 || i === 42 || i === 88) rows.push(line); // realistic duplicates
  }
  return rows.join('\n');
}

function generateEcommerceCsv(): string {
  const rng = makePrng(202);
  const headers = [
    'order_id',
    'category',
    'region',
    'units_sold',
    'unit_price',
    'discount_pct',
    'ad_spend',
    'repeat_customer',
    'order_revenue',
  ];
  const cats = ['Electronics', 'Apparel', 'Home & Office', 'Beauty', 'electronics'];
  const regions = ['North America', 'Europe', 'Asia Pacific', 'Latin America'];
  const rows: string[] = [headers.join(',')];

  for (let i = 1; i <= 210; i++) {
    const cat = cats[Math.floor(rng() * (rng() < 0.08 ? 5 : 4))];
    const reg = regions[Math.floor(rng() * 4)];
    const units = 1 + Math.floor(rng() * 8);
    const basePrice =
      cat.toLowerCase() === 'electronics'
        ? 140 + rng() * 280
        : cat === 'Home & Office'
        ? 75 + rng() * 160
        : 25 + rng() * 85;
    const unitPrice = Number(basePrice.toFixed(2));
    const discount = Number((rng() * 25).toFixed(1));
    const adSpend = Number((8 + rng() * 65).toFixed(2));
    const repeat = rng() < 0.45 ? 'Yes' : 'No';
    const revenue = Number(
      (units * unitPrice * (1 - discount / 100) + (repeat === 'Yes' ? 18 : 0) + (rng() - 0.5) * 14).toFixed(2)
    );
    const adStr = rng() < 0.03 ? '' : String(adSpend);
    rows.push(
      [`ORD-${5000 + i}`, cat, reg, units, unitPrice, discount, adStr, repeat, revenue].join(',')
    );
  }
  return rows.join('\n');
}

function generateHealthcareCsv(): string {
  const rng = makePrng(303);
  const headers = [
    'patient_id',
    'age',
    'bmi',
    'systolic_bp',
    'fasting_glucose',
    'length_of_stay_days',
    'department',
    'prior_admissions',
    'readmitted_30d',
  ];
  const depts = ['Cardiology', 'Endocrinology', 'General Medicine', 'Orthopedics'];
  const rows: string[] = [headers.join(',')];

  for (let i = 1; i <= 200; i++) {
    const age = Math.floor(24 + rng() * 62);
    const bmi = Number((19.5 + rng() * 19).toFixed(1));
    const bp = Math.floor(105 + rng() * 65);
    const glucose = Math.floor(78 + rng() * 145);
    const los = 1 + Math.floor(rng() * 11);
    const dept = depts[Math.floor(rng() * 4)];
    const prior = Math.floor(rng() * 5);

    const riskLogit =
      -5.4 +
      age * 0.032 +
      bmi * 0.055 +
      (glucose - 100) * 0.014 +
      los * 0.22 +
      prior * 0.45 +
      (rng() - 0.5) * 1.1;
    const prob = 1 / (1 + Math.exp(-riskLogit));
    const readmitted = prob > 0.5 ? 'Yes' : 'No';

    const bmiStr = rng() < 0.04 ? '' : String(bmi);
    const bpStr = rng() < 0.03 ? '' : String(bp);
    rows.push(
      [`PAT-${2000 + i}`, age, bmiStr, bpStr, glucose, los, dept, prior, readmitted].join(',')
    );
  }
  return rows.join('\n');
}

function generateEmployeeCsv(): string {
  const rng = makePrng(404);
  const headers = [
    'employee_id',
    'department',
    'tenure_years',
    'annual_salary_usd',
    'overtime_hours_mo',
    'satisfaction_score',
    'projects_completed',
    'attrition',
  ];
  const depts = ['Engineering', 'Sales', 'Operations', 'Product', 'Finance'];
  const rows: string[] = [headers.join(',')];

  for (let i = 1; i <= 180; i++) {
    const dept = depts[Math.floor(rng() * 5)];
    const tenure = Number((0.5 + rng() * 11.5).toFixed(1));
    const salary = Math.round(52000 + tenure * 4800 + (dept === 'Engineering' ? 18000 : 0) + (rng() - 0.5) * 14000);
    const overtime = Math.floor(rng() * 38);
    const sat = Number((1.4 + rng() * 3.6).toFixed(2));
    const projects = 1 + Math.floor(rng() * 9);

    const logit =
      0.8 - sat * 0.95 + overtime * 0.08 - tenure * 0.16 - (salary / 100000) * 0.9 + (rng() - 0.5) * 0.9;
    const attrit = 1 / (1 + Math.exp(-logit)) > 0.5 ? 'Yes' : 'No';
    const satStr = rng() < 0.035 ? '' : String(sat);
    rows.push(
      [`EMP-${3000 + i}`, dept, tenure, salary, overtime, satStr, projects, attrit].join(',')
    );
  }
  return rows.join('\n');
}

export const SAMPLE_DATASETS: SampleDatasetDescriptor[] = [
  {
    slug: 'student-performance',
    name: 'Student Academic Performance',
    filename: 'student_performance.csv',
    domain: 'Education',
    description:
      '183 student records with study hours, attendance, GPA, tutoring, test prep, and exam pass outcomes (includes realistic missing cells, duplicates, and casing variants for cleaning tests).',
    recommendedTarget: 'passed',
    problemType: 'classification',
    rowCount: 183,
    csvContent: generateStudentCsv(),
  },
  {
    slug: 'ecommerce-revenue',
    name: 'E-Commerce Order Revenue',
    filename: 'ecommerce_orders.csv',
    domain: 'Retail & Commerce',
    description:
      '210 multi-region retail transactions tracking product category, pricing, discounts, ad spend, repeat buyers, and net order revenue.',
    recommendedTarget: 'order_revenue',
    problemType: 'regression',
    rowCount: 210,
    csvContent: generateEcommerceCsv(),
  },
  {
    slug: 'healthcare-readmission',
    name: 'Clinical 30-Day Readmission Risk',
    filename: 'healthcare_readmission.csv',
    domain: 'Healthcare',
    description:
      '200 inpatient records with age, BMI, blood pressure, fasting glucose, length of stay, prior admissions, and 30-day readmission outcomes.',
    recommendedTarget: 'readmitted_30d',
    problemType: 'classification',
    rowCount: 200,
    csvContent: generateHealthcareCsv(),
  },
  {
    slug: 'employee-attrition',
    name: 'Workforce Attrition & Compensation',
    filename: 'employee_attrition.csv',
    domain: 'People Analytics',
    description:
      '180 employee records covering department, tenure, compensation, monthly overtime, satisfaction score, and retention status.',
    recommendedTarget: 'attrition',
    problemType: 'classification',
    rowCount: 180,
    csvContent: generateEmployeeCsv(),
  },
];
