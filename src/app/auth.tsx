import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MusifyLogo } from '@/components/MusifyLogo';
import { FontFamily, Palette, Radii, Spacing } from '@/constants/theme';
import { useIsDesktop } from '@/hooks/useIsDesktop';
import {
  broadcastDesktopOAuthRelay,
  parseOAuthCallbackUrl,
} from '@/services/auth/googleOAuthService';
import { useAuthStore } from '@/store/useAuthStore';

type AuthTab = 'signin' | 'signup' | 'otp';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useIsDesktop();
  const { from, mode } = useLocalSearchParams<{ from?: string; mode?: string }>();

  const signIn = useAuthStore((s) => s.signIn);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const cancelGoogleSignIn = useAuthStore((s) => s.cancelGoogleSignIn);
  const completeWebOAuthRedirect = useAuthStore((s) => s.completeWebOAuthRedirect);
  const signUp = useAuthStore((s) => s.signUp);
  const sendOtp = useAuthStore((s) => s.sendOtp);
  const verifyOtp = useAuthStore((s) => s.verifyOtp);
  const resendConfirmation = useAuthStore((s) => s.resendConfirmation);
  const resetPassword = useAuthStore((s) => s.resetPassword);

  const [tab, setTab] = useState<AuthTab>(mode === 'signup' ? 'signup' : 'signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [waitingGoogleBrowser, setWaitingGoogleBrowser] = useState(false);
  const [relayedToDesktop, setRelayedToDesktop] = useState(
    () =>
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      window.location.href.includes('oauth_done=1')
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  const finishSuccess = () => {
    if (from === 'onboarding') {
      router.replace('/(tabs)');
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  // Handle Google OAuth browser callback (Desktop Realtime relay or standard Web redirect)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const href = window.location.href;
    if (href.includes('oauth_done=1')) return;

    const parsed = parseOAuthCallbackUrl(href);
    const hasCallback = Boolean(parsed.code || parsed.accessToken || parsed.errorDescription);
    if (!hasCallback) return;

    let active = true;
    async function processOAuthReturn() {
      await Promise.resolve();
      if (!active) return;
      setBusy(true);

      if (parsed.relayId) {
        try {
          await broadcastDesktopOAuthRelay(parsed.relayId, {
            code: parsed.code,
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken,
            expiresIn: parsed.expiresIn,
            errorDescription: parsed.errorDescription,
          });
        } catch {
          // ignore broadcast failure
        }
        try {
          window.history.replaceState({}, '', '/auth?oauth_done=1');
          window.close();
        } catch {
          // ignore browser window.close restrictions
        }
        if (active) {
          setBusy(false);
          setRelayedToDesktop(true);
        }
        return;
      }

      if (!window.electronAPI?.isElectron) {
        try {
          const completed = await completeWebOAuthRedirect(href);
          try {
            window.history.replaceState({}, '', '/auth');
          } catch {
            // ignore
          }
          if (completed && active) {
            finishSuccess();
          }
        } catch (err) {
          if (active) {
            setErrorText(err instanceof Error ? err.message : 'Google sign-in failed.');
          }
        } finally {
          if (active) {
            setBusy(false);
          }
        }
      }
    }

    void processOAuthReturn();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorText(null);
    setInfoText(null);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.electronAPI?.isElectron) {
      setWaitingGoogleBrowser(true);
    }
    try {
      const completed = await signInWithGoogle();
      if (completed) {
        finishSuccess();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      if (!/canceled/i.test(msg)) {
        setErrorText(msg);
      }
    } finally {
      setWaitingGoogleBrowser(false);
      setBusy(false);
    }
  };

  const handleSignIn = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setErrorText('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorText('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setErrorText(null);
    setInfoText(null);
    try {
      await signIn(cleanEmail, password);
      finishSuccess();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async () => {
    const cleanName = displayName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setErrorText('Please enter your display name.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setErrorText('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorText('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setErrorText(null);
    setInfoText(null);
    try {
      const outcome = await signUp(cleanEmail, password, cleanName);
      if (outcome.confirmationRequired) {
        setPendingConfirmEmail(cleanEmail);
        setOtpCode('');
        setInfoText(
          `We sent a confirmation email to ${cleanEmail}. Click the confirmation link in your inbox (or enter the verification code below) to finish signing in.`
        );
      } else {
        finishSuccess();
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setErrorText('Please enter a valid email address.');
      return;
    }

    setBusy(true);
    setErrorText(null);
    setInfoText(null);
    try {
      await sendOtp(cleanEmail);
      setOtpSent(true);
      setInfoText(`Verification code / magic link sent to ${cleanEmail}.`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to send email code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (verifyType: 'email' | 'signup') => {
    const targetEmail = (pendingConfirmEmail || email).trim().toLowerCase();
    const cleanCode = otpCode.trim();
    if (!cleanCode) {
      setErrorText('Enter the verification code from your email.');
      return;
    }

    setBusy(true);
    setErrorText(null);
    try {
      await verifyOtp(targetEmail, cleanCode, verifyType);
      finishSuccess();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Invalid or expired verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!pendingConfirmEmail) return;
    setBusy(true);
    setErrorText(null);
    try {
      await resendConfirmation(pendingConfirmEmail);
      setInfoText(`Confirmation email resent to ${pendingConfirmEmail}.`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to resend email.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setErrorText('Enter your account email first, then tap "Forgot password?".');
      return;
    }

    setBusy(true);
    setErrorText(null);
    try {
      await resetPassword(cleanEmail);
      Alert.alert(
        'Password Reset Sent',
        `If an account exists for ${cleanEmail}, a password reset link has been sent to your inbox.`
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setPendingConfirmEmail(null);
    setOtpSent(false);
    setOtpCode('');
    setErrorText(null);
    setInfoText(null);
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient
        colors={['rgba(29, 185, 84, 0.2)', 'rgba(16, 20, 26, 0.94)', '#09090D']}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 28),
          },
          isDesktop && styles.scrollContentDesktop,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, isDesktop && styles.cardDesktop]}>
          <View style={styles.topRow}>
            <Pressable
              onPress={() => {
                if (pendingConfirmEmail) {
                  setPendingConfirmEmail(null);
                  setErrorText(null);
                  setInfoText(null);
                  return;
                }
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace(from === 'onboarding' ? '/onboarding/start' : '/(tabs)');
                }
              }}
              hitSlop={10}
              style={styles.closeBtn}
              accessibilityLabel="Close authentication"
            >
              <Ionicons name="arrow-back" size={20} color={Palette.white} />
            </Pressable>

            <View style={styles.brandInline}>
              <MusifyLogo size={28} />
              <Text style={styles.brandLabel}>Musify Cloud</Text>
            </View>

            <View style={{ width: 34 }} />
          </View>

          {relayedToDesktop ? (
            <View style={styles.formBody}>
              <View style={styles.iconHero}>
                <Ionicons name="checkmark-circle" size={40} color={Palette.brandGreen} />
              </View>
              <Text style={styles.title}>Signed in to Musify!</Text>
              <Text style={styles.subtitle}>
                Your Google account has been connected to Musify Desktop. You can close this browser tab and return to the Musify app window.
              </Text>
            </View>
          ) : pendingConfirmEmail ? (
            <View style={styles.formBody}>
              <View style={styles.iconHero}>
                <Ionicons name="mail-unread-outline" size={34} color={Palette.brandGreen} />
              </View>
              <Text style={styles.title}>Confirm your email</Text>
              <Text style={styles.subtitle}>
                {infoText ||
                  `Check ${pendingConfirmEmail} and click the verification link, or enter the code below.`}
              </Text>

              {errorText ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={16} color="#FCA5A5" />
                  <Text style={styles.errorBannerText}>{errorText}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={handleSignIn}
                disabled={busy}
                style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.88 }]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="#09090D" />
                ) : (
                  <Text style={styles.primaryBtnText}>I&apos;ve Confirmed — Sign In Now</Text>
                )}
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerLabel}>OR ENTER EMAIL CODE</Text>
                <View style={styles.dividerLine} />
              </View>

              <TextInput
                value={otpCode}
                onChangeText={setOtpCode}
                placeholder="6-digit code (optional)"
                placeholderTextColor="rgba(255,255,255,0.4)"
                keyboardType="number-pad"
                autoCapitalize="none"
                style={styles.input}
              />

              <Pressable
                onPress={() => handleVerifyOtp('signup')}
                disabled={busy || !otpCode.trim()}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  (!otpCode.trim() || busy) && { opacity: 0.5 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={styles.secondaryBtnText}>Verify Code</Text>
              </Pressable>

              <Pressable
                onPress={handleResendConfirmation}
                disabled={busy}
                style={styles.linkBtn}
              >
                <Text style={styles.linkBtnText}>Resend confirmation email</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.formBody}>
              <Text style={styles.title}>
                {tab === 'signup'
                  ? 'Create your account'
                  : tab === 'otp'
                    ? 'Sign in with Email Code'
                    : 'Welcome back'}
              </Text>
              <Text style={styles.subtitle}>
                Sync your playlists, liked songs, followed artists, and settings automatically across Mobile &amp; Desktop.
              </Text>

              {/* Continue with Google */}
              <Pressable
                onPress={handleGoogleSignIn}
                disabled={busy}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  styles.googleBtn,
                  hovered && styles.googleBtnHover,
                  busy && { opacity: 0.7 },
                  pressed && { opacity: 0.88 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
              >
                <View style={styles.googleIconBadge}>
                  <FontAwesome name="google" size={16} color="#EA4335" />
                </View>
                <Text style={styles.googleBtnText}>
                  {waitingGoogleBrowser
                    ? 'Waiting for Google in browser...'
                    : 'Continue with Google'}
                </Text>
              </Pressable>

              {waitingGoogleBrowser && (
                <View style={styles.browserWaitBanner}>
                  <Text style={styles.browserWaitText}>
                    Complete sign-in in the browser tab that opened, or
                  </Text>
                  <Pressable
                    onPress={() => {
                      cancelGoogleSignIn();
                      setWaitingGoogleBrowser(false);
                      setBusy(false);
                    }}
                    hitSlop={6}
                  >
                    <Text style={styles.browserCancelLink}>Cancel</Text>
                  </Pressable>
                </View>
              )}

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerLabel}>OR CONTINUE WITH EMAIL</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Mode Switcher */}
              <View style={styles.tabsRow}>
                {(
                  [
                    { id: 'signin', label: 'Sign In' },
                    { id: 'signup', label: 'Sign Up' },
                    { id: 'otp', label: 'Email Code' },
                  ] as const
                ).map((item) => {
                  const active = tab === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => switchTab(item.id)}
                      style={[styles.tabPill, active && styles.tabPillActive]}
                    >
                      <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {errorText ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={16} color="#FCA5A5" />
                  <Text style={styles.errorBannerText}>{errorText}</Text>
                </View>
              ) : null}

              {infoText ? (
                <View style={styles.infoBanner}>
                  <Ionicons name="checkmark-circle" size={16} color={Palette.brandGreen} />
                  <Text style={styles.infoBannerText}>{infoText}</Text>
                </View>
              ) : null}

              {tab === 'signup' && (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Display Name</Text>
                  <TextInput
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="e.g. Mir Mohib"
                    placeholderTextColor="rgba(255,255,255,0.4)"
                    autoCapitalize="words"
                    style={styles.input}
                  />
                </View>
              )}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Email Address</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                />
              </View>

              {tab !== 'otp' ? (
                <>
                  <View style={styles.fieldGroup}>
                    <View style={styles.labelRow}>
                      <Text style={styles.fieldLabel}>Password</Text>
                      {tab === 'signin' && (
                        <Pressable onPress={handleForgotPassword} hitSlop={6}>
                          <Text style={styles.forgotText}>Forgot password?</Text>
                        </Pressable>
                      )}
                    </View>
                    <View style={styles.passwordWrap}>
                      <TextInput
                        value={password}
                        onChangeText={setPassword}
                        placeholder="At least 6 characters"
                        placeholderTextColor="rgba(255,255,255,0.4)"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        onSubmitEditing={tab === 'signin' ? handleSignIn : handleSignUp}
                        style={styles.passwordInput}
                      />
                      <Pressable
                        onPress={() => setShowPassword((v) => !v)}
                        hitSlop={8}
                        style={styles.eyeBtn}
                        accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={19}
                          color="#A8A8B6"
                        />
                      </Pressable>
                    </View>
                  </View>

                  <Pressable
                    onPress={tab === 'signin' ? handleSignIn : handleSignUp}
                    disabled={busy}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      busy && { opacity: 0.7 },
                      pressed && { opacity: 0.88 },
                    ]}
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="#09090D" />
                    ) : (
                      <Text style={styles.primaryBtnText}>
                        {tab === 'signin' ? 'Sign In & Sync' : 'Create Account'}
                      </Text>
                    )}
                  </Pressable>
                </>
              ) : (
                <>
                  {otpSent && (
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Verification Code</Text>
                      <TextInput
                        value={otpCode}
                        onChangeText={setOtpCode}
                        placeholder="Enter 6-digit code"
                        placeholderTextColor="rgba(255,255,255,0.4)"
                        keyboardType="number-pad"
                        autoCapitalize="none"
                        onSubmitEditing={() => handleVerifyOtp('email')}
                        style={styles.input}
                      />
                    </View>
                  )}

                  {!otpSent ? (
                    <Pressable
                      onPress={handleSendOtp}
                      disabled={busy}
                      style={({ pressed }) => [
                        styles.primaryBtn,
                        busy && { opacity: 0.7 },
                        pressed && { opacity: 0.88 },
                      ]}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color="#09090D" />
                      ) : (
                        <Text style={styles.primaryBtnText}>Send Code to Email</Text>
                      )}
                    </Pressable>
                  ) : (
                    <>
                      <Pressable
                        onPress={() => handleVerifyOtp('email')}
                        disabled={busy}
                        style={({ pressed }) => [
                          styles.primaryBtn,
                          busy && { opacity: 0.7 },
                          pressed && { opacity: 0.88 },
                        ]}
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color="#09090D" />
                        ) : (
                          <Text style={styles.primaryBtnText}>Verify &amp; Sign In</Text>
                        )}
                      </Pressable>

                      <Pressable onPress={handleSendOtp} disabled={busy} style={styles.linkBtn}>
                        <Text style={styles.linkBtnText}>Resend code</Text>
                      </Pressable>
                    </>
                  )}
                </>
              )}

              <View style={styles.securityFoot}>
                <Ionicons name="shield-checkmark-outline" size={14} color="#8E8E9E" />
                <Text style={styles.securityFootText}>
                  End-to-end Row-Level Security · Existing offline songs &amp; playlists merge automatically
                </Text>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#09090D',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
  },
  scrollContentDesktop: {
    alignItems: 'center',
  },
  card: {
    width: '100%',
  },
  cardDesktop: {
    maxWidth: 460,
    backgroundColor: '#14141C',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 26,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Palette.white,
  },
  formBody: {
    gap: 14,
  },
  iconHero: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(29,185,84,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 4,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 25,
    color: Palette.white,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#A8A8B8',
    textAlign: 'center',
    marginBottom: 4,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#1C1C26',
    borderRadius: Radii.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: Palette.brandGreen,
  },
  tabPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#B8B8C6',
  },
  tabPillTextActive: {
    fontFamily: FontFamily.bold,
    color: '#09090D',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.38)',
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#FCA5A5',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(29, 185, 84, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(29, 185, 84, 0.35)',
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoBannerText: {
    flex: 1,
    fontFamily: FontFamily.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#A7F3D0',
  },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12.5,
    color: '#D8D8E4',
  },
  forgotText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.brandGreen,
  },
  input: {
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#1E1E28',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 14,
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.white,
    outlineStyle: 'none',
  } as never,
  passwordWrap: {
    height: 48,
    borderRadius: Radii.md,
    backgroundColor: '#1E1E28',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 14,
    paddingRight: 10,
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    fontFamily: FontFamily.medium,
    fontSize: 15,
    color: Palette.white,
    outlineStyle: 'none',
  } as never,
  eyeBtn: {
    padding: 4,
  },
  primaryBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: Palette.brandGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  googleBtn: {
    height: 48,
    borderRadius: Radii.pill,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  googleBtnHover: {
    backgroundColor: '#F1F5F9',
  },
  googleIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#111827',
  },
  browserWaitBanner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: -4,
  },
  browserWaitText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#A8A8B8',
  },
  browserCancelLink: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#FCA5A5',
  },
  primaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#09090D',
  },
  secondaryBtn: {
    height: 44,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: Palette.white,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 4,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  dividerLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#8E8E9E',
    letterSpacing: 0.8,
  },
  linkBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
  },
  linkBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.brandGreen,
  },
  securityFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 8,
  },
  securityFootText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: '#8E8E9E',
    textAlign: 'center',
  },
});
