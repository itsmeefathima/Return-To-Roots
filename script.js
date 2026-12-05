// ---------- Saving data (kept in this browser with localStorage) ----------
const KEY = 'lost-found-board';
const CATEGORIES = ['Water bottle', 'ID card', 'Calculator', 'Keys', 'Bag', 'Clothing',
  'Books & stationery', 'Electronics', 'Sports', 'Other'];
const PHONE = /(?:\d[\s\-().+]*){10,}/;
const EMAIL = /[^\s@]+\s*(?:@|\(at\)|\[at\])\s*[^\s@]+\s*\.\s*[a-z]{2,}/i;

const today = (daysAgo = 0) => {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function sampleData() {
  const make = (ownerId, type, category, name, place, ago, description) =>
    ({ id: newId(), ownerId, type, category, name, place, date: today(ago), description, photo: null, status: 'active' });
  return { chats: [], items: [
    make('Sample Asha', 'lost', 'Water bottle', 'Blue steel bottle', 'Basketball court', 3, 'Blue bottle with a rocket sticker and a dent near the bottom.'),
    make('Sample Ravi', 'found', 'Water bottle', 'Blue water bottle', 'Basketball court bench', 2, 'Steel, blue, has a sticker on it.'),
    make('Sample Ravi', 'found', 'Calculator', 'Scientific calculator', 'Room 12, second floor', 1, 'Black calculator, initials written inside the cover.'),
    make('Sample Asha', 'lost', 'Keys', 'Bunch of keys', 'Block C parking', 5, 'Three keys on a green keyring.'),
  ] };
}

function load() {
  return JSON.parse(localStorage.getItem(KEY) || 'null') || sampleData();
}

function save(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { throw new Error('Browser storage is full or blocked. Delete an old post or use a smaller photo.'); }
}

function clean(value, label, max, isPublic = true) {
  const v = String(value || '').trim();
  if (!v) throw new Error(`Please fill in ${label}.`);
  if (v.length > max) throw new Error(`Keep ${label} under ${max} characters.`);
  if (isPublic && (PHONE.test(v) || EMAIL.test(v))) throw new Error(`Remove the phone number or email from ${label}.`);
  return v;
}

function showItem(item, db) {
  return { ...item, postedBy: item.ownerId, mine: item.ownerId === me,
    chatId: db.chats.find(c => c.itemId === item.id && c.fromId === me)?.id || null };
}

const listItems = db => db.items
  .filter(i => i.status === 'active' || i.ownerId === me)
  .map(i => ({ ...showItem(i, db),
    matches: i.status === 'active' ? findMatches(i, db.items).map(m => ({ id: m.other.id, reason: m.result.reason })) : [] }));

// A chat is shown only to the poster and the person who replied
const listChats = db => db.chats.flatMap(c => {
  const item = db.items.find(i => i.id === c.itemId);
  if (!item || (c.fromId !== me && item.ownerId !== me)) return [];
  return [{ id: c.id,
    item: { name: item.name, type: item.type, status: item.status },
    with: c.fromId === me ? item.ownerId : c.fromId,
    unread: c.messages.length - (c.read[me] || 0),
    messages: c.messages.map(m => ({ mine: m.by === me, text: m.text })) }];
});

function addMessage(chat, value) {
  chat.messages.push({ by: me, text: clean(value, 'your message', 500, false) });
  chat.read[me] = chat.messages.length;
}

function addItem(db, form, photo) {
  if (!CATEGORIES.includes(form.category)) throw new Error('Choose a category.');
  if (!form.date || form.date > today()) throw new Error('Choose the date. It cannot be in the future.');
  const item = { id: newId(), ownerId: me, type: form.type, category: form.category, date: form.date,
    name: clean(form.name, 'the item name', 60), place: clean(form.place, 'the place', 80),
    description: clean(form.description, 'the description', 300), photo, status: 'active' };
  db.items.unshift(item);
  save(db);
  return item;
}

// ---------- Auto-suggest matches ----------
// Auto-suggest matches: compares a lost post with found posts (and the reverse).
// Each pair gets points for shared words, colour, place and sensible dates.

const COLOURS = ['black', 'white', 'blue', 'red', 'green', 'yellow', 'pink', 'purple',
  'orange', 'brown', 'grey', 'silver', 'gold'];

// Different words people use for the same thing
const SAME = {
  flask: 'bottle', sipper: 'bottle', waterbottle: 'bottle', thermos: 'bottle',
  calc: 'calculator', specs: 'glasses', spectacles: 'glasses',
  bag: 'backpack', rucksack: 'backpack', tiffin: 'lunchbox',
  earphones: 'earbuds', airpods: 'earbuds', headphones: 'earbuds',
  keychain: 'key', jacket: 'sweater', hoodie: 'sweater', sweatshirt: 'sweater',
  identity: 'id', icard: 'id', gray: 'grey', golden: 'gold',
};

const IGNORE = new Set(('a an the and or of in on at to my is it its with near from for was i ' +
  'lost found has have had one some this that there left side very please colour color item').split(' '));

function words(text) {
  return new Set(
    String(text).toLowerCase()
      .replace(/water\s+bottle/g, 'bottle')
      .replace(/lunch\s+box/g, 'lunchbox')
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && w !== 'glasses') ? w.slice(0, -1) : w)
      .map(w => SAME[w] || w)
      .filter(w => !IGNORE.has(w))
  );
}

const shared = (a, b) => [...a].filter(w => b.has(w));

function score(x, y) {
  const lost = x.type === 'lost' ? x : y;
  const found = x.type === 'lost' ? y : x;
  if (x.type === y.type || x.category !== y.category) return null;

  // Something found more than a day before it was lost cannot be the same thing
  const daysApart = (Date.parse(found.date) - Date.parse(lost.date)) / 86400000;
  if (daysApart < -1) return null;

  const a = words(`${lost.name} ${lost.description}`);
  const b = words(`${found.name} ${found.description}`);

  // "blue bottle" should not match "red bottle"
  const ca = COLOURS.filter(c => a.has(c));
  const cb = COLOURS.filter(c => b.has(c));
  const colours = shared(new Set(ca), new Set(cb));
  if (ca.length && cb.length && !colours.length) return null;

  const common = shared(a, b).filter(w => !COLOURS.includes(w));
  const inName = shared(words(lost.name), words(found.name)).filter(w => !COLOURS.includes(w));
  if (!common.length) return null;

  const places = shared(words(lost.place), words(found.place));
  const points = inName.length * 3 + common.length + colours.length * 2 +
    (places.length ? 2 : 0) + (daysApart <= 7 ? 1 : 0);
  if (points < 4) return null;

  const reasons = [];
  reasons.push(`Both mention ${[...colours, ...common].slice(0, 3).join(', ')}`);
  if (places.length) reasons.push('similar place');
  return { points, reason: reasons.join(' · ') };
}

function findMatches(item, all) {
  return all
    .filter(o => o.status === 'active' && o.ownerId !== item.ownerId)
    .map(o => ({ other: o, result: score(item, o) }))
    .filter(m => m.result)
    .sort((a, b) => b.result.points - a.result.points)
    .slice(0, 3);
}


// ---------- The page ----------
const $ = s => document.querySelector(s);
let items = [], chats = [], me = null, typeFilter = '', photoData = null, claimId = null;
// Each tab remembers its own name, so two tabs can act as two people
try { me = sessionStorage.getItem('lf-name'); } catch {}

// Build elements with text only, so nothing a user types is ever run as HTML
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

function toast(message) {
  const t = $('#toast');
  t.textContent = message; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.hidden = true, 3500);
}

function needSignIn() {
  if (me) return false;
  $('#auth').showModal();
  return true;
}

const niceDate = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

async function act(fn) {
  try { await fn(); await refresh(); } catch (e) { toast(e.message); }
}

function card(item, inMine) {
  const actions = el('div', { className: 'row' });
  if (item.mine) {
    const returned = item.status === 'returned';
    actions.append(el('button', {
      className: returned ? '' : 'primary', textContent: returned ? 'Put back on board' : 'Mark as returned',
      onclick: () => act(async () => {
        const db = load();
        const saved = db.items.find(i => i.id === item.id && i.ownerId === me);
        saved.status = returned ? 'active' : 'returned';
        save(db);
        toast(returned ? 'Back on the board' : 'Marked as returned');
      }),
    }));
    if (inMine) {
      const del = el('button', { textContent: 'Delete' });
      // Two taps to delete, so one slip does not remove a post
      del.onclick = () => {
        if (del.textContent === 'Delete') { del.textContent = 'Tap again to delete'; return; }
        act(() => {
          const db = load();
          db.items = db.items.filter(i => i.id !== item.id);
          db.chats = db.chats.filter(c => c.itemId !== item.id);
          save(db);
        });
      };
      actions.append(del);
    }
  } else if (item.chatId) {
    actions.append(el('button', { textContent: 'Open your chat', onclick: () => location.hash = 'messages' }));
  } else {
    actions.append(el('button', {
      className: 'primary', textContent: item.type === 'found' ? 'This is mine' : 'I found this',
      onclick: () => openClaim(item),
    }));
  }

  // Suggestions appear only to the person who posted, to keep the board calm
  const matches = item.mine ? item.matches.map(m => {
    const other = items.find(i => i.id === m.id);
    return other && el('div', { className: 'match' },
      el('button', { className: 'link', textContent: `Possible match: ${other.name} (${other.type}, ${other.place})`, onclick: () => jumpTo(other.id) }),
      el('div', { className: 'meta', textContent: m.reason }));
  }) : [];

  return el('article', { className: 'tag ' + item.type, id: (inMine ? 'm-' : 'i-') + item.id },
    el('div', { className: 'stub' },
      el('span', { textContent: (item.type === 'lost' ? 'Lost' : 'Found') + (item.status === 'returned' ? ' · Returned' : '') }),
      el('span', { textContent: item.category })),
    item.photo && el('img', { src: item.photo, alt: 'Photo of ' + item.name, loading: 'lazy' }),
    el('div', { className: 'body' },
      el('h3', { textContent: item.name }),
      el('div', { className: 'meta', textContent: `${item.place} · ${niceDate(item.date)}` }),
      el('p', { textContent: item.description }),
      el('div', { className: 'meta', textContent: item.mine ? 'Posted by you' : 'Posted by ' + item.postedBy }),
      actions, ...matches));
}

function jumpTo(id) {
  typeFilter = ''; $('#search').value = ''; $('#catFilter').value = '';
  location.hash = 'board';
  renderBoard();
  const node = document.getElementById('i-' + id);
  if (!node) return;
  node.scrollIntoView({ block: 'center' });
  node.classList.add('flash');
  setTimeout(() => node.classList.remove('flash'), 2500);
}

function renderBoard() {
  for (const b of $('#typeSeg').children) b.setAttribute('aria-pressed', b.dataset.t === typeFilter);
  const terms = $('#search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const category = $('#catFilter').value;
  const list = items.filter(i => i.status === 'active'
    && (!typeFilter || i.type === typeFilter)
    && (!category || i.category === category)
    && terms.every(t => `${i.name} ${i.description} ${i.place} ${i.category}`.toLowerCase().includes(t)));
  const empty = items.some(i => i.status === 'active')
    ? 'Nothing matches. Try another word or clear the filters.'
    : 'The board is empty. Use "Post item" to add the first one.';
  $('#board').replaceChildren(...(list.length ? list.map(i => card(i)) : [el('p', { className: 'empty', textContent: empty })]));
}

function renderMine() {
  const list = items.filter(i => i.mine);
  const empty = me ? 'You have not posted anything yet.' : 'Sign in to see your posts.';
  $('#mine').replaceChildren(...(list.length ? list.map(i => card(i, true)) : [el('p', { className: 'empty', textContent: empty })]));
}

// Chat boxes are updated in place so a half-typed reply is not wiped on refresh
function renderChats() {
  const box = $('#chats');
  box.querySelector(':scope > .empty')?.remove();
  for (const node of [...box.children]) if (!chats.some(c => 'c-' + c.id === node.id)) node.remove();
  if (!chats.length) box.append(el('p', { className: 'empty', textContent: me ? 'No messages yet. Tap "This is mine" or "I found this" on a post to start.' : 'Sign in to see your messages.' }));

  for (const c of chats) {
    let node = document.getElementById('c-' + c.id);
    if (!node) {
      const input = el('input', { maxLength: 500, placeholder: 'Write a reply', ariaLabel: 'Reply' });
      const form = el('form', { className: 'send' }, input, el('button', { className: 'primary', textContent: 'Send' }));
      form.onsubmit = e => {
        e.preventDefault();
        if (!input.value.trim()) return;
        act(() => {
          const db = load();
          addMessage(db.chats.find(x => x.id === c.id), input.value);
          save(db);
          input.value = '';
        });
      };
      node = el('div', { className: 'panel', id: 'c-' + c.id },
        el('h3'), el('div', { className: 'meta' }), el('div', { className: 'msgs' }), form);
      box.append(node);
    }
    node.querySelector('h3').textContent = c.item.name;
    node.querySelector('.meta').textContent = `Private chat with ${c.with} · ${c.item.type} item` +
      (c.item.status === 'returned' ? ' · returned' : '') + '. Meet at the school office or with an adult.';
    const msgs = node.querySelector('.msgs');
    if (msgs.children.length !== c.messages.length) {
      msgs.replaceChildren(...c.messages.map(m => el('div', { className: 'msg' + (m.mine ? ' me' : ''), textContent: m.text })));
      msgs.scrollTop = msgs.scrollHeight;
    }
  }
}

function renderHeader() {
  const unread = chats.reduce((n, c) => n + c.unread, 0);
  $('#unread').textContent = unread;
  $('#unread').hidden = !unread;
  $('#who').replaceChildren(...(me
    ? [el('span', { className: 'meta', textContent: me }), el('button', { textContent: 'Sign out', onclick: signOut })]
    : [el('button', { textContent: 'Sign in', onclick: () => $('#auth').showModal() })]));
}

function signOut() {
  me = null;
  try { sessionStorage.removeItem('lf-name'); } catch {}
  $('#chats').replaceChildren();
  refresh();
}

async function refresh() {
  const db = load();
  items = listItems(db);
  chats = me ? listChats(db) : [];
  renderBoard(); renderMine();
  renderChats();
  if (location.hash === '#messages' && chats.some(c => c.unread)) {
    for (const c of db.chats) if (chats.some(x => x.id === c.id)) c.read[me] = c.messages.length;
    save(db);
    chats.forEach(c => c.unread = 0);
  }
  renderHeader();
}

function showView() {
  const view = ['board', 'post', 'messages', 'mine'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'board';
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'v-' + view;
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === '#' + view);
  if (view !== 'board') needSignIn();
}

function openClaim(item) {
  if (needSignIn()) return;
  claimId = item.id;
  const d = $('#claim');
  d.querySelector('h2').textContent = item.type === 'found' ? 'This is mine' : 'I found this';
  d.querySelector('.meta').textContent = item.type === 'found'
    ? `Tell ${item.postedBy} something only the owner would know about "${item.name}".`
    : `Tell ${item.postedBy} where you found "${item.name}" and how to get it back.`;
  d.querySelector('form').reset();
  d.querySelector('.error').textContent = '';
  d.showModal();
}

// Runs a form submit, showing any problem inside the form
function onSubmit(form, fn) {
  form.onsubmit = async e => {
    e.preventDefault();
    const error = form.querySelector('.error'), button = e.submitter || form.querySelector('button');
    error.textContent = ''; button.disabled = true;
    try { await fn(form, button); } catch (err) { error.textContent = err.message; }
    button.disabled = false;
  };
}

onSubmit($('#auth form'), async form => {
  me = clean(new FormData(form).get('name'), 'your name', 30);
  try { sessionStorage.setItem('lf-name', me); } catch {}
  form.reset(); $('#auth').close();
  await refresh();
});

onSubmit($('#claim form'), async form => {
  const db = load();
  const chat = { id: newId(), itemId: claimId, fromId: me, messages: [], read: {} };
  addMessage(chat, new FormData(form).get('message'));
  db.chats.unshift(chat);
  save(db);
  $('#claim').close();
  await refresh();
  toast('Sent. Replies will appear in Messages.');
});

onSubmit($('#postForm'), async form => {
  if (needSignIn()) return;
  const item = addItem(load(), Object.fromEntries(new FormData(form)), photoData);
  form.reset(); photoData = null; $('#preview').hidden = true; setToday();
  await refresh();
  const found = items.find(i => i.id === item.id).matches.length;
  location.hash = found ? 'mine' : 'board';
  toast(found ? `Posted. We found ${found} possible match${found > 1 ? 'es' : ''}.` : 'Posted to the board');
});

// Shrink photos in the browser before upload. Redrawing also removes location data.
$('#photo').onchange = async e => {
  const file = e.target.files[0], preview = $('#preview');
  photoData = null; preview.hidden = true;
  if (!file) return;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 600 / Math.max(img.width, img.height));
    const canvas = el('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    photoData = canvas.toDataURL('image/jpeg', 0.7);
    preview.src = photoData; preview.hidden = false;
  } catch { e.target.value = ''; toast('That file is not a photo we can read. Try a JPG or PNG.'); }
};

function setToday() {
  const date = $('#postForm').elements.date;
  const now = new Date();
  date.value = date.max = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();
$('#typeSeg').onclick = e => { if (e.target.dataset.t !== undefined) { typeFilter = e.target.dataset.t; renderBoard(); } };
$('#search').oninput = $('#catFilter').onchange = renderBoard;
window.onhashchange = () => { showView(); refresh().catch(() => {}); };

// Update this tab when another tab changes the data
window.addEventListener('storage', () => refresh());

setToday();
for (const c of CATEGORIES) { $('#catFilter').add(new Option(c)); $('#catPost').add(new Option(c)); }
try { save(load()); } catch (e) { toast(e.message); }
showView();
refresh().catch(() => toast('This browser is blocking storage. Allow it and reload.'));
