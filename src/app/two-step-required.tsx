// Site and regional admins must have two-step login on. If the server starts refusing a signed-in admin, the
// app lands here until it's turned on (on the website) or they sign out.
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '../api';
import { Roundel } from '../components/brand';
import { Button, Display, T } from '../components/ui';
import { LINKS } from '../config';
import { useAuth } from '../state/auth';
import { useTheme } from '../theme';

export default function TwoStepRequired() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { twoStepMessage, recheckTwoStep, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function recheck() {
    setError('');
    setBusy(true);
    try {
      await recheckTwoStep();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.header }}
      contentContainerStyle={[s.wrap, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
    >
      <Roundel size={130} />
      <View style={[s.panel, { backgroundColor: c.card, borderColor: c.gold }]}>
        <Display size={19} style={{ marginBottom: 8 }}>Turn on two-step login</Display>
        <T style={{ marginBottom: 8 }}>
          {twoStepMessage || 'Admins must turn on two-step login. Sign in on the website and open Security first.'}
        </T>
        <T size={14} muted style={{ marginBottom: 14 }}>
          It keeps the club's admin tools safe. On the website's Security page, set up an authenticator app (or a
          passkey) and save your recovery codes. Then come back and tap "I've turned it on".
        </T>
        {error ? <T style={{ color: c.danger, marginBottom: 10 }}>{error}</T> : null}
        <Button title="Open the Security page" onPress={() => Linking.openURL(LINKS.security)} />
        <Button title="I've turned it on" kind="secondary" busy={busy} onPress={recheck} style={{ marginTop: 8 }} />
        <Button title="Sign out" kind="ghost" small onPress={signOut} style={{ marginTop: 8 }} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 18 },
  panel: { width: '100%', maxWidth: 440, borderWidth: 1.5, borderRadius: 8, padding: 16 },
});
