import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { ALL_BLOOD_GROUPS } from '../utils/bloodCompatibility.ts';
import type { BloodGroup, PageRoute } from '../types/raktasetu.ts';

export const DonorRegisterPage: React.FC<{ onNavigate: (route: PageRoute) => void }> = ({
  onNavigate,
}) => {
  const { t } = useTranslation();
  const { firebaseUser, profile, donorProfile } = useAuth();
  const { location, requestLiveGPS } = useLocation();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [age, setAge] = useState(donorProfile?.age ? String(donorProfile.age) : '24');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [email, setEmail] = useState(profile?.email || firebaseUser?.email || '');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>(
    donorProfile?.bloodGroup ||
      (profile?.bloodGroup && profile.bloodGroup !== 'Unknown' ? profile.bloodGroup : 'O+')
  );
  const [city, setCity] = useState(donorProfile?.city || profile?.city || '');
  const [isAvailable, setIsAvailable] = useState(donorProfile?.isAvailable ?? true);
  const [preferredContactMethod, setPreferredContactMethod] = useState<
    'in_app' | 'hospital_relay' | 'email_relay'
  >(donorProfile?.preferredContactMethod || 'in_app');
  const [lastDonationDate, setLastDonationDate] = useState(donorProfile?.lastDonationDate || '');

  const [weightOk, setWeightOk] = useState(false);
  const [intervalOk, setIntervalOk] = useState(false);
  const [healthOk, setHealthOk] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName((prev) => prev || profile.fullName);
      setPhone((prev) => prev || profile.phone || '');
      setEmail((prev) => prev || profile.email);
      setCity((prev) => prev || profile.city || '');
    }
  }, [profile]);

  const parsedAge = Number(age);
  const ageEligible = Number.isInteger(parsedAge) && parsedAge >= 18 && parsedAge <= 65;
  const allEligibilityChecked = ageEligible && weightOk && intervalOk && healthOk;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!firebaseUser) {
      onNavigate('auth');
      return;
    }

    if (!firebaseUser.emailVerified) {
      setError(t('donorRegister.errVerifyEmail'));
      return;
    }

    if (!ageEligible) {
      setError(t('donorRegister.errAge'));
      return;
    }

    if (!weightOk || !intervalOk || !healthOk) {
      setError(t('donorRegister.errChecks'));
      return;
    }

    if (!city.trim() || !phone.trim() || !fullName.trim()) {
      setError(t('donorRegister.errRequiredFields'));
      return;
    }

    setSaving(true);
    try {
      const parts = fullName.trim().split(/\s+/);
      const displayLabel =
        parts.length > 1
          ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
          : `${parts[0].slice(0, 12)}`;

      const donorPayload = {
        uid: firebaseUser.uid,
        displayLabel,
        age: parsedAge,
        bloodGroup,
        city: city.trim(),
        ...(location ? { lat: location.lat, lng: location.lng } : {}),
        isAvailable,
        preferredContactMethod,
        eligibilityConfirmed: true,
        ...(lastDonationDate ? { lastDonationDate } : {}),
        totalDonations: donorProfile?.totalDonations ?? 0,
        verified: donorProfile?.verified ?? false,
        createdAt: donorProfile?.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'donors', firebaseUser.uid), donorPayload);

      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        fullName: fullName.trim(),
        phone: phone.trim(),
        bloodGroup,
        city: city.trim(),
        ...(location ? { lat: location.lat, lng: location.lng } : {}),
        updatedAt: serverTimestamp(),
      });

      setSuccess(true);
    } catch (err: unknown) {
      setError(t('donorRegister.errSaveFailed'));
      try {
        handleFirestoreError(err, OperationType.WRITE, `donors/${firebaseUser.uid}`);
      } catch {
        // Logged cleanly
      }
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-1">
        <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
          Voluntary Blood Donor Registry
        </p>
        <h1 className="font-display text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
          {t('donorRegister.title')}
        </h1>
        <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] max-w-3xl leading-relaxed">
          {t('donorRegister.subtitle')}
        </p>
      </div>

      {!firebaseUser && (
        <div className="bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] rounded-[3px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
            {t('donorRegister.signInPrompt')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            {t('donorRegister.signInBtn')}
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
      >
        <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
          <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
            Donor Particulars & Eligibility Declaration
          </h2>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.fullNameLabel')}
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t('donorRegister.fullNamePlaceholder')}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.ageLabel')}
              </label>
              <input
                type="number"
                required
                min={16}
                max={85}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
              {!ageEligible && age !== '' && (
                <p className="mt-1 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
                  {t('donorRegister.ageError')}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.phoneLabel')}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t('donorRegister.phonePlaceholder')}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.emailLabel')}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!!firebaseUser?.email}
                className="w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#24282F] px-3 py-2 text-sm text-[#525860] dark:text-[#A3ABB4] min-h-[38px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.bloodGroupLabel')}
              </label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                className={`${inputClass} font-mono font-semibold`}
              >
                {ALL_BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.cityLabel')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={t('donorRegister.cityPlaceholder')}
                  className={`${inputClass} flex-1`}
                />
                <button
                  type="button"
                  onClick={() => void requestLiveGPS()}
                  className="px-3 py-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] whitespace-nowrap cursor-pointer min-h-[38px]"
                >
                  {location ? t('donorRegister.gpsLinked') : t('donorRegister.useGps')}
                </button>
              </div>
              {location && (
                <p className="mt-1 text-[11px] text-[#525860] dark:text-[#A3ABB4] font-mono tabular-nums">
                  {t('donorRegister.coordsAttached', {
                    lat: location.lat.toFixed(4),
                    lng: location.lng.toFixed(4),
                  })}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.contactMethodLabel')}
              </label>
              <select
                value={preferredContactMethod}
                onChange={(e) =>
                  setPreferredContactMethod(
                    e.target.value as 'in_app' | 'hospital_relay' | 'email_relay'
                  )
                }
                className={inputClass}
              >
                <option value="in_app">{t('contactMethod.in_app')}</option>
                <option value="hospital_relay">{t('contactMethod.hospital_relay')}</option>
                <option value="email_relay">{t('contactMethod.email_relay')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                {t('donorRegister.lastDonationLabel')}
              </label>
              <input
                type="date"
                value={lastDonationDate}
                onChange={(e) => setLastDonationDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Availability Selection */}
          <div className="rounded-[3px] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] p-4">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7A1F2B]"
              />
              <div>
                <div className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('donorRegister.availabilityTitle')}
                </div>
                <div className="text-xs text-[#525860] dark:text-[#A3ABB4] mt-0.5">
                  {t('donorRegister.availabilityDesc')}
                </div>
              </div>
            </label>
          </div>

          {/* Mandatory Eligibility Declarations */}
          <div className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] p-4 space-y-3">
            <div>
              <h3 className="text-xs font-bold text-[#7A1F2B] dark:text-[#E598A3]">
                {t('donorRegister.eligibilityTitle')}
              </h3>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] mt-1">
                {t('donorRegister.eligibilityDesc')}
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#252525] dark:text-[#ECEEF0] cursor-pointer">
              <input
                type="checkbox"
                checked={weightOk}
                onChange={(e) => setWeightOk(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7A1F2B]"
              />
              <span>{t('donorRegister.checkWeight')}</span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#252525] dark:text-[#ECEEF0] cursor-pointer">
              <input
                type="checkbox"
                checked={intervalOk}
                onChange={(e) => setIntervalOk(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7A1F2B]"
              />
              <span>{t('donorRegister.checkInterval')}</span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-[#252525] dark:text-[#ECEEF0] cursor-pointer">
              <input
                type="checkbox"
                checked={healthOk}
                onChange={(e) => setHealthOk(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#7A1F2B]"
              />
              <span>{t('donorRegister.checkHealth')}</span>
            </label>
          </div>

          {error && (
            <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] p-3.5 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
              {error}
            </div>
          )}

          {success && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-4 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
              <span>{t('donorRegister.successMsg')}</span>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="px-3.5 py-1.5 rounded-[3px] bg-[#1F5F3B] text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
              >
                {t('donorRegister.goToDashboard')}
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A] flex justify-end">
            <button
              type="submit"
              disabled={saving || !firebaseUser || !allEligibilityChecked}
              className="px-6 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-semibold border border-[#7A1F2B] disabled:opacity-50 cursor-pointer min-h-[40px]"
            >
              {saving
                ? t('common.saving')
                : donorProfile
                  ? t('donorRegister.btnUpdate')
                  : t('donorRegister.btnComplete')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
