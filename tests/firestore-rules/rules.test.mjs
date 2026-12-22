import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteField,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from 'firebase/firestore';

const projectId = 'demo-rivl-rules';
let testEnv;

before(async () => {
  const rules = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { host: '127.0.0.1', port: 8080, rules }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv?.cleanup();
});

function dbFor(uid) {
  return testEnv.authenticatedContext(uid).firestore();
}

async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

function friendRequest(id, fromUid, toUid) {
  return {
    fromUid,
    toUid,
    fromName: 'Player',
    fromPlayerId: 'RVL-ABC234',
    fromAvatarId: '🦊',
    status: 'pending',
    createdAt: serverTimestamp()
  };
}

function inboxItem(action, fromUid, extra = {}) {
  return {
    action,
    fromUid,
    fromName: 'Player',
    read: false,
    resolved: false,
    createdAt: serverTimestamp(),
    ...extra
  };
}

test('user documents are owner-writable and cannot be enumerated', async () => {
  const ownerDb = dbFor('owner');
  const otherDb = dbFor('other');
  await assertSucceeds(setDoc(doc(ownerDb, 'users', 'owner'), { displayName: 'Owner' }));
  await assertFails(updateDoc(doc(ownerDb, 'users', 'owner'), {
    reminder: { subscription: { endpoint: 'legacy' } }
  }));
  await assertSucceeds(getDoc(doc(otherDb, 'users', 'owner')));
  await assertFails(updateDoc(doc(otherDb, 'users', 'owner'), { displayName: 'Changed' }));
  await assertFails(getDocs(collection(otherDb, 'users')));
});

test('legacy reminder subscriptions can be removed from both public profile shapes', async () => {
  const ownerDb = dbFor('owner');
  await seed('users/owner', {
    reminder: { enabled: true, subscription: { endpoint: 'legacy' } },
    rivlState: { reminder: { enabled: true, subscription: { endpoint: 'legacy' } } }
  });

  await assertSucceeds(setDoc(doc(ownerDb, 'users', 'owner'), {
    reminder: { enabled: false, subscription: deleteField() },
    rivlState: { reminder: { enabled: false, subscription: deleteField() } }
  }, { merge: true }));
  const profile = await getDoc(doc(ownerDb, 'users', 'owner'));
  assert.equal('subscription' in profile.data().reminder, false);
  assert.equal('subscription' in profile.data().rivlState.reminder, false);
});

test('player IDs are direct-read only and reminder subscriptions are private', async () => {
  const ownerDb = dbFor('owner');
  const otherDb = dbFor('other');
  await assertSucceeds(setDoc(doc(ownerDb, 'users', 'owner'), { playerId: 'RVL-ABC234' }));
  await assertSucceeds(setDoc(doc(ownerDb, 'playerIds', 'RVL-ABC234'), {
    uid: 'owner',
    createdAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(ownerDb, 'playerIds', 'RVL-ABC235'), {
    uid: 'owner',
    createdAt: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(otherDb, 'playerIds', 'RVL-ABC234')));
  await assertFails(setDoc(doc(otherDb, 'playerIds', 'RVL-ABC234'), {
    uid: 'other',
    createdAt: serverTimestamp()
  }));
  await assertFails(getDocs(collection(otherDb, 'playerIds')));

  const privateReminder = doc(ownerDb, 'users', 'owner', 'private', 'reminder');
  await assertSucceeds(setDoc(privateReminder, {
    subscription: null,
    updatedAt: serverTimestamp()
  }));
  await assertSucceeds(getDoc(privateReminder));
  await assertFails(getDoc(doc(otherDb, 'users', 'owner', 'private', 'reminder')));
  await assertFails(setDoc(doc(otherDb, 'users', 'owner', 'private', 'reminder'), {
    subscription: null,
    updatedAt: serverTimestamp()
  }));
});

test('friend request and acceptance inbox writes must match the request participants', async () => {
  const senderDb = dbFor('sender');
  const recipientDb = dbFor('recipient');
  const requestRef = doc(senderDb, 'friendRequests', 'request-1');
  const recipientInboxRef = doc(senderDb, 'users', 'recipient', 'inbox', 'request-1');
  const requestBatch = writeBatch(senderDb);
  requestBatch.set(requestRef, friendRequest('request-1', 'sender', 'recipient'));
  requestBatch.set(recipientInboxRef, inboxItem('friend_request', 'sender', {
    friendRequestId: 'request-1'
  }));
  await assertSucceeds(requestBatch.commit());

  const acceptanceBatch = writeBatch(recipientDb);
  acceptanceBatch.update(doc(recipientDb, 'friendRequests', 'request-1'), {
    status: 'accepted',
    respondedAt: serverTimestamp()
  });
  acceptanceBatch.update(doc(recipientDb, 'users', 'recipient', 'inbox', 'request-1'), { resolved: true, read: true });
  acceptanceBatch.set(doc(recipientDb, 'users', 'sender', 'inbox', 'accepted-1'), inboxItem(
    'friend_request_accepted',
    'recipient',
    { friendRequestId: 'request-1', resolved: true }
  ));
  await assertSucceeds(acceptanceBatch.commit());

  await assertFails(setDoc(doc(senderDb, 'users', 'recipient', 'inbox', 'spoofed'), inboxItem(
    'friend_removed',
    'recipient'
  )));
  await assertFails(deleteDoc(doc(recipientDb, 'users', 'recipient', 'inbox', 'request-1')));
});

test('duel invitation, response, nudge, completion, likes and comments use valid inbox senders', async () => {
  const challengerDb = dbFor('challenger');
  const inviteeDb = dbFor('invitee');
  await seed('users/challenger', { pendingDuelId: '', activeDuel: null });
  await seed('users/invitee', { pendingDuelId: '', activeDuel: null });

  const duelId = 'duel-1';
  const duelRef = doc(challengerDb, 'duels', duelId);
  const challenge = writeBatch(challengerDb);
  challenge.set(duelRef, {
    players: ['challenger', 'invitee'],
    challengerId: 'challenger',
    inviteeId: 'invitee',
    challengerName: 'Challenger',
    inviteeName: 'Invitee',
    status: 'pending',
    scope: 'duel',
    duration: 3,
    metric: 'total_workouts',
    stake: 'XP duel',
    scores: { challenger: 0, invitee: 0 },
    createdAt: serverTimestamp()
  });
  challenge.set(doc(challengerDb, 'users', 'invitee', 'inbox', 'duel-duel-1'), inboxItem(
    'duel_invite',
    'challenger',
    { duelId, duration: 3, stake: 'XP duel' }
  ));
  challenge.update(doc(challengerDb, 'users', 'challenger'), { pendingDuelId: duelId });
  await assertSucceeds(challenge.commit());
  await assertFails(setDoc(doc(challengerDb, 'duels', 'bad-metric'), {
    players: ['challenger', 'invitee'],
    challengerId: 'challenger',
    inviteeId: 'invitee',
    challengerName: 'Challenger',
    inviteeName: 'Invitee',
    status: 'pending',
    scope: 'duel',
    duration: 3,
    metric: 'unsupported',
    stake: 'XP duel',
    scores: { challenger: 0, invitee: 0 },
    createdAt: serverTimestamp()
  }));

  const response = writeBatch(inviteeDb);
  response.update(doc(inviteeDb, 'duels', duelId), {
    status: 'active',
    startedAt: 1000,
    endsAt: 259201000,
    acceptedAt: serverTimestamp()
  });
  response.update(doc(inviteeDb, 'users', 'invitee'), {
    pendingDuelId: '',
    activeDuel: { id: duelId, status: 'active' }
  });
  response.update(doc(inviteeDb, 'users', 'invitee', 'inbox', 'duel-duel-1'), {
    resolved: true,
    read: true
  });
  response.set(doc(inviteeDb, 'users', 'challenger', 'inbox', 'duel-accepted'), inboxItem(
    'duel_accepted',
    'invitee',
    { duelId, resolved: true }
  ));
  await assertSucceeds(response.commit());

  await assertSucceeds(setDoc(doc(challengerDb, 'users', 'invitee', 'inbox', 'nudge-1'), inboxItem(
    'nudge',
    'challenger',
    { duelId }
  )));
  await assertSucceeds(setDoc(doc(challengerDb, 'users', 'invitee', 'inbox', 'like-1'), inboxItem(
    'post_like',
    'challenger',
    { postKey: 'invitee:post-1' }
  )));
  await assertSucceeds(setDoc(doc(challengerDb, 'users', 'invitee', 'inbox', 'comment-1'), inboxItem(
    'post_comment',
    'challenger',
    { postKey: 'invitee:post-1', text: 'Nice work!' }
  )));

  const finish = writeBatch(challengerDb);
  finish.update(duelRef, {
    status: 'finished',
    scores: { challenger: 10, invitee: 8 },
    finishedAt: serverTimestamp()
  });
  finish.update(doc(challengerDb, 'users', 'challenger'), { activeDuel: null });
  await assertSucceeds(finish.commit());
  await assertSucceeds(setDoc(doc(challengerDb, 'users', 'invitee', 'inbox', 'duel-finished'), inboxItem(
    'duel_finished',
    'challenger',
    { duelId, resolved: true }
  )));
  await assertFails(updateDoc(duelRef, { status: 'pending' }));
});

test('workouts are writable by their owner and readable by friends only', async () => {
  const ownerDb = dbFor('owner');
  const friendDb = dbFor('friend');
  const strangerDb = dbFor('stranger');
  await seed('friendships/friend_owner', { memberIds: ['owner', 'friend'] });

  const workout = {
    ownerUid: 'owner',
    id: 'workout-1',
    name: 'Push',
    routineId: 'gym-push',
    startedAt: 1000,
    endedAt: 61000,
    durationSeconds: 60,
    totalVolumeKg: 1000,
    xp: 27,
    prNames: ['Bench press'],
    sets: [{
      id: 'set-1',
      exerciseId: 'bench-press',
      exerciseName: 'Bench press',
      primaryMuscle: 'Chest',
      setNumber: 1,
      weightKg: 50,
      reps: 10,
      rpe: 8,
      completed: true,
      isPR: true
    }],
    createdAt: serverTimestamp()
  };
  const ownerWorkout = doc(ownerDb, 'users', 'owner', 'workouts', 'workout-1');
  await assertSucceeds(setDoc(ownerWorkout, workout));
  await assertSucceeds(getDoc(ownerWorkout));
  await assertSucceeds(getDocs(collection(ownerDb, 'users', 'owner', 'workouts')));
  await assertSucceeds(getDoc(doc(friendDb, 'users', 'owner', 'workouts', 'workout-1')));
  await assertFails(getDoc(doc(strangerDb, 'users', 'owner', 'workouts', 'workout-1')));
  await assertFails(setDoc(doc(friendDb, 'users', 'owner', 'workouts', 'spoofed'), {
    ...workout,
    id: 'spoofed',
    createdAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(ownerDb, 'users', 'friend', 'workouts', 'spoofed'), {
    ...workout,
    ownerUid: 'friend',
    id: 'spoofed',
    createdAt: serverTimestamp()
  }));
});
