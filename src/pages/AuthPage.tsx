import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext.tsx';
import { ALL_BLOOD_GROUPS } from '../utils/bloodCompatibility.ts';
import type { BloodGroup, PageRoute, UserRole } from '../types/raktasetu.ts';

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthPage: React.FC<{ onNavigate: (route: PageRoute) => void }> = ({ onNavigate }) => {
  const { t } = useTranslation();
  const {
    firebaseUser,
    signInWithGoogle,
    registerWithEmail,
    loginWithEmail,
    sendResetPasswordEmail,
    resendVerificationEmail,
    refreshAuthUser,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [role, setRole] = useState<UserRole>('patient');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | 'Unknown'>('Unknown');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleGoogleAuth = async () => {
    setLoading(true);
    setError(null);
    setInfoMessage(null);
    try {
      await signInWithGoogle(role);
      onNavigate('dashboard');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('auth.errGoogleFailed');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfoMessage(null);

    try {
      if (mode === 'login') {
        await loginWithEmail(email.trim(), password);
        onNavigate('dashboard');
      } else if (mode === 'register') {
        if (fullName.trim().length < 2) {
          throw new Error(t('auth.errFullName'));
        }
        if (password.length < 6) {
          throw new Error(t('auth.errPasswordLength'));
        }
        await registerWithEmail({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim(),
          role,
          bloodGroup,
          city: city.trim(),
        });
        setInfoMessage(t('auth.accountCreatedInfo'));
      } else {
        await sendResetPasswordEmail(email.trim());
        setInfoMessage(t('auth.resetSentInfo'));
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/operation-not-allowed')) {
        setError(t('auth.errOperationNotAllowed'));
      } else if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
        setError(t('auth.errInvalidCredential'));
      } else if (raw.includes('auth/email-already-in-use')) {
        setError(t('auth.errEmailInUse'));
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="max-w-lg mx-auto px-4 py-10">
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
          <div className="bg-[#7A1F2B] text-white px-5 py-3">
            <h1 className="font-display text-base font-bold">{t('auth.verifyTitle')}</h1>
          </div>
          <div className="p-6 space-y-4">
            <p className="text-xs sm:text-sm text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
              {t('auth.verifyDescBefore')} <strong>{firebaseUser.email}</strong>.{' '}
              {t('auth.verifyDescAfter')}
            </p>
            {infoMessage && (
              <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-3 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
                {infoMessage}
              </div>
            )}
            {error && (
              <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] p-3 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
                {error}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setLoading(true);
                  const ok = await refreshAuthUser();
                  setLoading(false);
                  if (ok) onNavigate('dashboard');
                  else setInfoMessage(t('auth.checkNotDetected'));
                }}
                className="flex-1 px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer min-h-[38px]"
              >
                {loading ? t('auth.checking') : t('auth.verifyContinue')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setLoading(true);
                  try {
                    await resendVerificationEmail();
                    setInfoMessage(t('auth.verifyResent'));
                  } catch (e: unknown) {
                    setError(e instanceof Error ? e.message : t('auth.verifyFailed'));
                  } finally {
                    setLoading(false);
                  }
                }}
                className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer min-h-[38px]"
              >
                {t('auth.resendEmail')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
        <div className="bg-[#7A1F2B] text-white px-6 py-4">
          <h1 className="font-display text-lg sm:text-xl font-bold">
            {mode === 'login'
              ? t('auth.titleLogin')
              : mode === 'register'
                ? t('auth.titleRegister')
                : t('auth.titleForgot')}
          </h1>
          <p className="text-xs text-[#F3D5D9] mt-1">{t('auth.subtitle')}</p>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] divide-x divide-[#D9DDE1] dark:divide-[#343A42]">
            {(
              [
                { id: 'login', label: t('auth.tabLogin') },
                { id: 'register', label: t('auth.tabRegister') },
                { id: 'forgot', label: t('auth.tabForgot') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                  setInfoMessage(null);
                }}
                className={`py-2 text-xs font-semibold cursor-pointer ${
                  mode === tab.id
                    ? 'bg-[#7A1F2B] text-white'
                    : 'bg-[#F5F6F7] dark:bg-[#121417] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#EBEEF0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Role Selector */}
          {mode !== 'forgot' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0]">
                {t('auth.selectRole')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'patient', label: t('auth.rolePatient') },
                    { id: 'donor', label: t('auth.roleDonor') },
                    { id: 'hospital', label: t('auth.roleHospital') },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`px-3 py-2 rounded-[3px] border text-xs font-semibold cursor-pointer ${
                      role === r.id
                        ? 'border-[#7A1F2B] bg-[#FDF2F4] dark:bg-[#2C161A] text-[#7A1F2B] dark:text-[#F0A8B3]'
                        : 'border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">{t('auth.adminNote')}</p>
            </div>
          )}

          {/* Google Sign-In */}
          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleAuth()}
                className="w-full px-4 py-2.5 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] disabled:opacity-60 cursor-pointer min-h-[40px]"
              >
                {loading ? t('common.loading') : t('auth.continueGoogle')}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#D9DDE1] dark:border-[#343A42]" />
                <span className="shrink mx-3 text-xs text-[#525860] dark:text-[#A3ABB4]">
                  {t('auth.orEmail')}
                </span>
                <div className="flex-grow border-t border-[#D9DDE1] dark:border-[#343A42]" />
              </div>
            </>
          )}

          {error && (
            <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] p-3.5 text-xs text-[#7A1F2B] dark:text-[#F0A8B3] leading-relaxed">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-3.5 text-xs text-[#1F5F3B] dark:text-[#7AD19D] leading-relaxed">
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('auth.fullNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t('auth.fullNamePlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('auth.phoneLabel')}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t('auth.phonePlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('auth.bloodGroupLabel')}
                  </label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value as BloodGroup | 'Unknown')}
                    className={inputClass}
                  >
                    <option value="Unknown">{t('auth.selectUnknown')}</option>
                    {ALL_BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('auth.cityLabel')}
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('auth.cityPlaceholder')}
                    className={inputClass}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('auth.emailLabel')}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('auth.emailPlaceholder')}
                className={inputClass}
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('auth.passwordLabel')}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('auth.passwordPlaceholder')}
                  className={inputClass}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-semibold border border-[#7A1F2B] disabled:opacity-60 cursor-pointer min-h-[40px]"
            >
              {loading
                ? t('common.loading')
                : mode === 'login'
                  ? t('auth.btnSignIn')
                  : mode === 'register'
                    ? t('auth.btnRegister')
                    : t('auth.btnReset')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
