// Firebase access. The UI talks to `db` with paths such as items/<id>; here each path is mapped to the trip that owns it.
import {initializeApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithRedirect, getRedirectResult, signOut, connectAuthEmulator, signInWithCredential} from 'firebase/auth';
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, collection, doc, query, where, onSnapshot, setDoc, deleteDoc, getDoc, updateDoc, writeBatch, arrayUnion, arrayRemove, deleteField, Timestamp, terminate, clearIndexedDbPersistence} from 'firebase/firestore';

let auth, fs, uid = '', user = null, fail = () => {};
const trips = new Map(), kids = new Map();
const rid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

async function config() {
  if (EMU) return {apiKey: 'demo', projectId: 'demo-trip', authDomain: location.host};
  const KEY = 'fb-config', load = async () => {
    const r = await fetch('/__/firebase/init.json');
    if (!r.ok) throw new Error('no firebase config');
    const j = await r.json();
    localStorage.setItem(KEY, JSON.stringify(j));
    return j;
  };
  const saved = localStorage.getItem(KEY);
  if (saved) { load().catch(() => {}); return JSON.parse(saved); }
  return load();
}

const tripOfItem = id => [...kids].find(([, k]) => k.items.has(id))?.[0];
function ref(path, data) {
  const [c, id] = path.split('/');
  if (c === 'trips') return doc(fs, 'trips', id);
  if (c === 'items') { const t = data?.trip || tripOfItem(id); if (t) return doc(fs, 'trips', t, 'items', id); }
  if (c === 'state') { const t = id.startsWith('trip-') ? id.slice(5) : tripOfItem(id); if (t) return doc(fs, 'trips', t, 'state', id); }
  throw new Error('unknown path ' + path);
}
// Firestore write promises only settle once the server answers, so offline they would hang. Writes go to the local cache at once; report a later refusal.
const send = p => { p.catch(e => { console.error(e); fail(e); }); };

export const db = {
  doc: path => ({
    async set(o) {
      if (path.startsWith('trips/') && !trips.has(path.slice(6))) o = {...o, owner: uid, members: [uid], names: {[uid]: user.displayName || '일행'}};
      send(setDoc(ref(path, o), o));
    },
    async delete() { send(deleteDoc(ref(path))); }
  }),
  collection: c => ({async add(o) { const id = rid(); send(setDoc(ref(`${c}/${id}`, o), o)); return {id}; }})
};

export async function addTrip(trip, items) {
  const id = trip.start.slice(2).replaceAll('-', '') + '-' + rid().slice(0, 12);
  await db.doc('trips/' + id).set(trip);
  const map = new Map(items.map(i => [i.id, rid()]));
  for (let n = 0; n < items.length; n += 400) {
    const b = writeBatch(fs);
    for (const {id: old, ...o} of items.slice(n, n + 400)) b.set(doc(fs, 'trips', id, 'items', map.get(old)), {...o, trip: id, ...(o.ref ? {ref: map.get(o.ref) || ''} : {})});
    send(b.commit());
  }
  return id;
}
export function removeTrip(id) {
  const k = kids.get(id), refs = [...k.items.keys()].map(i => doc(fs, 'trips', id, 'items', i)).concat([...k.state.keys()].map(i => doc(fs, 'trips', id, 'state', i)));
  for (let n = 0; n < refs.length; n += 400) { const b = writeBatch(fs); refs.slice(n, n + 400).forEach(r => b.delete(r)); send(b.commit()); }
  send(dropInvite(id).then(() => deleteDoc(doc(fs, 'trips', id))));
}

const inviteRef = t => doc(fs, 'trips', t, 'private', 'invite');
async function dropInvite(t) {
  const s = await getDoc(inviteRef(t));
  if (!s.exists()) return;
  await deleteDoc(doc(fs, 'invites', s.data().token));
  await deleteDoc(inviteRef(t));
}
export async function invite(t) {
  const old = await getDoc(inviteRef(t));
  if (old.exists() && old.data().expires.toMillis() > Date.now() + 864e5) return `${location.origin}/?join=${old.data().token}`;
  if (old.exists()) await dropInvite(t);
  const token = rid(), expires = Timestamp.fromMillis(Date.now() + 14 * 864e5), b = writeBatch(fs);
  b.set(doc(fs, 'invites', token), {trip: t, expires});
  b.set(inviteRef(t), {token, expires});
  await b.commit();
  return `${location.origin}/?join=${token}`;
}
export async function join(token) {
  const i = await getDoc(doc(fs, 'invites', token));
  if (!i.exists()) throw new Error('gone');
  const t = i.data().trip, r = doc(fs, 'trips', t);
  if (trips.has(t) || await getDoc(r).then(s => s.exists(), () => false)) return t;
  await updateDoc(r, {members: arrayUnion(uid), [`names.${uid}`]: user.displayName || '일행', joinToken: token});
  return t;
}
// A removed person still knows the old link, so removing someone also cancels it.
export async function removeMember(t, who) {
  if (who !== uid) await dropInvite(t);
  await updateDoc(doc(fs, 'trips', t), {members: arrayRemove(who), [`names.${who}`]: deleteField()});
}

export const login = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({prompt: 'select_account'}); return signInWithRedirect(auth, p); };
// The phone keeps a readable copy of the trips, so signing out also clears it.
export async function logout() { await signOut(auth); await terminate(fs); await clearIndexedDbPersistence(fs).catch(() => {}); location.replace('/'); }

export async function boot({onUser, onData, onFail}) {
  fail = onFail;
  const app = initializeApp(await config());
  auth = getAuth(app);
  fs = initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})});
  if (EMU) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true});
    connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    window.__login = (sub, name) => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({sub, email: sub + '@example.com', email_verified: true, name})));
  } else getRedirectResult(auth).catch(e => onUser(null, e));
  let off = [];
  const emit = () => onData({
    trips: [...trips].map(([id, t]) => ({...t, id})),
    items: [...kids].flatMap(([t, k]) => [...k.items].map(([id, i]) => ({...i, id, trip: t}))),
    state: Object.fromEntries([...kids].flatMap(([, k]) => [...k.state]))
  });
  function watch(t) {
    const k = {items: new Map(), state: new Map(), off: []};
    kids.set(t, k);
    for (const c of ['items', 'state']) {
      let tries = 0;
      const go = () => {
        // A trip made a moment ago may not have reached the server yet; the server then refuses its items, so try again.
        const stop = onSnapshot(collection(fs, 'trips', t, c), q => { tries = 0; k[c] = new Map(q.docs.map(d => [d.id, d.data()])); emit(); },
          () => { if (kids.get(t) === k && tries++ < 8) setTimeout(() => kids.get(t) === k && go(), 800 * tries); });
        k.off.push(stop);
      };
      go();
    }
  }
  const unwatch = t => { kids.get(t)?.off.forEach(f => f()); kids.delete(t); };
  onAuthStateChanged(auth, u => {
    off.forEach(f => f()); off = []; [...kids.keys()].forEach(unwatch); trips.clear();
    user = u; uid = u?.uid || '';
    onUser(u);
    if (!u) return;
    off.push(onSnapshot(query(collection(fs, 'trips'), where('members', 'array-contains', uid)), q => {
      const now = new Set(q.docs.map(d => d.id));
      for (const id of [...trips.keys()]) if (!now.has(id)) { trips.delete(id); unwatch(id); }
      for (const d of q.docs) { trips.set(d.id, d.data()); if (!kids.has(d.id)) watch(d.id); }
      emit();
    }, onFail));
  });
}
