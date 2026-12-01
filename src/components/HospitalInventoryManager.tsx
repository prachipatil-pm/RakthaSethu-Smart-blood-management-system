import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type { BloodGroup, BloodInventoryMap, HospitalRecord } from '../types/raktasetu.ts';
import {
  ALL_BLOOD_GROUPS,
  AVAILABILITY_NOT_CONFIRMED_TEXT,
  formatInventoryTimestamp,
  getAvailableGroupsFromInventory,
} from '../utils/bloodCompatibility.ts';

interface HospitalInventoryManagerProps {
  onNavigateToRegister?: () => void;
  onNavigateToAuth?: () => void;
  onInventorySaved?: () => void;
}

export const HospitalInventoryManager: React.FC<HospitalInventoryManagerProps> = ({
  onNavigateToRegister,
  onNavigateToAuth,
  onInventorySaved,
}) => {
  const { firebaseUser, isAdmin } = useAuth();

  const [facilities, setFacilities] = useState<HospitalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('');
  const [draftUnits, setDraftUnits] = useState<Record<BloodGroup, string>>({
    'O-': '',
    'O+': '',
    'A-': '',
    'A+': '',
    'B-': '',
    'B+': '',
    'AB-': '',
    'AB+': '',
  });
  const [addGroupSelection, setAddGroupSelection] = useState<BloodGroup>('O+');
  const [addGroupUnits, setAddGroupUnits] = useState<string>('1');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadManagedFacilities = async () => {
    if (!firebaseUser) {
      setFacilities([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const snap = isAdmin
        ? await getDocs(collection(db, 'hospitals'))
        : await getDocs(
            query(collection(db, 'hospitals'), where('ownerUid', '==', firebaseUser.uid))
          );

      const list = snap.docs
        .map((d) => d.data() as HospitalRecord)
        .sort((a, b) => a.name.localeCompare(b.name));

      setFacilities(list);
      setSelectedHospitalId((prev) =>
        prev && list.some((h) => h.id === prev) ? prev : list[0]?.id || ''
      );
    } catch (err) {
      setErrorMsg('Unable to load hospital inventory records from the database.');
      try {
        handleFirestoreError(err, OperationType.LIST, 'hospitals');
      } catch {
        // Handled cleanly in UI
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadManagedFacilities();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser, isAdmin]);

  const selectedHospital = useMemo(
    () => facilities.find((h) => h.id === selectedHospitalId) || null,
    [facilities, selectedHospitalId]
  );

  useEffect(() => {
    if (!selectedHospital) return;
    const inv = selectedHospital.bloodInventory || {};
    const nextDraft: Record<BloodGroup, string> = {
      'O-': inv['O-'] !== undefined ? String(inv['O-']) : '',
      'O+': inv['O+'] !== undefined ? String(inv['O+']) : '',
      'A-': inv['A-'] !== undefined ? String(inv['A-']) : '',
      'A+': inv['A+'] !== undefined ? String(inv['A+']) : '',
      'B-': inv['B-'] !== undefined ? String(inv['B-']) : '',
      'B+': inv['B+'] !== undefined ? String(inv['B+']) : '',
      'AB-': inv['AB-'] !== undefined ? String(inv['AB-']) : '',
      'AB+': inv['AB+'] !== undefined ? String(inv['AB+']) : '',
    };
    setDraftUnits(nextDraft);
    setFeedback(null);
    setErrorMsg(null);
  }, [selectedHospital]);

  const handleUnitChange = (bg: BloodGroup, rawValue: string) => {
    if (rawValue === '') {
      setDraftUnits((prev) => ({ ...prev, [bg]: '' }));
      return;
    }
    const cleaned = rawValue.replace(/[^0-9]/g, '');
    const parsed = Math.min(10000, Math.max(0, Number(cleaned)));
    setDraftUnits((prev) => ({ ...prev, [bg]: Number.isFinite(parsed) ? String(parsed) : '0' }));
  };

  const handleStepUnits = (bg: BloodGroup, delta: number) => {
    setDraftUnits((prev) => {
      const current = prev[bg] === '' ? 0 : Math.max(0, parseInt(prev[bg], 10) || 0);
      const next = Math.min(10000, Math.max(0, current + delta));
      return { ...prev, [bg]: String(next) };
    });
  };

  const handleQuickAddGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.min(10000, Math.max(0, parseInt(addGroupUnits, 10) || 0));
    setDraftUnits((prev) => ({ ...prev, [addGroupSelection]: String(parsed) }));
    setFeedback(
      `Staged ${addGroupSelection} with ${parsed} ${parsed === 1 ? 'unit' : 'units'}. Click "Save Inventory & Update Timestamp" to publish.`
    );
  };

  const persistInventory = async (
    nextInventory: BloodInventoryMap,
    successMessage: string
  ) => {
    if (!firebaseUser || !selectedHospital) return;
    if (!firebaseUser.emailVerified) {
      setErrorMsg('Please verify your email address before updating hospital blood inventory.');
      return;
    }

    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const availableGroups = getAvailableGroupsFromInventory(nextInventory);
      const batch = writeBatch(db);

      batch.update(doc(db, 'hospitals', selectedHospital.id), {
        bloodInventory: nextInventory,
        availableBloodGroups: availableGroups,
        inventoryUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Keep linked blood bank record synchronized if one exists
      const linkedBankId = `bank_${selectedHospital.id}`;
      try {
        const bankSnap = await getDoc(doc(db, 'bloodBanks', linkedBankId));
        if (bankSnap.exists()) {
          batch.update(doc(db, 'bloodBanks', linkedBankId), {
            bloodInventory: nextInventory,
            availableBloodGroups: availableGroups,
            unitsConfirmed: availableGroups.length > 0,
            inventoryUpdatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal if linked bloodBank does not exist yet (e.g., pending verification)
      }

      await batch.commit();
      await loadManagedFacilities();
      onInventorySaved?.();
      setFeedback(successMessage);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to save blood inventory. Ensure you are authorized for this facility.'
      );
      try {
        handleFirestoreError(err, OperationType.UPDATE, `hospitals/${selectedHospital.id}`);
      } catch {
        // Handled cleanly in UI
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHospital) return;

    const sanitized: BloodInventoryMap = {};
    ALL_BLOOD_GROUPS.forEach((bg) => {
      const raw = draftUnits[bg].trim();
      if (raw !== '') {
        const num = Math.floor(Number(raw));
        if (Number.isFinite(num) && num >= 0 && num <= 10000) {
          sanitized[bg] = num;
        }
      }
    });

    await persistInventory(
      sanitized,
      `Blood inventory for ${selectedHospital.name} saved and timestamp updated.`
    );
  };

  const handleMarkAllUnavailable = async () => {
    if (!selectedHospital) return;
    const zeroInventory: BloodInventoryMap = {
      'O-': 0,
      'O+': 0,
      'A-': 0,
      'A+': 0,
      'B-': 0,
      'B+': 0,
      'AB-': 0,
      'AB+': 0,
    };
    setDraftUnits({
      'O-': '0',
      'O+': '0',
      'A-': '0',
      'A+': '0',
      'B-': '0',
      'B+': '0',
      'AB-': '0',
      'AB+': '0',
    });
    await persistInventory(
      zeroInventory,
      `All blood groups for ${selectedHospital.name} marked unavailable (0 units) and timestamp updated.`
    );
  };

  const totalDraftUnits = useMemo(() => {
    return ALL_BLOOD_GROUPS.reduce((sum, bg) => {
      const n = parseInt(draftUnits[bg], 10);
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
  }, [draftUnits]);

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-1.5 text-sm text-[#252525] dark:text-[#ECEEF0] focus:border-[#7A1F2B] focus:outline-none min-h-[36px]';

  if (!firebaseUser) {
    return (
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
          Hospital Blood Inventory Management
        </h2>
        <p className="text-xs text-[#525860] dark:text-[#A3ABB4] max-w-2xl leading-relaxed">
          Authorized hospital and blood centre staff must sign in with a verified account to add
          blood groups, update unit counts, mark inventory unavailable, and publish verified
          inventory timestamps.
        </p>
        {onNavigateToAuth && (
          <button
            type="button"
            onClick={onNavigateToAuth}
            className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] cursor-pointer"
          >
            Sign In as Hospital Staff
          </button>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 text-xs text-[#525860] dark:text-[#A3ABB4]">
        Loading authorized hospital records...
      </div>
    );
  }

  if (facilities.length === 0) {
    return (
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
          No Registered Hospital Linked to Your Account
        </h2>
        <p className="text-xs text-[#525860] dark:text-[#A3ABB4] max-w-2xl leading-relaxed">
          To publish live blood unit availability on the RaktaSetu directory and GPS map, first
          register your hospital or blood centre with its official licence number. Only real,
          staff-entered database records are shown to patients.
        </p>
        {onNavigateToRegister && (
          <button
            type="button"
            onClick={onNavigateToRegister}
            className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] cursor-pointer"
          >
            Register Hospital / Blood Centre
          </button>
        )}
      </div>
    );
  }

  const lastUpdatedStr = selectedHospital
    ? formatInventoryTimestamp(selectedHospital.inventoryUpdatedAt)
    : null;

  return (
    <div className="space-y-5">
      {/* Facility Selector & Authorization Header */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
        <div className="bg-[#7A1F2B] text-white px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Hospital Blood Inventory Management</h2>
            <p className="text-xs text-[#F3D5D9]">
              Authorized staff updates write directly to Firestore with server-verified timestamps.
            </p>
          </div>
          {isAdmin && (
            <span className="text-[11px] font-semibold bg-[#5A151E] border border-[#9E424F] px-2.5 py-1 rounded-[3px] self-start sm:self-auto">
              Admin Access ({facilities.length} Facilities)
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          {!firebaseUser.emailVerified && (
            <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-3.5 text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
              Email verification is required before saving blood inventory changes. Please verify
              your email in your Dashboard.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-6">
              <label
                htmlFor="inv-facility-select"
                className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
              >
                Select Hospital / Blood Centre
              </label>
              <select
                id="inv-facility-select"
                value={selectedHospitalId}
                onChange={(e) => setSelectedHospitalId(e.target.value)}
                className={inputClass}
              >
                {facilities.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.city}) — {h.verificationStatus.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {selectedHospital && (
              <div className="md:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div className="border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] rounded-[3px] p-2.5">
                  <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">Status</div>
                  <div
                    className={`font-bold capitalize mt-0.5 ${
                      selectedHospital.verificationStatus === 'verified'
                        ? 'text-[#1F5F3B] dark:text-[#7AD19D]'
                        : selectedHospital.verificationStatus === 'rejected'
                          ? 'text-[#7A1F2B] dark:text-[#F0A8B3]'
                          : 'text-[#7A4F0B] dark:text-[#E8C47A]'
                    }`}
                  >
                    {selectedHospital.verificationStatus}
                  </div>
                </div>
                <div className="border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] rounded-[3px] p-2.5">
                  <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">Total Units</div>
                  <div className="font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] mt-0.5 tabular-nums">
                    {totalDraftUnits} units
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1 border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] rounded-[3px] p-2.5">
                  <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                    Last Updated
                  </div>
                  <div className="font-mono text-[11px] font-semibold text-[#252525] dark:text-[#ECEEF0] mt-0.5">
                    {lastUpdatedStr || 'Not recorded'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {selectedHospital && selectedHospital.verificationStatus !== 'verified' && (
            <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-3 text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
              This facility is currently <strong>{selectedHospital.verificationStatus}</strong>. You
              can record and update real inventory now; it will appear publicly on the GPS Blood
              Availability Map once verified by RaktaSetu administration.
            </div>
          )}

          {feedback && (
            <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-3 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
              {feedback}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] p-3 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      {selectedHospital && (
        <>
          {/* Quick Add / Set Blood Group Bar */}
          <form
            onSubmit={handleQuickAddGroup}
            className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-4"
          >
            <div className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0] mb-3">
              Add or Set Blood Group Stock
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-4">
                <label
                  htmlFor="add-bg-select"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1"
                >
                  Blood Group
                </label>
                <select
                  id="add-bg-select"
                  value={addGroupSelection}
                  onChange={(e) => setAddGroupSelection(e.target.value as BloodGroup)}
                  className={`${inputClass} font-mono font-bold`}
                >
                  {ALL_BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label
                  htmlFor="add-bg-units"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1"
                >
                  Available Units (Packed RBC)
                </label>
                <input
                  id="add-bg-units"
                  type="number"
                  min={0}
                  max={10000}
                  value={addGroupUnits}
                  onChange={(e) => setAddGroupUnits(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div className="sm:col-span-4">
                <button
                  type="submit"
                  className="w-full px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold min-h-[36px] cursor-pointer"
                >
                  Set Blood Group Units
                </button>
              </div>
            </div>
          </form>

          {/* Structured Government-Style Blood Inventory Table */}
          <form
            onSubmit={handleSaveInventory}
            className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
          >
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  Verified Unit Stock Table — {selectedHospital.name}
                </h3>
                <p className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                  {selectedHospital.address}, {selectedHospital.city} · Phone:{' '}
                  {selectedHospital.phone}
                </p>
              </div>
              <button
                type="button"
                disabled={saving || !firebaseUser.emailVerified}
                onClick={() => void handleMarkAllUnavailable()}
                className="px-3 py-1.5 rounded-[3px] bg-white dark:bg-[#1B1E23] hover:bg-[#FDF2F4] text-[#7A1F2B] dark:text-[#F0A8B3] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold disabled:opacity-50 cursor-pointer self-start sm:self-auto"
              >
                Mark Entire Inventory Unavailable
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F8F9FA] dark:bg-[#20242A] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Blood Group
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Status
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Available Units
                    </th>
                    <th className="py-2.5 px-4 font-semibold">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {ALL_BLOOD_GROUPS.map((bg) => {
                    const raw = draftUnits[bg];
                    const unitsNum = raw === '' ? null : parseInt(raw, 10);
                    const isAvailable = unitsNum !== null && Number.isFinite(unitsNum) && unitsNum > 0;
                    const isExplicitZero = unitsNum === 0;

                    return (
                      <tr
                        key={bg}
                        className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                      >
                        <td className="py-2.5 px-4 font-mono text-sm font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          {bg}
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          {isAvailable ? (
                            <span className="font-semibold text-[#1F5F3B] dark:text-[#7AD19D]">
                              Available ({unitsNum} {unitsNum === 1 ? 'unit' : 'units'})
                            </span>
                          ) : isExplicitZero ? (
                            <span className="font-semibold text-[#7A4F0B] dark:text-[#E8C47A]">
                              Unavailable (0 units)
                            </span>
                          ) : (
                            <span className="text-[#525860] dark:text-[#A3ABB4]">
                              {AVAILABILITY_NOT_CONFIRMED_TEXT}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div className="flex items-center gap-1.5 max-w-[190px]">
                            <button
                              type="button"
                              onClick={() => handleStepUnits(bg, -1)}
                              aria-label={`Decrease ${bg} units`}
                              className="w-8 h-8 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] font-bold hover:bg-[#F5F6F7] cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10000}
                              value={raw}
                              onChange={(e) => handleUnitChange(bg, e.target.value)}
                              placeholder="Not set"
                              aria-label={`${bg} available units`}
                              className="w-24 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-2.5 py-1 text-center font-mono text-xs font-bold text-[#252525] dark:text-[#ECEEF0] tabular-nums focus:border-[#7A1F2B] focus:outline-none h-8"
                            />
                            <button
                              type="button"
                              onClick={() => handleStepUnits(bg, 1)}
                              aria-label={`Increase ${bg} units`}
                              className="w-8 h-8 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] font-bold hover:bg-[#F5F6F7] cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftUnits((prev) => ({
                                ...prev,
                                [bg]: '0',
                              }))
                            }
                            className="px-2.5 py-1 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] text-[#252525] dark:text-[#ECEEF0] text-[11px] font-semibold cursor-pointer"
                          >
                            Mark Unavailable (0)
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-4 bg-[#F5F6F7] dark:bg-[#121417] border-t border-[#D9DDE1] dark:border-[#343A42] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                Enter exact physical unit counts only. Leave a blood group blank if stock has not
                been audited; set to 0 when depleted.
              </p>
              <button
                type="submit"
                disabled={saving || !firebaseUser.emailVerified}
                className="px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Inventory & Update Timestamp'}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
};
