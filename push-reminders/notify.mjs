// Free daily reminder sender for RiVL.
// Required env secrets:
//   FIREBASE_SERVICE_ACCOUNT  - service account JSON for the rivl-75108 project
//   VAPID_PRIVATE_KEY         - private half of the VAPID key pair (never commit)
//   VAPID_SUBJECT             - contact for the push service, e.g. mailto:you@example.com
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BFRWEGwfeaik3rCySEq8xOdSLcbR2eSTCnjn_vUb3aYJ6Wl8hCB4FPfwGGxu0X7gDtVAf9b9BVurve8Hz6orDlo';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || '';
const SERVICE_ACCOUNT = process.env.FIREBASE_SERVICE_ACCOUNT || '';

if (!VAPID_PRIVATE_KEY || !SERVICE_ACCOUNT) {
  console.error('Missing FIREBASE_SERVICE_ACCOUNT or VAPID_PRIVATE_KEY secrets.');
  process.exit(1);
}

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
initializeApp({ credential: cert(JSON.parse(SERVICE_ACCOUNT)) });
const db = getFirestore();

function localNow(tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const get = (type) => parts.find((part) => part.type === type)?.value || '';
    const hour = Number(get('hour')) % 24;
    const minute = Number(get('minute'));
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: hour * 60 + minute
    };
  } catch (_) {
    return null;
  }
}

function dueNow(reminder, now) {
  if (!now) return false;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(reminder.time || '');
  if (!match) return false;
  const target = Number(match[1]) * 60 + Number(match[2]);
  if (now.minutes < target) return false;
  if (reminder.lastSent === now.dateKey) return false;
  return true;
}

async function run() {
  const snapshot = await db.collection('users').where('reminder.enabled', '==', true).get();
  const nowByTz = new Map();
  let sent = 0;
  let skipped = 0;
  let removed = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const reminder = data.reminder;
    const subscription = reminder?.subscription;
    if (!reminder || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      skipped += 1;
      continue;
    }
    if (!reminder.tz) {
      skipped += 1;
      continue;
    }
    if (!nowByTz.has(reminder.tz)) nowByTz.set(reminder.tz, localNow(reminder.tz));
    const now = nowByTz.get(reminder.tz);
    if (!dueNow(reminder, now)) {
      skipped += 1;
      continue;
    }

    const day = data.days?.[now.dateKey];
    const xp = Number(day?.xp) || 0;
    if (xp > 0 || day?.restDay) {
      skipped += 1;
      continue;
    }

    const payload = JSON.stringify({
      title: 'Your quests are still open',
      body: 'One check-in keeps your streak alive.',
      url: './#tasks',
      tag: 'rivl-daily-reminder'
    });

    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        payload,
        { TTL: 1800 }
      );
      await doc.ref.update({ 'reminder.lastSent': now.dateKey });
      sent += 1;
    } catch (error) {
      const status = error?.statusCode;
      if (status === 404 || status === 410) {
        await doc.ref.update({ 'reminder.enabled': false, 'reminder.subscription': null });
        removed += 1;
      } else {
        console.warn('Push failed for', doc.id, status || error?.message || error);
        skipped += 1;
      }
    }
  }

  console.log(`Reminders: ${sent} sent, ${skipped} skipped, ${removed} expired subscriptions removed (${snapshot.size} enabled).`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
