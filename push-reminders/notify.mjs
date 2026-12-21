// Free notification sender for RiVL: daily reminders + activity alerts.
// Required env secrets:
//   FIREBASE_SERVICE_ACCOUNT  - service account JSON for the rivl-75108 project
//   VAPID_PRIVATE_KEY         - private half of the VAPID key pair (never commit)
//   VAPID_SUBJECT             - contact for the push service, e.g. mailto:you@example.com
import { cert, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import webpush from 'web-push';

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BFRWEGwfeaik3rCySEq8xOdSLcbR2eSTCnjn_vUb3aYJ6Wl8hCB4FPfwGGxu0X7gDtVAf9b9BVurve8Hz6orDlo';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || '';
const SERVICE_ACCOUNT = process.env.FIREBASE_SERVICE_ACCOUNT || '';

const ALERT_ACTIONS = new Set([
  'post_like',
  'post_comment',
  'friend_request',
  'friend_request_accepted',
  'friend_removed',
  'duel_invite',
  'duel_accepted',
  'duel_declined',
  'duel_finished'
]);
// Inbox items created before alerts existed stay silent, so the first run never blasts old activity.
const ALERTS_SINCE_MS = Date.UTC(2026, 11, 18, 13, 20, 0);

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

function validSubscription(reminder) {
  const subscription = reminder?.subscription;
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return null;
  return { endpoint: subscription.endpoint, keys: subscription.keys };
}

function toMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return Number(value) || 0;
}

function alertCopy(items) {
  if (items.length === 1) {
    const data = items[0].data;
    const name = String(data.fromName || 'A RiVL player').slice(0, 40);
    switch (data.action) {
      case 'post_like':
        return { title: `${name} liked your post`, body: 'Open RiVL to see your feed.' };
      case 'post_comment':
        return { title: `${name} commented on your post`, body: 'Open RiVL to read the comment.' };
      case 'friend_request':
        return { title: `${name} sent a friend request`, body: 'Open RiVL to accept or decline.' };
      case 'friend_request_accepted':
        return { title: `${name} accepted your friend request`, body: 'Open RiVL to see your circle.' };
      case 'friend_removed':
        return { title: `${name} removed you from their circle`, body: 'Open RiVL to check your friends.' };
      case 'duel_invite':
        return { title: `${name} challenged you to a duel`, body: 'Open RiVL to accept or decline.' };
      case 'duel_accepted':
        return { title: `${name} accepted your duel`, body: 'Open RiVL to see the scoreboard.' };
      case 'duel_declined':
        return { title: `${name} declined your duel`, body: 'Open RiVL to start a new one.' };
      case 'duel_finished':
        return { title: `${name} closed your duel`, body: 'Open RiVL to see the result.' };
      default:
        return { title: 'New activity on RiVL', body: 'Tap to open RiVL.' };
    }
  }
  const counts = { likes: 0, comments: 0, friends: 0, duels: 0 };
  for (const item of items) {
    const action = item.data.action;
    if (action === 'post_like') counts.likes += 1;
    else if (action === 'post_comment') counts.comments += 1;
    else if (action.startsWith('friend')) counts.friends += 1;
    else counts.duels += 1;
  }
  const parts = [];
  const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  if (counts.likes) parts.push(plural(counts.likes, 'like', 'likes'));
  if (counts.comments) parts.push(plural(counts.comments, 'comment', 'comments'));
  if (counts.friends) parts.push(plural(counts.friends, 'friend update', 'friend updates'));
  if (counts.duels) parts.push(plural(counts.duels, 'duel update', 'duel updates'));
  return { title: 'New activity on RiVL', body: `${parts.join(', ')}.` };
}

async function clearExpiredSubscription(doc, privateReminderRef) {
  await Promise.all([
    doc.ref.update({
      'reminder.enabled': false,
      'reminder.alerts': false,
      'reminder.subscription': FieldValue.delete(),
      'rivlState.reminder.subscription': FieldValue.delete()
    }),
    privateReminderRef.set({ subscription: null, updatedAt: new Date() }, { merge: true })
  ]);
}

async function sendReminders() {
  const snapshot = await db.collection('users').where('reminder.enabled', '==', true).get();
  const nowByTz = new Map();
  let sent = 0;
  let skipped = 0;
  let removed = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const reminder = data.reminder;
    const privateReminderRef = doc.ref.collection('private').doc('reminder');
    let privateReminder;
    try {
      const privateSnapshot = await privateReminderRef.get();
      privateReminder = privateSnapshot.data();
    } catch (error) {
      console.warn('Private reminder read failed for', doc.id, error?.message || error);
      skipped += 1;
      continue;
    }
    const subscription = validSubscription(privateReminder);
    if (!reminder || !subscription) {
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

    // Current app writes days under rivlState; the top-level copy is legacy.
    const day = data.days?.[now.dateKey] || data.rivlState?.days?.[now.dateKey];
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
      await webpush.sendNotification(subscription, payload, { TTL: 1800 });
      await doc.ref.update({ 'reminder.lastSent': now.dateKey });
      sent += 1;
    } catch (error) {
      const status = error?.statusCode;
      if (status === 404 || status === 410) {
        await clearExpiredSubscription(doc, privateReminderRef);
        removed += 1;
      } else {
        console.warn('Push failed for', doc.id, status || error?.message || error);
        skipped += 1;
      }
    }
  }

  console.log(`Reminders: ${sent} sent, ${skipped} skipped, ${removed} expired subscriptions removed (${snapshot.size} enabled).`);
}

async function sendAlerts() {
  const snapshot = await db.collection('users').where('reminder.alerts', '==', true).get();
  let sent = 0;
  let skipped = 0;
  let removed = 0;
  let pushedItems = 0;

  for (const doc of snapshot.docs) {
    const privateReminderRef = doc.ref.collection('private').doc('reminder');
    let privateReminder;
    try {
      const privateSnapshot = await privateReminderRef.get();
      privateReminder = privateSnapshot.data();
    } catch (error) {
      console.warn('Private reminder read failed for', doc.id, error?.message || error);
      skipped += 1;
      continue;
    }
    const subscription = validSubscription(privateReminder);
    if (!subscription) {
      skipped += 1;
      continue;
    }

    let inbox;
    try {
      inbox = await doc.ref.collection('inbox').where('read', '==', false).limit(30).get();
    } catch (error) {
      console.warn('Inbox scan failed for', doc.id, error?.message || error);
      skipped += 1;
      continue;
    }

    const items = inbox.docs
      .map((itemDoc) => ({ ref: itemDoc.ref, data: itemDoc.data(), createdMs: toMillis(itemDoc.data().createdAt) }))
      .filter((item) => !item.data.alertPushed
        && ALERT_ACTIONS.has(String(item.data.action || ''))
        && item.createdMs >= ALERTS_SINCE_MS)
      .sort((a, b) => a.createdMs - b.createdMs)
      .slice(0, 15);

    if (!items.length) {
      skipped += 1;
      continue;
    }

    const payload = JSON.stringify({ ...alertCopy(items), url: './#home', tag: 'rivl-activity' });
    try {
      await webpush.sendNotification(subscription, payload, { TTL: 86400 });
      const batch = db.batch();
      for (const item of items) batch.update(item.ref, { alertPushed: true });
      await batch.commit();
      sent += 1;
      pushedItems += items.length;
    } catch (error) {
      const status = error?.statusCode;
      if (status === 404 || status === 410) {
        await clearExpiredSubscription(doc, privateReminderRef);
        removed += 1;
      } else {
        console.warn('Alert push failed for', doc.id, status || error?.message || error);
        skipped += 1;
      }
    }
  }

  console.log(`Alerts: ${sent} pushes sent (${pushedItems} items), ${skipped} skipped, ${removed} expired subscriptions removed (${snapshot.size} enabled).`);
}

async function run() {
  await sendReminders();
  await sendAlerts();
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
