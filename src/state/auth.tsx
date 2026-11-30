// Signing in and out. The token is kept in the keychain; the user record comes from GET /me (cached).
//
// Sign-in can take two steps: when the account has two-step login on, the password step returns a short-lived
// ticket and the app asks for the authenticator code (or a recovery code). Site and regional admins must have
// two-step login on; if the server refuses one ("needsTwoStepSetup"), the app shows a screen that sends them to
// the website's Security page.
import * as Device from 'expo-device';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, onTwoStepSetupRequired, onUnauthorized, setApiToken } from '../api';
import { needsTwoStep, type LoginResult, type TwoStepChallenge } from '../api/types';
import { loadToken, saveToken } from '../lib/storage';
import { clearCache, queryClient, restoreCache } from './queryClient';
import { queue, syncNow } from './sync';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'needsTwoStepSetup';

export type SignInOutcome = { done: true } | { done: false; challenge: TwoStepChallenge };

interface AuthValue {
  status: Status;
  /** The server's message when an admin must turn on two-step login first. */
  twoStepMessage: string;
  /** Step one. Resolves done, or with a challenge: then call finishTwoStep with the code. */
  signIn: (email: string, password: string) => Promise<SignInOutcome>;
  /** Step two: the 6-digit authenticator code or a recovery code. */
  finishTwoStep: (challenge: TwoStepChallenge, code: string) => Promise<void>;
  /** After turning on two-step login on the website: check again and carry on if the server lets us in. */
  recheckTwoStep: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [twoStepMessage, setTwoStepMessage] = useState('');

  const forget = useCallback(async () => {
    setApiToken(null);
    await saveToken(null);
    await clearCache();
    setTwoStepMessage('');
    setStatus('signedOut');
  }, []);

  const accept = useCallback(async ({ token, user }: LoginResult) => {
    setApiToken(token);
    await saveToken(token);
    queryClient.setQueryData(['me'], user);
    setTwoStepMessage('');
    setStatus('signedIn');
    syncNow().catch(() => {});
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      forget();
    });
    // A signed-in admin whose account now needs two-step login: every request is refused until it's on.
    onTwoStepSetupRequired((message) => {
      setTwoStepMessage(message);
      setStatus((s) => (s === 'signedIn' ? 'needsTwoStepSetup' : s));
    });
    (async () => {
      const token = await loadToken();
      setApiToken(token);
      if (token) await restoreCache();
      setStatus(token ? 'signedIn' : 'signedOut');
    })();
  }, [forget]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      twoStepMessage,
      async signIn(email, password) {
        const device = Device.modelName || Device.deviceName || 'Phone';
        const res = await api.login(email.trim(), password, device);
        if (needsTwoStep(res)) return { done: false, challenge: res };
        await accept(res);
        return { done: true };
      },
      async finishTwoStep(challenge, code) {
        await accept(await api.loginTwoStep(challenge.mfa_token, code));
      },
      async recheckTwoStep() {
        const user = await api.me(); // throws (and stays on the screen) while two-step is still off
        queryClient.setQueryData(['me'], user);
        setTwoStepMessage('');
        setStatus('signedIn');
        await queryClient.invalidateQueries();
      },
      async signOut() {
        try {
          await api.logout();
        } catch {
          // Signing out works offline too; the token just expires on the server.
        }
        for (const item of queue.snapshot()) await queue.remove(item.id);
        await forget();
      },
      async deleteAccount(password) {
        await api.deleteMe(password);
        for (const item of queue.snapshot()) await queue.remove(item.id);
        await forget();
      },
    }),
    [status, twoStepMessage, forget, accept],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
