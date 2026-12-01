import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  BloodGroup,
  DonorRecord,
  NotificationRecord,
  UserProfile,
  UserRole,
} from '../types/raktasetu.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  donorProfile: DonorRecord | null;
  notifications: NotificationRecord[];
  unreadCount: number;
  authReady: boolean;
  isAdmin: boolean;
  signInWithGoogle: (preferredRole?: UserRole) => Promise<void>;
  registerWithEmail: (params: {
    email: string;
    password: string;
    fullName: string;
    phone: string;
    role: UserRole;
    bloodGroup: BloodGroup | 'Unknown';
    city: string;
  }) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  sendResetPasswordEmail: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  logout: () => Promise<void>;
  updateUserProfile: (
    patch: Partial<
      Pick<
        UserProfile,
        | 'fullName'
        | 'phone'
        | 'bloodGroup'
        | 'city'
        | 'lat'
        | 'lng'
        | 'preferredTheme'
        | 'preferredLanguage'
      >
    >
  ) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = 'malluchinagundi2006@gmail.com';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [donorProfile, setDonorProfile] = useState<DonorRecord | null>(null);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setDonorProfile(null);
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      // Ensure user profile exists in Firestore
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const isBootstrapAdmin =
            user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
          const initialProfile = {
            uid: user.uid,
            fullName: user.displayName || user.email?.split('@')[0] || 'RaktaSetu User',
            email: user.email || '',
            role: isBootstrapAdmin ? 'admin' : 'patient',
            bloodGroup: 'Unknown',
            city: '',
            emailVerified: user.emailVerified,
            verified: isBootstrapAdmin,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, initialProfile);
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
        } catch {
          // Logged by handleFirestoreError; keep authReady unblocked
        }
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubAuth();
  }, []);

  // Attach real-time Firestore listeners only once authenticated
  useEffect(() => {
    if (!firebaseUser) return;

    const userPath = `users/${firebaseUser.uid}`;
    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, userPath);
        } catch {
          // Non-fatal: logged with FirestoreErrorInfo
        }
      }
    );

    const donorPath = `donors/${firebaseUser.uid}`;
    const unsubDonor = onSnapshot(
      doc(db, 'donors', firebaseUser.uid),
      (snap) => {
        setDonorProfile(snap.exists() ? (snap.data() as DonorRecord) : null);
      },
      (error) => {
        if (error.message.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(error, OperationType.GET, donorPath);
          } catch {
            // Non-fatal: logged with FirestoreErrorInfo
          }
        }
      }
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid)
    );
    const unsubNotif = onSnapshot(
      notifQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as NotificationRecord)
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setNotifications(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'notifications');
        } catch {
          // Non-fatal: logged with FirestoreErrorInfo
        }
      }
    );

    return () => {
      unsubUser();
      unsubDonor();
      unsubNotif();
    };
  }, [firebaseUser]);

  const signInWithGoogle = useCallback(async (preferredRole: UserRole = 'patient') => {
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;
    const userRef = doc(db, 'users', user.uid);
    const existing = await getDoc(userRef);
    const safeRole: UserRole =
      user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified
        ? 'admin'
        : preferredRole === 'admin'
          ? 'patient'
          : preferredRole;

    if (!existing.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        fullName: user.displayName || 'RaktaSetu Member',
        email: user.email || '',
        role: safeRole,
        bloodGroup: 'Unknown',
        city: '',
        emailVerified: user.emailVerified,
        verified: safeRole === 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }, []);

  const registerWithEmail = useCallback(
    async (params: {
      email: string;
      password: string;
      fullName: string;
      phone: string;
      role: UserRole;
      bloodGroup: BloodGroup | 'Unknown';
      city: string;
    }) => {
      const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
      await updateProfile(cred.user, { displayName: params.fullName });
      await sendEmailVerification(cred.user);

      const safeRole: UserRole = params.role === 'admin' ? 'patient' : params.role;
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        fullName: params.fullName.trim(),
        email: params.email.trim(),
        phone: params.phone.trim(),
        role: safeRole,
        bloodGroup: params.bloodGroup,
        city: params.city.trim(),
        emailVerified: false,
        verified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    []
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const sendResetPasswordEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Not signed in.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthUser = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const verified = auth.currentUser.emailVerified;
    if (verified) {
      await auth.currentUser.getIdToken(true);
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        emailVerified: true,
        updatedAt: serverTimestamp(),
      });
    }
    setFirebaseUser(auth.currentUser);
    return verified;
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const updateUserProfile = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfile,
          | 'fullName'
          | 'phone'
          | 'bloodGroup'
          | 'city'
          | 'lat'
          | 'lng'
          | 'preferredTheme'
          | 'preferredLanguage'
        >
      >
    ) => {
      if (!firebaseUser) throw new Error('Sign in required.');
      const userRef = doc(db, 'users', firebaseUser.uid);
      try {
        await updateDoc(userRef, {
          ...patch,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser]
  );

  const markNotificationRead = useCallback(async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        read: true,
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
      } catch {
        // Non-fatal UI logging
      }
    }
  }, []);

  const isAdmin = Boolean(
    firebaseUser?.emailVerified &&
      (firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL || profile?.role === 'admin')
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        donorProfile,
        notifications,
        unreadCount,
        authReady,
        isAdmin,
        signInWithGoogle,
        registerWithEmail,
        loginWithEmail,
        sendResetPasswordEmail,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
        updateUserProfile,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
