// "Share my training": the lifter's own data as one spreadsheet (CSV) they can send to a coach or the app's
// developer from the phone's share sheet. Nothing leaves the phone unless they send it.
import type {
  BodyFatEntry,
  BodyWeightEntry,
  Enrollment,
  MaxResult,
  Progress,
  Units,
  User,
  Workout,
} from '../api/types';
import { e1rm, fmtNum, toUnits } from './units';

export interface TrainingData {
  me: User;
  enrollment: Enrollment | null;
  workouts: Workout[];
  progress: Progress | null;
  bodyweight: BodyWeightEntry[];
  bodyfat: BodyFatEntry[];
  maxes: MaxResult[];
}

export interface AppInfo {
  appVersion: string;
  build: string;
  device: string;
  os: string;
  pendingOfflineSaves: number;
  exportedAt: string;
}

/** One CSV cell: quoted when it holds a comma, quote or line break. */
export function cell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (...vals: unknown[]) => vals.map(cell).join(',');

function weight(kg: number | null | undefined, units: Units): string {
  return kg == null ? '' : fmtNum(toUnits(kg, units));
}

/** A file name like obc-training-jack-barney-2026-11-30.csv (letters, digits and dashes only). */
export function exportFileName(name: string, date: string): string {
  const slug = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lifter';
  return `obc-training-${slug}-${date}.csv`;
}

export function buildTrainingCsv(d: TrainingData, app: AppInfo | null): string {
  const units = d.me.units;
  const u = `(${units})`;
  const lines: string[] = [];
  const section = (title: string) => {
    if (lines.length) lines.push('');
    lines.push(row(title));
  };

  section('Orthodox Barbell Club: training export');
  lines.push(row('Lifter', d.me.name));
  lines.push(row('Exported', app?.exportedAt ?? ''));
  lines.push(row('Units', units));
  lines.push(row('Body weight ' + u, weight(d.me.bodyweight_kg, units)));
  lines.push(row('Clubs', d.me.clubs.map((c) => c.name).join('; ')));
  if (d.enrollment) {
    const e = d.enrollment;
    lines.push(row('Program', e.program.name));
    lines.push(row('Add-ons', e.addons.map((a) => a.name).join('; ')));
    lines.push(row('Started', e.start_date, 'at week', e.start_week));
    lines.push(row('Next session', e.next ? `week ${e.next.week}, day ${e.next.day_index + 1}` : 'program complete'));
  }

  const maxes = d.enrollment?.maxes_kg ?? d.progress?.maxes_kg ?? {};
  if (Object.keys(maxes).length) {
    section('Training maxes');
    lines.push(row('Lift', 'Max ' + u));
    for (const [lift, kg] of Object.entries(maxes)) lines.push(row(lift, weight(kg, units)));
  }

  if (d.progress?.best_e1rm.length) {
    section('Best estimated 1RM');
    lines.push(row('Exercise', 'Estimated 1RM ' + u, 'From weight ' + u, 'Reps', 'Date'));
    for (const b of d.progress.best_e1rm)
      lines.push(row(b.exercise, weight(b.e1rm_kg, units), weight(b.weight_kg, units), b.reps, b.date));
  }

  section(`Workouts (${d.workouts.length})`);
  lines.push(row('Date', 'Program', 'Week', 'Day', 'Exercise', 'Set', 'Weight ' + u, 'Reps', 'RPE', 'Est. 1RM ' + u, 'Notes'));
  const ordered = [...d.workouts].sort((a, b) => a.performed_on.localeCompare(b.performed_on));
  for (const w of ordered) {
    w.sets.forEach((s, i) => {
      const est = s.weight_kg && s.reps ? e1rm(s.weight_kg, s.reps) : null;
      lines.push(
        row(w.performed_on, w.program, w.week, w.day, s.exercise, s.set_no, weight(s.weight_kg, units), s.reps ?? '',
          s.rpe ?? '', weight(est, units), i === 0 ? w.notes : ''),
      );
    });
  }

  if (d.bodyweight.length) {
    section('Body weight');
    lines.push(row('Date', 'Weight ' + u));
    for (const b of [...d.bodyweight].sort((a, b) => a.date.localeCompare(b.date))) lines.push(row(b.date, weight(b.weight_kg, units)));
  }

  if (d.bodyfat.length) {
    section('Body fat');
    lines.push(row('Date', 'Body fat %', 'Method', 'Weight ' + u, 'Lean mass ' + u));
    for (const b of [...d.bodyfat].sort((a, b) => a.date.localeCompare(b.date)))
      lines.push(row(b.date, fmtNum(b.percent), b.method, weight(b.weight_kg, units), weight(b.lean_kg, units)));
  }

  if (d.maxes.length) {
    section('Leaderboard submissions');
    lines.push(row('Date', 'Lift', 'Weight ' + u, 'Body weight ' + u, 'Status', 'Video'));
    for (const m of d.maxes)
      lines.push(row(m.performed_on, m.lift, weight(m.weight_kg, units), weight(m.bodyweight_kg, units), m.status, m.video_url));
  }

  if (app) {
    section('For the app developer');
    lines.push(row('App version', app.appVersion, 'build', app.build));
    lines.push(row('Phone', app.device, app.os));
    lines.push(row('Workouts waiting to sync', app.pendingOfflineSaves));
  }
  return lines.join('\r\n') + '\r\n';
}
