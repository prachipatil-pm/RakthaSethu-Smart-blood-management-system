import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  Globe,
  HelpCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { SUPPORTED_LANGUAGES } from '../i18n.ts';
import { db } from '../lib/firebase.ts';
import type {
  BloodGroup,
  ChatMessage,
  HospitalRecord,
  LanguageCode,
  PageRoute,
  PlatformStatsRecord,
} from '../types/raktasetu.ts';

interface ChatbotProps {
  onNavigate: (
    route: PageRoute,
    prefill?: { bloodGroup?: BloodGroup; city?: string }
  ) => void;
  verifiedHospitals: HospitalRecord[];
  stats: PlatformStatsRecord | null;
}

export const RaktaSetuChatbot: React.FC<ChatbotProps> = ({
  onNavigate,
  verifiedHospitals,
  stats,
}) => {
  const { t, i18n } = useTranslation();
  const { firebaseUser } = useAuth();
  const { location, nearbyPlaces, requestLiveGPS } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [chatLang, setChatLang] = useState<'auto' | LanguageCode>('auto');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: t('chatbot.welcomeMessage'),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conversationId] = useState(() => `chat_${Date.now()}`);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Update the initial greeting automatically when language switches before user has sent a message
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id.startsWith('welcome')) {
        return [{ ...prev[0], text: t('chatbot.welcomeMessage') }];
      }
      return prev;
    });
  }, [i18n.language, t]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView();
    }
  }, [messages, isLoading, isOpen]);

  const quickActions = [
    t('chatbot.quickFindBlood'),
    t('chatbot.quickNearbyHospitals'),
    t('chatbot.quickRequestBlood'),
    t('chatbot.quickFindBanks'),
    t('chatbot.quickHowDonate'),
    t('chatbot.quickEmergencyAssist'),
  ];

  const persistConversation = async (updatedMessages: ChatMessage[]) => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const firstUserMsg = updatedMessages.find((m) => m.role === 'user')?.text || 'RaktaSetu Chat';
      await setDoc(doc(db, 'chatbotConversations', conversationId), {
        id: conversationId,
        userUid: firebaseUser.uid,
        title: firstUserMsg.slice(0, 80),
        messages: updatedMessages.slice(-50).map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text.slice(0, 1500),
          timestamp: m.timestamp,
        })),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking history persistence
    }
  };

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setIsLoading(true);
    setErrorMsg(null);

    try {
      let activeLoc = location;
      if (
        !activeLoc &&
        /near me|nearby|closest|around me|ಹತ್ತಿರ|समीप|नजदीक|దగ్గర|அருகில்|സമീപ|जवळ/i.test(trimmed)
      ) {
        activeLoc = await requestLiveGPS();
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          language: chatLang,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          userLocation: activeLoc,
          nearbyFacilities: nearbyPlaces.slice(0, 10),
          verifiedDirectory: verifiedHospitals.slice(0, 10).map((h) => ({
            name: h.name,
            city: h.city,
            address: h.address,
            availableBloodGroups: h.availableBloodGroups || [],
          })),
          stats,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || t('chatbot.errFailed'));
      }

      const replyText =
        typeof data.reply === 'string' && data.reply.trim()
          ? data.reply.trim()
          : t('chatbot.errEmpty');

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedAction: data.suggestedAction,
      };

      const finalMessages = [...nextHistory, assistantMsg];
      setMessages(finalMessages);
      void persistConversation(finalMessages);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('chatbot.errFailed');
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const clearChat = () => {
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        text: t('chatbot.welcomeMessage'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setErrorMsg(null);
  };

  return (
    <>
      {/* Helpdesk Trigger Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label={t('chatbot.openAria')}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white border border-[#5A151E] text-sm font-medium"
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">{t('chatbot.buttonLabel')}</span>
        </button>
      )}

      {/* Official Helpdesk Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label={t('chatbot.title')}
          className="fixed inset-x-3 bottom-4 md:inset-x-auto md:bottom-4 md:right-4 md:w-[410px] h-[72vh] max-h-[600px] z-50 flex flex-col rounded-[3px] bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#252525] dark:border-[#343A42] overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#7A1F2B] text-white border-b border-[#5A151E] shrink-0">
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">{t('chatbot.title')}</h2>
              <p className="text-[11px] text-[#F2DCE0] truncate">
                {location
                  ? t('chatbot.subtitleLocation', { label: location.label || 'GPS' })
                  : t('chatbot.subtitleDefault')}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={clearChat}
                title={t('chatbot.clearTitle')}
                aria-label={t('chatbot.clearTitle')}
                className="p-1.5 rounded-[3px] text-[#F2DCE0] hover:text-white hover:bg-[#631822]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label={t('chatbot.closeAria')}
                className="p-1.5 rounded-[3px] text-[#F2DCE0] hover:text-white hover:bg-[#631822]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Chatbot Language Mode Bar */}
          <div className="px-3 py-2 bg-[#F5F6F7] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525860] dark:text-[#A3ACB7]">
              <Globe className="w-3.5 h-3.5 text-[#7A1F2B] dark:text-[#E598A3]" />
              <span>{t('chatbot.languageModeLabel')}</span>
            </span>
            <select
              aria-label={t('chatbot.languageModeLabel')}
              value={chatLang}
              onChange={(e) => setChatLang(e.target.value as 'auto' | LanguageCode)}
              className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#121417] px-2.5 py-1 text-xs font-medium text-[#252525] dark:text-[#ECEEF0] focus:border-[#7A1F2B] dark:focus:border-[#E598A3] focus:outline-none"
            >
              <option value="auto">{t('chatbot.autoDetectOption')}</option>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Actions & GPS strip */}
          <div className="px-3 py-2 bg-[#FFFFFF] dark:bg-[#1B1E23] border-b border-[#D9DDE1] dark:border-[#343A42] shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {!location && (
                <button
                  type="button"
                  onClick={() => void requestLiveGPS()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] bg-[#FDF2F4] dark:bg-[#2D171B] border border-[#E3BFC4] dark:border-[#5C2A32] text-[#7A1F2B] dark:text-[#E598A3] text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  {t('chatbot.shareGps')}
                </button>
              )}
              {quickActions.map((action) => (
                <button
                  key={action}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void sendMessage(action)}
                  className="px-2.5 py-1.5 rounded-[3px] bg-[#F5F6F7] dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-medium whitespace-nowrap shrink-0 hover:bg-[#EEF0F3] dark:hover:bg-[#2D323A] disabled:opacity-50"
                >
                  {action}
                </button>
              ))}
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F5F6F7] dark:bg-[#121417]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-[3px] px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap border ${
                      isUser
                        ? 'bg-[#7A1F2B] border-[#631822] text-white'
                        : 'bg-[#FFFFFF] dark:bg-[#1B1E23] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  {msg.suggestedAction && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(msg.suggestedAction!.route, {
                          bloodGroup: msg.suggestedAction!.prefillBloodGroup,
                          city: msg.suggestedAction!.prefillCity,
                        });
                        setIsOpen(false);
                      }}
                      className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-medium"
                    >
                      <span>{msg.suggestedAction.label}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <span className="mt-1 text-[10px] text-[#525860] dark:text-[#A3ACB7] tabular-nums">
                    {msg.timestamp}
                  </span>
                </div>
              );
            })}

            {isLoading && (
              <div className="flex items-start">
                <div className="inline-flex items-center rounded-[3px] bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] px-3 py-2 text-xs font-medium text-[#525860] dark:text-[#A3ACB7]">
                  <span>{t('chatbot.thinking')}</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2D171B] border border-[#E3BFC4] dark:border-[#5C2A32] px-3 py-2 text-xs text-[#7A1F2B] dark:text-[#E598A3]">
                {errorMsg}
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-[#FFFFFF] dark:bg-[#1B1E23] border-t border-[#D9DDE1] dark:border-[#343A42] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('chatbot.inputPlaceholder')}
              disabled={isLoading}
              className="flex-1 min-w-0 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6B7280] focus:border-[#7A1F2B] dark:focus:border-[#E598A3] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              aria-label={t('chatbot.sendAria')}
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white disabled:opacity-40 shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
