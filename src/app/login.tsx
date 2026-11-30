import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '../api';
import type { TwoStepChallenge } from '../api/types';
import { Roundel } from '../components/brand';
import { Banner, Button, Display, Field, GoldRule, T } from '../components/ui';
import { API_MODE, LINKS } from '../config';
import { useAuth } from '../state/auth';
import { useTheme } from '../theme';

export default function Login() {
  const { c } = useTheme();
  const { signIn, finishTwoStep } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<TwoStepChallenge | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);

  async function submit() {
    setError('');
    setNeedsSetup(false);
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    try {
      const out = await signIn(email, password);
      if (!out.done) {
        setChallenge(out.challenge);
        setCode('');
      }
    } catch (e) {
      setError(errorMessage(e));
      setNeedsSetup(e instanceof ApiError && e.needsTwoStepSetup);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode() {
    if (!challenge) return;
    setError('');
    if (!code.trim()) return setError('Enter the code.');
    setBusy(true);
    try {
      await finishTwoStep(challenge, code);
    } catch (e) {
      // An expired ticket ("Sign in again") means starting over with the password.
      if (e instanceof ApiError && e.status === 401 && /sign in again/i.test(e.message)) {
        setChallenge(null);
        setPassword('');
        setError('That took too long. Enter your password again.');
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  const authenticator = challenge?.methods.includes('totp');

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.header }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[s.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Roundel size={challenge ? 130 : 190} />
        <Display size={26} color={c.headerText} style={s.title}>Orthodox Barbell Club</Display>
        <T style={{ color: '#E8DCC4', textAlign: 'center', marginBottom: 18 }}>
          Strong men, together.
        </T>
        <View style={[s.panel, { backgroundColor: c.card, borderColor: c.gold }]}>
          {challenge ? (
            <>
              <Display size={18} style={{ marginBottom: 6 }}>Two-step login</Display>
              <T size={14} muted style={{ marginBottom: 12 }}>
                {authenticator
                  ? 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.'
                  : 'Enter one of your recovery codes (like a1b2c-3d4e5). Passkeys work on the website only for now.'}
              </T>
              <Field
                label={authenticator ? 'Code' : 'Recovery code'}
                value={code}
                onChangeText={setCode}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                keyboardType={authenticator ? 'number-pad' : 'default'}
                placeholder={authenticator ? '123456' : 'a1b2c-3d4e5'}
                onSubmitEditing={submitCode}
                returnKeyType="go"
                autoFocus
                inputStyle={{ fontSize: 22, letterSpacing: 4, textAlign: 'center' }}
              />
              {authenticator ? (
                <Button
                  title="Use a recovery code instead"
                  kind="ghost"
                  small
                  onPress={() => setChallenge({ ...challenge, methods: ['recovery_code'] })}
                  style={{ marginBottom: 6 }}
                />
              ) : null}
              {error ? <T style={{ color: c.danger, marginBottom: 10 }}>{error}</T> : null}
              <Button title="Verify and sign in" onPress={submitCode} busy={busy} />
              <Button
                title="Back"
                kind="secondary"
                style={{ marginTop: 8 }}
                onPress={() => {
                  setChallenge(null);
                  setError('');
                }}
              />
            </>
          ) : (
            <>
              {API_MODE === 'mock' ? (
                <Banner>Demo mode: sample data, and any email and password will sign you in.</Banner>
              ) : null}
              <View style={{ height: 10 }} />
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="username"
                placeholder="you@example.com"
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="password"
                textContentType="password"
                onSubmitEditing={submit}
                returnKeyType="go"
              />
              {error ? <T style={{ color: c.danger, marginBottom: 10 }}>{error}</T> : null}
              {needsSetup ? (
                <Button
                  title="Open the Security page"
                  kind="secondary"
                  style={{ marginBottom: 10 }}
                  onPress={() => Linking.openURL(LINKS.security)}
                />
              ) : null}
              <Button title="Sign in" onPress={submit} busy={busy} />
              <GoldRule style={{ marginVertical: 16 }} />
              <T muted style={{ textAlign: 'center', marginBottom: 8 }}>New to OBC? Sign up on the website (it takes a minute: waiver and age check).</T>
              <Button title="Create an account" kind="secondary" onPress={() => Linking.openURL(LINKS.signup)} />
              <Button title="Forgot password?" kind="ghost" small onPress={() => Linking.openURL(LINKS.forgot)} style={{ marginTop: 6 }} />
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  title: { marginTop: 14, textAlign: 'center' },
  panel: { width: '100%', maxWidth: 440, borderWidth: 1.5, borderRadius: 8, padding: 16 },
});
