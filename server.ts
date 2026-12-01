import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize server-side Gemini client with required User-Agent header
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
const hasConfiguredGeminiKey = Boolean(geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY');
const ai = hasConfiguredGeminiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

const RBC_COMPATIBLE_DONORS: Record<string, string[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

async function startServer() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'raktasetu-backend',
      timestamp: new Date().toISOString(),
    });
  });

  // Smart Blood Matching API
  app.post('/api/match-blood', createRateLimiter(60, 60_000), (req, res) => {
    const { requiredBloodGroup, userLat, userLng, radiusKm = 25, donors = [], banks = [] } =
      req.body || {};

    if (
      typeof requiredBloodGroup !== 'string' ||
      !RBC_COMPATIBLE_DONORS[requiredBloodGroup]
    ) {
      res.status(400).json({ error: 'Invalid or missing requiredBloodGroup.' });
      return;
    }

    const compatibleGroups = RBC_COMPATIBLE_DONORS[requiredBloodGroup];
    const hasOrigin =
      typeof userLat === 'number' &&
      Number.isFinite(userLat) &&
      typeof userLng === 'number' &&
      Number.isFinite(userLng);
    const maxRadius = Math.min(Math.max(Number(radiusKm) || 25, 1), 200);

    const matchedDonors = Array.isArray(donors)
      ? donors
          .filter(
            (d) =>
              d &&
              d.isAvailable === true &&
              compatibleGroups.includes(String(d.bloodGroup))
          )
          .map((d) => {
            const distanceKm =
              hasOrigin && typeof d.lat === 'number' && typeof d.lng === 'number'
                ? haversineKm(userLat, userLng, d.lat, d.lng)
                : null;
            return {
              uid: String(d.uid || ''),
              displayLabel: String(d.displayLabel || 'Registered Donor'),
              bloodGroup: String(d.bloodGroup),
              city: String(d.city || ''),
              exactMatch: d.bloodGroup === requiredBloodGroup,
              distanceKm,
            };
          })
          .filter((d) => d.distanceKm === null || d.distanceKm <= maxRadius)
          .sort((a, b) => {
            if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
            if (a.distanceKm !== null && b.distanceKm !== null) {
              return a.distanceKm - b.distanceKm;
            }
            return 0;
          })
      : [];

    const matchedBanks = Array.isArray(banks)
      ? banks
          .filter((b) => {
            if (!b || b.verificationStatus !== 'verified') return false;
            const groups: string[] = Array.isArray(b.availableBloodGroups)
              ? b.availableBloodGroups
              : [];
            return (
              groups.length === 0 ||
              groups.some((g) => compatibleGroups.includes(String(g)))
            );
          })
          .map((b) => {
            const distanceKm =
              hasOrigin && typeof b.lat === 'number' && typeof b.lng === 'number'
                ? haversineKm(userLat, userLng, b.lat, b.lng)
                : null;
            return {
              id: String(b.id || ''),
              name: String(b.name || ''),
              city: String(b.city || ''),
              address: String(b.address || ''),
              phone: String(b.phone || ''),
              availableBloodGroups: Array.isArray(b.availableBloodGroups)
                ? b.availableBloodGroups
                : [],
              distanceKm,
            };
          })
          .filter((b) => b.distanceKm === null || b.distanceKm <= maxRadius)
          .sort((a, b) => {
            if (a.distanceKm !== null && b.distanceKm !== null) {
              return a.distanceKm - b.distanceKm;
            }
            return 0;
          })
      : [];

    res.json({
      requiredBloodGroup,
      compatibleDonorGroups: compatibleGroups,
      matchedDonors,
      matchedBanks,
      medicalDisclaimer:
        'Potential matches must always be verified and cross-matched by a licensed blood bank or qualified medical professional prior to transfusion.',
    });
  });

  // RaktaSetu AI Assistant (Gemini API server-side endpoint)
  app.post('/api/chat', createRateLimiter(25, 60_000), async (req, res) => {
    try {
      const {
        message,
        history = [],
        language = 'auto',
        userLocation,
        nearbyFacilities = [],
        verifiedDirectory = [],
        stats,
      } = req.body || {};

      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      if (message.trim().length > 1500) {
        res.status(400).json({ error: 'Message exceeds maximum length of 1500 characters.' });
        return;
      }

      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-10)
            .filter(
              (item) =>
                item &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.text === 'string'
            )
            .map((item) => ({
              role: item.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: item.text.slice(0, 1200) }],
            }))
        : [];

      const safeLocation =
        userLocation &&
        typeof userLocation.lat === 'number' &&
        typeof userLocation.lng === 'number'
          ? {
              lat: Number(userLocation.lat.toFixed(5)),
              lng: Number(userLocation.lng.toFixed(5)),
              label: typeof userLocation.label === 'string' ? userLocation.label.slice(0, 120) : 'Current GPS location',
              source: userLocation.source === 'gps' ? 'Live GPS' : 'Selected Location',
            }
          : null;

      const safeFacilities = Array.isArray(nearbyFacilities)
        ? nearbyFacilities.slice(0, 12).map((f) => ({
            name: String(f.name || '').slice(0, 140),
            address: String(f.address || '').slice(0, 200),
            distanceKm: typeof f.distanceKm === 'number' ? f.distanceKm : null,
            phone: f.phone ? String(f.phone).slice(0, 30) : 'Not listed',
            category: String(f.category || 'hospital'),
            googleMapsUri: typeof f.googleMapsUri === 'string' ? f.googleMapsUri : '',
          }))
        : [];

      const safeDirectory = Array.isArray(verifiedDirectory)
        ? verifiedDirectory.slice(0, 10).map((b) => ({
            name: String(b.name || '').slice(0, 140),
            city: String(b.city || '').slice(0, 80),
            address: String(b.address || '').slice(0, 180),
            availableBloodGroups: Array.isArray(b.availableBloodGroups)
              ? b.availableBloodGroups
              : [],
          }))
        : [];

      const languageNames: Record<string, string> = {
        en: 'English',
        kn: 'Kannada (ಕನ್ನಡ)',
        hi: 'Hindi (हिंदी)',
        te: 'Telugu (తెలుగు)',
        ta: 'Tamil (தமிழ்)',
        ml: 'Malayalam (മലയാളം)',
        mr: 'Marathi (मराठी)',
      };
      const normalizedLang = typeof language === 'string' && languageNames[language] ? language : 'auto';
      const languageDirective =
        normalizedLang === 'auto'
          ? `LANGUAGE MODE: AUTO-DETECT. Detect the language of the user's latest message (supporting English, Kannada/ಕನ್ನಡ, Hindi/हिंदी, Telugu/తెలుగు, Tamil/தமிழ், Malayalam/മലയാളം, Marathi/मराठी). Respond strictly in the same language and native Unicode script as the user's latest message, and maintain that language consistently across follow-up turns unless the user switches languages.`
          : `LANGUAGE MODE: FORCED (${languageNames[normalizedLang]}). Respond ALWAYS and ENTIRELY in ${languageNames[normalizedLang]} using clear, natural native Unicode script (except blood group codes like O+, A-, AB+ and hospital proper names). Also write "actionLabel" in ${languageNames[normalizedLang]}.`;

      const systemInstruction = `You are RaktaSetu AI Assistant, a compassionate, precise healthcare coordination assistant for the RaktaSetu Blood Donation & Emergency Connectivity Platform.

${languageDirective}

STRICT SAFETY & ACCURACY RULES:
1. NEVER invent, guess, or fabricate hospital names, blood bank names, addresses, phone numbers, blood unit availability, or donor identities.
2. ONLY mention hospitals or blood banks that appear in the live GPS "nearbyFacilities" context or "verifiedDirectory" context provided below. If none are provided or location is missing, clearly tell the user that live location is needed (or no facilities were found within the current radius) and guide them to share GPS location or expand the radius on the Hospitals page.
3. For blood requests (e.g., "I need O positive blood in Davanagere" or equivalent in Kannada/Hindi/Telugu/Tamil/Malayalam/Marathi), identify the blood group and city, explain compatible donor blood types (e.g., O+ can receive O+ and O-), ask politely for any missing emergency request details (hospital name, units needed, urgency level, required date/time), and suggest opening the Emergency Blood Request page.
4. For "How can I become a donor?" (or equivalent in any supported language), explain basic eligibility (typically ages 18-65, healthy weight, adequate interval since last donation) and guide them to the Donor Registration page, noting that final medical eligibility is always determined by qualified medical personnel at the donation center.
5. Never provide medical diagnoses or replace emergency medical services. For acute medical emergencies, remind users to contact local emergency medical services / hospital emergency room immediately alongside submitting a RaktaSetu blood request.
6. Keep replies concise, well-structured, warm, and actionable (2-5 short paragraphs or bullet points). Keep "suggestedRoute" and "prefillBloodGroup" strictly in their canonical English/code formats ("home", "find-blood", "hospitals", "emergency-request", "donor-register", "awareness", "dashboard", and "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"), while translating "reply" and "actionLabel" into the active response language.

LIVE PLATFORM CONTEXT:
- User Location: ${safeLocation ? JSON.stringify(safeLocation) : 'Not shared yet'}
- Nearby Live GPS Hospitals & Blood Banks: ${safeFacilities.length > 0 ? JSON.stringify(safeFacilities) : 'None loaded for current location yet'}
- Verified RaktaSetu Blood Bank Directory: ${safeDirectory.length > 0 ? JSON.stringify(safeDirectory) : 'No verified directory entries loaded'}
- Platform Impact Stats: ${stats ? JSON.stringify(stats) : 'Available on Home/Dashboard'}`;

      const contents = [
        ...safeHistory,
        { role: 'user', parts: [{ text: message.trim() }] },
      ];

      let response;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  reply: {
                    type: Type.STRING,
                    description: 'Helpful, accurate response grounded strictly in provided context.',
                  },
                  suggestedRoute: {
                    type: Type.STRING,
                    description:
                      'Optional route to help user complete their task: one of home, find-blood, hospitals, emergency-request, donor-register, awareness, dashboard, or empty string.',
                  },
                  actionLabel: {
                    type: Type.STRING,
                    description:
                      'Short button label if suggestedRoute is set (e.g., Open Emergency Request).',
                  },
                  prefillBloodGroup: {
                    type: Type.STRING,
                    description:
                      'Detected blood group if mentioned (A+, A-, B+, B-, AB+, AB-, O+, O-) or empty string.',
                  },
                  prefillCity: {
                    type: Type.STRING,
                    description: 'Detected city name if mentioned or empty string.',
                  },
                },
                required: ['reply'],
              },
            },
          });
          lastErr = undefined;
          break;
        } catch (err: unknown) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : '';
          const status =
            typeof err === 'object' && err !== null && 'status' in err
              ? Number((err as { status?: unknown }).status)
              : NaN;
          const isTransient = status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE');
          if (!isTransient || attempt === 2) {
            throw err;
          }
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }

      if (lastErr || !response) {
        throw lastErr || new Error('Empty AI response');
      }

      const rawText = response.text?.trim() || '';
      if (!rawText) {
        res.status(502).json({
          error: 'The AI assistant returned an empty response. Please try asking again.',
        });
        return;
      }

      let parsed: {
        reply: string;
        suggestedRoute?: string;
        actionLabel?: string;
        prefillBloodGroup?: string;
        prefillCity?: string;
      };

      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { reply: rawText };
      }

      const validRoutes = new Set([
        'home',
        'find-blood',
        'hospitals',
        'emergency-request',
        'donor-register',
        'awareness',
        'dashboard',
      ]);
      const validBloodGroups = new Set(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);

      const suggestedAction =
        parsed.suggestedRoute && validRoutes.has(parsed.suggestedRoute) && parsed.actionLabel
          ? {
              label: parsed.actionLabel.slice(0, 64),
              route: parsed.suggestedRoute,
              ...(parsed.prefillBloodGroup && validBloodGroups.has(parsed.prefillBloodGroup)
                ? { prefillBloodGroup: parsed.prefillBloodGroup }
                : {}),
              ...(parsed.prefillCity ? { prefillCity: parsed.prefillCity.slice(0, 80) } : {}),
            }
          : undefined;

      res.json({
        reply: parsed.reply,
        suggestedAction,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI service error';
      const errStatus =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : NaN;
      const status =
        errStatus === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : errStatus === 403 || msg.includes('403') || msg.includes('PERMISSION_DENIED')
            ? 403
            : errStatus === 400 || msg.includes('400') || msg.includes('API_KEY_INVALID') || msg.includes('INVALID_ARGUMENT')
              ? 400
              : errStatus === 404 || msg.includes('404') || msg.includes('NOT_FOUND')
                ? 404
                : errStatus === 503 || msg.includes('503') || msg.includes('UNAVAILABLE')
                  ? 503
                  : msg.includes('fetch failed') || msg.includes('ECONNREFUSED') || msg.includes('ETIMEDOUT')
                    ? 502
                    : 500;
      const sanitizedReason = msg
        .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
        .slice(0, 180);
      console.error('RaktaSetu /api/chat error:', status, sanitizedReason);
      res.status(status).json({
        error:
          status === 429
            ? 'AI rate limit reached. Please wait a moment and try again.'
            : status === 400 || status === 403
              ? 'Please check your Gemini API key in Settings > Secrets.'
              : status === 503 || status === 502
                ? 'Gemini AI service is temporarily busy. Please try again in a moment.'
                : 'Unable to process AI request right now. Please try again in a moment.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-vite-client-ws-connect',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code.replace(
                /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
                'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };'
              );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RaktaSetu server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
