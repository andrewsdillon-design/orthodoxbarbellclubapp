import { ApiError, createClient } from '../api/client';
import { createMockState, MOCK_CODES, mockTransport } from '../api/mock';
import { needsTwoStep, type LoginResult } from '../api/types';
import { buildTrainingCsv, cell, exportFileName } from '../lib/trainingExport';

function client(state = createMockState()) {
  let token: string | null = null;
  const onSetup = jest.fn();
  const api = createClient({ transport: mockTransport(state, 0), getToken: () => token, onTwoStepSetupRequired: onSetup });
  return { api, state, onSetup, setToken: (t: string | null) => (token = t) };
}

describe('two-step login', () => {
  it('asks for a code, then signs in with it', async () => {
    const { api } = client();
    const first = await api.login('2fa@example.com', 'pw', 'Phone');
    expect(needsTwoStep(first)).toBe(true);
    if (!needsTwoStep(first)) return;
    await expect(api.loginTwoStep(first.mfa_token, '000000')).rejects.toMatchObject({ status: 401 });
    const done = await api.loginTwoStep(first.mfa_token, ` ${MOCK_CODES[0]} `);
    expect(done.token).toBeTruthy();
    expect(done.user.two_step).toBe(true);
  });

  it('accounts without two-step sign straight in', async () => {
    const { api } = client();
    const res = await api.login('lifter@example.com', 'pw', 'Phone');
    expect(needsTwoStep(res)).toBe(false);
    expect((res as LoginResult).token).toBeTruthy();
  });

  it('tells admins without two-step to turn it on, and reports it for signed-in requests', async () => {
    const { api, state, onSetup, setToken } = client();
    const err = await api.login('admin-no2fa@example.com', 'pw', 'Phone').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.needsTwoStepSetup).toBe(true);
    expect(onSetup).not.toHaveBeenCalled(); // a sign-in attempt isn't a signed-in request

    const ok = (await api.login('lifter@example.com', 'pw', 'Phone')) as LoginResult;
    setToken(ok.token);
    state.requireTwoStepSetup = true;
    await expect(api.me()).rejects.toMatchObject({ status: 403 });
    expect(onSetup).toHaveBeenCalledWith(expect.stringMatching(/two-step/i));
  });

  it('flags too many attempts', async () => {
    const { api } = client();
    const err = await api.login('a@b.com', 'locked', 'Phone').catch((e) => e);
    expect(err.rateLimited).toBe(true);
  });
});

describe('training export', () => {
  it('quotes cells that need it', () => {
    expect(cell('plain')).toBe('plain');
    expect(cell('a, b')).toBe('"a, b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell('two\nlines')).toBe('"two\nlines"');
    expect(cell(null)).toBe('');
    expect(cell(0)).toBe('0');
  });

  it('names the file after the lifter and the date', () => {
    expect(exportFileName('Jack Barney', '2026-11-30')).toBe('obc-training-jack-barney-2026-11-30.csv');
    expect(exportFileName('Ⅻ', '2026-11-30')).toBe('obc-training-xii-2026-11-30.csv');
    expect(exportFileName('', '2026-11-30')).toBe('obc-training-lifter-2026-11-30.csv');
  });

  it('builds a spreadsheet from the demo account in the lifter\'s units', async () => {
    const { api, setToken } = client();
    setToken(((await api.login('lifter@example.com', 'pw', 'Phone')) as LoginResult).token);
    const [me, enrollment, history, progress, bw, bf, maxes] = await Promise.all([
      api.me(), api.enrollment(), api.history({ limit: 100 }), api.progress(), api.bodyweight(), api.bodyfat(), api.maxes(),
    ]);
    const csv = buildTrainingCsv(
      { me, enrollment, workouts: history.workouts, progress, bodyweight: bw.entries, bodyfat: bf.entries, maxes: maxes.results },
      { appVersion: '1.0.0', build: '5', device: 'Apple iPhone 15', os: 'iOS 19.1', pendingOfflineSaves: 2, exportedAt: '2026-11-30 12:00 UTC' },
    );
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Orthodox Barbell Club: training export');
    expect(csv).toContain(`Lifter,${cell(me.name)}`);
    expect(csv).toContain(`Units,${me.units}`);
    expect(csv).toContain(`Workouts (${history.workouts.length})`);
    expect(csv).toContain(`Date,Program,Week,Day,Exercise,Set,Weight (${me.units}),Reps,RPE,Est. 1RM (${me.units}),Notes`);
    expect(csv).toContain('App version,1.0.0,build,5');
    expect(csv).toContain('Workouts waiting to sync,2');
    const setRows = history.workouts.reduce((n, w) => n + w.sets.length, 0);
    const header = lines.findIndex((l) => l.startsWith('Date,Program,Week'));
    expect(lines.slice(header + 1, header + 1 + setRows).every((l) => /^\d{4}-\d{2}-\d{2},/.test(l))).toBe(true);
  });

  it('leaves out the developer section when asked', async () => {
    const { api, setToken } = client();
    setToken(((await api.login('lifter@example.com', 'pw', 'Phone')) as LoginResult).token);
    const me = await api.me();
    const csv = buildTrainingCsv({ me, enrollment: null, workouts: [], progress: null, bodyweight: [], bodyfat: [], maxes: [] }, null);
    expect(csv).not.toContain('For the app developer');
    expect(csv).toContain('Workouts (0)');
  });
});
