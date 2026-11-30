// Gather the lifter's data, write it to a CSV in the phone's cache, and open the share sheet.
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';
import { api } from '../api';
import type { Workout } from '../api/types';
import { queue } from '../state/sync';
import { isoDate } from './dates';
import { buildTrainingCsv, exportFileName, type AppInfo, type TrainingData } from './trainingExport';

const PAGE = 100;
const MAX_WORKOUTS = 3000;

async function allWorkouts(): Promise<Workout[]> {
  const out: Workout[] = [];
  let before: string | undefined;
  while (out.length < MAX_WORKOUTS) {
    const { workouts } = await api.history({ before, limit: PAGE });
    out.push(...workouts);
    if (workouts.length < PAGE) break;
    // Workouts on the same day as the page's last one are fetched again; drop the repeats below.
    before = workouts[workouts.length - 1].performed_on;
  }
  const seen = new Set<string>();
  return out.filter((w) => {
    const k = `${w.program}|${w.week}|${w.day_index}|${w.performed_on}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

export async function gatherTrainingData(): Promise<TrainingData> {
  const [me, enrollment, workouts, progress, bw, bf, maxes] = await Promise.all([
    api.me(),
    api.enrollment().catch(() => null),
    allWorkouts(),
    api.progress().catch(() => null),
    api.bodyweight().catch(() => ({ entries: [] })),
    api.bodyfat().catch(() => ({ entries: [], methods: [] })),
    api.maxes().catch(() => ({ results: [] })),
  ]);
  return { me, enrollment, workouts, progress, bodyweight: bw.entries, bodyfat: bf.entries, maxes: maxes.results };
}

export function appInfo(): AppInfo {
  return {
    appVersion: Application.nativeApplicationVersion ?? '',
    build: Application.nativeBuildVersion ?? '',
    device: [Device.manufacturer, Device.modelName].filter(Boolean).join(' '),
    os: `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ''}`.trim(),
    pendingOfflineSaves: queue.snapshot().length,
    exportedAt: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
  };
}

/** Build the export and open the share sheet. Resolves when the sheet closes. */
export async function shareTraining(includeAppInfo: boolean): Promise<void> {
  const data = await gatherTrainingData();
  const csv = buildTrainingCsv(data, includeAppInfo ? appInfo() : null);
  const name = exportFileName(data.me.name, isoDate());
  const title = `${data.me.name}: OBC training`;
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
    await Share.share({ title, message: csv });
    return;
  }
  const file = new File(Paths.cache, name);
  file.write(csv);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: title });
}
