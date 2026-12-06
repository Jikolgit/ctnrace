// Cinématiques des circuits du mode Défi (sans Three.js : utilisable aussi par les fonctions serveur et la config
// Vite). Enregistrées dans l'éditeur /circuits, sauvegardées via /api/circuit et jouées au départ de la course.
//
// Une séquence = une ou plusieurs prises caméra (chaque prise = un maintien du clic gauche ou droit dans l'éditeur).
// Une prise est enregistrée en vidéo MP4 pour l'aperçu, mais seuls ses mouvements de caméra sont envoyés au serveur :
// le jeu rejoue la cinématique en 3D, identique pour tous les joueurs, même sans la vidéo.
//
// Format enregistré :
//   { circuit_1: { sequences: [ { id, thumb, clips: [ { duration, frames: [{ t, p, q }] } ] } ] } }
// L'ancien format { circuit_1: { duration, frames } } reste accepté et devient une séquence à une prise.
const CIRCUIT_RE = /^[a-z0-9_]{1,40}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const THUMB_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const CACHE_KEY = 'ctnrace-circuit-cinematic';
const MAX_CLIP_DURATION = 60; // s : au-delà, la prise est refusée (le document serveur reste léger)
const MAX_CLIP_FRAMES = 2400; // 40 images/s pendant 60 s
const MAX_CLIPS = 32; // prises par séquence
const MAX_SEQUENCES = 32; // séquences par circuit
const MAX_SEQUENCE_DURATION = 300; // s
const MAX_THUMB_LENGTH = 60000; // caractères (data URL JPEG)
const COORD_LIMIT = 5000; // m
const MIN_CLIP_DURATION = 0.2; // s : un simple clic n'enregistre pas de prise
const LOAD_TIMEOUT = 4000; // ms : la fonction Vercel peut démarrer à froid (le jeu n'attend pas ce chargement)
const TRANSITION = 0.4; // s : raccord doux entre deux séquences distinctes

const round2 = (value) => Math.round(value * 100) / 100;
const clampCoord = (value) => Math.max(-COORD_LIMIT, Math.min(COORD_LIMIT, value));

// Une prise : images finies, ordonnées et dans les limites. Rien ne peut casser la lecture.
function cleanClip(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.frames)) return null;
  const frames = [];
  for (const frame of input.frames.slice(0, MAX_CLIP_FRAMES)) {
    if (!frame || typeof frame !== 'object') continue;
    const t = Number(frame.t);
    if (!Number.isFinite(t) || t < 0 || t > MAX_CLIP_DURATION) continue;
    if (!Array.isArray(frame.p) || !Array.isArray(frame.q)) continue;
    if (frame.p.length < 3 || frame.q.length < 3) continue;
    const values = [...frame.p.slice(0, 3), ...frame.q.slice(0, 3)].map(Number);
    if (!values.every(Number.isFinite)) continue;
    frames.push({
      t: Math.round(t * 1000) / 1000,
      p: values.slice(0, 3).map((value) => round2(clampCoord(value))),
      q: values.slice(3, 6).map((value) => round2(clampCoord(value))),
    });
  }
  frames.sort((a, b) => a.t - b.t);
  if (frames.length < 2) return null;
  const duration = frames[frames.length - 1].t;
  if (duration < MIN_CLIP_DURATION) return null;
  return { duration, frames };
}

function cleanThumb(input) {
  if (typeof input !== 'string' || input.length > MAX_THUMB_LENGTH) return '';
  return THUMB_RE.test(input) ? input : '';
}

// Une séquence : identifiant stable, vignette, et prises bout à bout (limite de durée globale).
function cleanSequence(input, index) {
  if (!input || typeof input !== 'object') return null;
  const rawClips = Array.isArray(input.clips) ? input.clips : [input]; // ancienne prise unique
  const clips = [];
  let total = 0;
  for (const raw of rawClips) {
    if (clips.length >= MAX_CLIPS || total >= MAX_SEQUENCE_DURATION) break;
    const clip = cleanClip(raw);
    if (!clip) continue;
    clips.push(clip);
    total += clip.duration;
  }
  if (!clips.length) return null;
  const id = typeof input.id === 'string' && ID_RE.test(input.id) ? input.id : `seq_${index + 1}`;
  return { id, thumb: cleanThumb(input.thumb), clips };
}

// Ne garde que des séquences connues, finies et dans les limites : le jeu peut tout rejouer sans risque.
export function cleanCircuitCinematics(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result = {};
  for (const [circuit, data] of Object.entries(input)) {
    if (!CIRCUIT_RE.test(circuit)) continue;
    if (!data || typeof data !== 'object') continue;
    const rawSequences = Array.isArray(data.sequences) ? data.sequences : Array.isArray(data.frames) ? [data] : [];
    const sequences = [];
    const used = new Set();
    for (let index = 0; index < rawSequences.length && sequences.length < MAX_SEQUENCES; index++) {
      const sequence = cleanSequence(rawSequences[index], index);
      if (!sequence) continue;
      let id = sequence.id;
      let suffix = 2;
      while (used.has(id)) id = `${sequence.id.slice(0, 56)}_${suffix++}`;
      used.add(id);
      sequences.push({ ...sequence, id });
    }
    if (sequences.length) result[circuit] = { sequences };
  }
  return result;
}

// Position et point regardé à l'instant `time` (secondes), interpolés entre les deux images encadrantes.
// Retourne des tableaux [x, y, z] : l'appelant les copie dans ses vecteurs.
export function sampleCircuitCinematic(take, time) {
  const frames = take?.frames;
  if (!Array.isArray(frames) || !frames.length) return null;
  if (time <= frames[0].t) return { position: frames[0].p, target: frames[0].q };
  const last = frames[frames.length - 1];
  if (time >= last.t) return { position: last.p, target: last.q };
  let low = 0;
  let high = frames.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (frames[middle].t <= time) low = middle;
    else high = middle;
  }
  const a = frames[low];
  const b = frames[high];
  const span = b.t - a.t;
  const k = span > 0 ? (time - a.t) / span : 0;
  const lerp = (u, v) => u + (v - u) * k;
  return {
    position: [lerp(a.p[0], b.p[0]), lerp(a.p[1], b.p[1]), lerp(a.p[2], b.p[2])],
    target: [lerp(a.q[0], b.q[0]), lerp(a.q[1], b.q[1]), lerp(a.q[2], b.q[2])],
  };
}

export function sequenceDuration(sequence) {
  if (!Array.isArray(sequence?.clips)) return 0;
  return sequence.clips.reduce((total, clip) => total + clip.duration, 0);
}

// Une séquence seule, prêtes à être lue (aperçu 3D de l'éditeur).
export function sequenceTake(sequence) {
  if (!Array.isArray(sequence?.clips) || !sequence.clips.length) return null;
  const frames = [];
  let offset = 0;
  for (const clip of sequence.clips) {
    for (const frame of clip.frames) {
      const t = offset + frame.t;
      const previous = frames[frames.length - 1];
      if (previous && t <= previous.t + 0.0005) continue;
      frames.push({ t: Math.round(t * 1000) / 1000, p: frame.p, q: frame.q });
    }
    offset += clip.duration;
  }
  if (frames.length < 2) return null;
  return { duration: frames[frames.length - 1].t, frames };
}

// Toute la cinématique d'un circuit : les séquences dans l'ordre, avec un court raccord quand la caméra saute
// d'une séquence à l'autre (l'utilisateur peut ainsi composer plusieurs prises sans coupure brutale).
export function circuitCinematicTake(cinematics, circuitId) {
  const sequences = cinematics?.[circuitId]?.sequences;
  if (!Array.isArray(sequences) || !sequences.length) return null;
  const frames = [];
  const segments = [];
  let offset = 0;
  let previous = null;
  const push = (p, q, t) => {
    const last = frames[frames.length - 1];
    if (last && t <= last.t + 0.0005) return;
    frames.push({ t: Math.round(t * 1000) / 1000, p, q });
  };
  for (const sequence of sequences) {
    const take = sequenceTake(sequence);
    if (!take) continue;
    const first = take.frames[0];
    if (previous) {
      const gap = Math.hypot(
        previous.p[0] - first.p[0],
        previous.p[1] - first.p[1],
        previous.p[2] - first.p[2],
        previous.q[0] - first.q[0],
        previous.q[1] - first.q[1],
        previous.q[2] - first.q[2]
      );
      if (gap > 0.5) {
        const steps = 8;
        for (let step = 1; step < steps; step++) {
          const k = step / steps;
          const lerp = (a, b) => a + (b - a) * k;
          push(
            [lerp(previous.p[0], first.p[0]), lerp(previous.p[1], first.p[1]), lerp(previous.p[2], first.p[2])],
            [lerp(previous.q[0], first.q[0]), lerp(previous.q[1], first.q[1]), lerp(previous.q[2], first.q[2])],
            offset + TRANSITION * k
          );
        }
        offset += TRANSITION;
      }
    }
    const segmentStart = offset;
    for (const frame of take.frames) push(frame.p, frame.q, offset + frame.t);
    let clipOffset = 0;
    for (const clip of sequence.clips) {
      segments.push({
        start: segmentStart + clipOffset,
        end: segmentStart + clipOffset + clip.duration,
      });
      clipOffset += clip.duration;
    }
    previous = take.frames[take.frames.length - 1];
    offset += take.duration;
  }
  if (frames.length < 2) return null;
  return { duration: frames[frames.length - 1].t, frames, segments };
}

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return { cinematics: cleanCircuitCinematics(raw.cinematics), dirty: Boolean(raw.dirty) };
    }
  } catch {
    // rien de lisible
  }
  return { cinematics: {}, dirty: false };
}

export function cacheCircuitCinematics(cinematics, dirty = false) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ cinematics: cleanCircuitCinematics(cinematics), dirty }));
  } catch {
    // stockage indisponible : la copie serveur suffit
  }
}

// Copie locale en secours, comme le décor : tant que « dirty » est posé (enregistrement sans connexion admin),
// la copie de cet appareil gagne sur celle du serveur au rechargement.
export async function loadCircuitCinematics() {
  const local = readLocal();
  try {
    const response = await fetch('/api/circuit', { cache: 'no-store', signal: AbortSignal.timeout(LOAD_TIMEOUT) });
    if (!response.ok) throw new Error(`Erreur ${response.status}`);
    const server = cleanCircuitCinematics((await response.json()).cinematics);
    if (local.dirty) return local.cinematics;
    cacheCircuitCinematics(server, false);
    return server;
  } catch {
    return local.cinematics;
  }
}

// Enregistre sur cet appareil, et sur le serveur pour tous les joueurs si l'administrateur est connecté.
export async function saveCircuitCinematics(cinematics, credentials) {
  const clean = cleanCircuitCinematics(cinematics);
  if (!credentials?.user || !credentials?.password) {
    cacheCircuitCinematics(clean, true);
    return { local: true, online: false, cinematics: clean };
  }
  try {
    const response = await fetch('/api/circuit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...credentials, cinematics: clean }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error ?? `Erreur ${response.status}`);
    cacheCircuitCinematics(clean, false);
    return { local: true, online: true, cinematics: cleanCircuitCinematics(data.cinematics ?? clean) };
  } catch (error) {
    cacheCircuitCinematics(clean, true); // garde le travail même si le serveur est indisponible
    throw error;
  }
}
