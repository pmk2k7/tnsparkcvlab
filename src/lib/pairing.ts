import { create } from 'zustand';
import Peer, { type DataConnection } from 'peerjs';
import { useLab } from './store';
import type { ProjectFile } from './project';

/* ------------------------------------------------------------------ */
/* Shared types                                                        */
/* ------------------------------------------------------------------ */

export type PairStatus = 'idle' | 'starting' | 'waiting' | 'connected' | 'paired' | 'error';

export type PairLogKind = 'info' | 'ok' | 'warn' | 'error';

export type PairMessage =
  | { t: 'hello'; v: 1; device: string; secret: string }
  | { t: 'approve'; title: string }
  | { t: 'reject'; reason: string }
  | { t: 'project'; project: ProjectFile }
  | { t: 'run' }
  | { t: 'stop' }
  | { t: 'status'; running: boolean; width: number; height: number; label: string }
  | { t: 'log'; text: string; kind: PairLogKind }
  | { t: 'ping' }
  | { t: 'pong' };

type PairState = {
  status: PairStatus;
  /** Short code the student types on the phone. */
  code: string;
  /** Random secret carried inside the QR so strangers cannot join. */
  secret: string;
  /** Name of the connected phone. */
  phone: string;
  message: string;
  /** Mirror Run/Stop to the phone. */
  mirror: boolean;
  /** Whether the phone is currently executing the program. */
  phoneRunning: boolean;
};

export const usePair = create<PairState>(() => ({
  status: 'idle',
  code: '',
  secret: '',
  phone: '',
  message: '',
  mirror: true,
  phoneRunning: false,
}));

const patch = (next: Partial<PairState>) => usePair.setState(next);

/* ------------------------------------------------------------------ */
/* Codes + transport                                                   */
/* ------------------------------------------------------------------ */

// Ambiguous characters (0/O, 1/I) left out so the code is easy to read out.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomText(length: number) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += CODE_CHARS[byte % CODE_CHARS.length];
  return out;
}

function deskId(code: string) {
  return `cvlabdesk-${code.toLowerCase()}`;
}

function phoneId() {
  return `cvlabphone-${randomText(12).toLowerCase()}`;
}

/**
 * STUN finds a direct path; the free Open Relay TURN servers keep the
 * connection alive on strict school / mobile networks.
 */
const ICE: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

function parseMessage(raw: unknown): PairMessage | null {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const type = (value as { t?: unknown }).t;
  return typeof type === 'string' ? (value as PairMessage) : null;
}

function describePeerError(error: unknown) {
  const type = (error as { type?: string }).type ?? '';
  if (type === 'unavailable-id') return 'குறியீடு மோதியது — புதிய குறியீடு உருவாக்கப்படுகிறது…';
  if (type === 'network') return 'இணைய இணைப்பைச் சரிபார்க்கவும்';
  if (type === 'server-error')
    return 'Pairing சேவை இப்போது கிடைக்கவில்லை — சிறிது நேரம் கழித்து முயற்சிக்கவும்';
  if (type === 'browser-incompatible') return 'இந்த browser-ல் WebRTC ஆதரவு இல்லை';
  return 'இணைப்பில் சிக்கல் — மீண்டும் முயற்சிக்கவும்';
}

/* ------------------------------------------------------------------ */
/* Desktop side                                                        */
/* ------------------------------------------------------------------ */

let peer: Peer | null = null;
let connection: DataConnection | null = null;
let approved = false;
let retriedId = false;
let lastProject: ProjectFile | null = null;
let projectTimer = 0;

function send(message: PairMessage) {
  if (connection && connection.open) {
    connection.send(message);
  }
}

function isPaired() {
  return usePair.getState().status === 'paired' && Boolean(connection?.open);
}

function attachConnection(next: DataConnection) {
  connection = next;
  next.on('data', (raw) => handleDesktopMessage(parseMessage(raw)));
  next.on('close', () => {
    if (connection !== next) return;
    connection = null;
    approved = false;
    if (usePair.getState().status === 'idle') return;
    patch({
      status: 'waiting',
      phone: '',
      phoneRunning: false,
      message: 'மொபைல் விலகியது — மீண்டும் இணைக்கலாம்',
    });
  });
  next.on('error', () => {
    /* a closed connection is handled above */
  });
}

function handleDesktopMessage(message: PairMessage | null) {
  if (!message) return;

  if (message.t === 'hello') {
    const state = usePair.getState();
    if (message.secret && message.secret !== state.secret) {
      useLab.getState().addLog('📱 தவறான pairing secret — நிராகரிக்கப்பட்டது', 'warn');
      send({ t: 'reject', reason: 'secret' });
      connection?.close();
      return;
    }
    if (state.status === 'paired' && state.phone && state.phone !== message.device) {
      send({ t: 'reject', reason: 'busy' });
      connection?.close();
      return;
    }
    patch({
      phone: message.device || 'Phone',
      status: approved ? 'paired' : 'connected',
      message: approved ? 'இணைக்கப்பட்டது' : 'மொபைலை அனுமதிக்கவும்',
    });
    if (approved) {
      send({ t: 'approve', title: useLab.getState().title });
      if (lastProject) send({ t: 'project', project: lastProject });
    }
    return;
  }

  if (message.t === 'status') {
    patch({
      phoneRunning: Boolean(message.running),
      message: message.running
        ? `📱 இயங்குகிறது · ${message.width}×${message.height}`
        : '📱 நிறுத்தப்பட்டது',
    });
    return;
  }

  if (message.t === 'log') {
    useLab.getState().addLog(`📱 ${message.text}`, message.kind);
    return;
  }

  if (message.t === 'ping') {
    send({ t: 'pong' });
  }
}

function startSession() {
  const code = randomText(6);
  const secret = randomText(12);
  patch({
    status: 'starting',
    code,
    secret,
    phone: '',
    phoneRunning: false,
    message: 'Pairing சேவையுடன் இணைகிறது…',
  });

  const next = new Peer(deskId(code), { config: ICE });
  peer = next;

  next.on('open', () => {
    if (peer !== next) return;
    patch({ status: 'waiting', message: 'மொபைலில் QR-ஐ ஸ்கேன் செய்யவும்' });
  });

  next.on('connection', (incoming) => {
    if (peer !== next) {
      incoming.close();
      return;
    }
    if (usePair.getState().status === 'paired' && connection?.open) {
      // Already paired with another phone.
      incoming.on('open', () => {
        incoming.send({ t: 'reject', reason: 'busy' } satisfies PairMessage);
        incoming.close();
      });
      return;
    }
    attachConnection(incoming);
  });

  next.on('disconnected', () => {
    if (peer !== next) return;
    try {
      next.reconnect();
    } catch {
      /* the error handler below will report it */
    }
  });

  next.on('error', (error) => {
    if (peer !== next) return;
    if ((error as { type?: string }).type === 'unavailable-id' && !retriedId) {
      retriedId = true;
      try {
        next.destroy();
      } catch {
        /* ignore */
      }
      peer = null;
      startSession();
      return;
    }
    patch({ status: 'error', message: describePeerError(error) });
  });
}

/** Create the pairing session once; safe to call every time the dialog opens. */
export function ensurePairing() {
  if (peer) return;
  retriedId = false;
  startSession();
}

/** Restart after a network error. */
export function retryPairing() {
  if (peer) {
    try {
      peer.destroy();
    } catch {
      /* ignore */
    }
  }
  peer = null;
  connection = null;
  approved = false;
  retriedId = false;
  startSession();
}

export function approvePhone() {
  if (!connection) return;
  approved = true;
  patch({ status: 'paired', message: 'இணைக்கப்பட்டது' });
  send({ t: 'approve', title: useLab.getState().title });
  if (lastProject) send({ t: 'project', project: lastProject });
  useLab.getState().addLog(`📱 ${usePair.getState().phone} இணைக்கப்பட்டது`, 'ok');
}

export function rejectPhone() {
  send({ t: 'reject', reason: 'rejected' });
  connection?.close();
  connection = null;
  approved = false;
  patch({ status: 'waiting', phone: '', phoneRunning: false, message: 'மொபைலில் ஸ்கேன் செய்யவும்' });
}

export function unpair() {
  send({ t: 'reject', reason: 'unpair' });
  connection?.close();
  connection = null;
  approved = false;
  lastProject = null;
  if (peer) {
    try {
      peer.destroy();
    } catch {
      /* ignore */
    }
  }
  peer = null;
  patch({
    status: 'idle',
    code: '',
    secret: '',
    phone: '',
    phoneRunning: false,
    message: '',
  });
}

export function setMirror(mirror: boolean) {
  patch({ mirror });
}

/**
 * Keep the phone copy of the program up to date. Sends at most a few times a
 * second and never while the phone is running (so loops are not restarted).
 */
export function queueProject(project: ProjectFile) {
  lastProject = project;
  if (!isPaired() || usePair.getState().phoneRunning) return;
  window.clearTimeout(projectTimer);
  projectTimer = window.setTimeout(() => {
    if (!isPaired()) return;
    send({ t: 'project', project });
  }, 350);
}

/** Send the newest program and press Run on the phone. */
export function runOnPhone(project: ProjectFile) {
  lastProject = project;
  window.clearTimeout(projectTimer);
  if (!isPaired() || !usePair.getState().mirror) return;
  send({ t: 'project', project });
  send({ t: 'run' });
}

export function stopPhone() {
  if (!isPaired() || !usePair.getState().mirror) return;
  send({ t: 'stop' });
}

/* ------------------------------------------------------------------ */
/* Phone side                                                          */
/* ------------------------------------------------------------------ */

export type PhoneState = 'connecting' | 'connected' | 'paired' | 'rejected' | 'error' | 'closed';

export type PhoneHandlers = {
  onState: (state: PhoneState, message?: string) => void;
  onProject: (project: ProjectFile) => void;
  onRun: () => void;
  onStop: () => void;
};

export type PhoneLink = {
  send: (message: PairMessage) => void;
  close: () => void;
};

export function createPhoneLink(options: {
  code: string;
  secret?: string;
  device: string;
  handlers: PhoneHandlers;
}): PhoneLink {
  let peer: Peer | null = null;
  let connection: DataConnection | null = null;
  let closed = false;
  let attempts = 0;
  let retryTimer = 0;

  const send = (message: PairMessage) => {
    if (connection && connection.open) connection.send(message);
  };

  const destroyPeer = () => {
    if (!peer) return;
    try {
      peer.destroy();
    } catch {
      /* ignore */
    }
    peer = null;
    connection = null;
  };

  const scheduleRetry = (message: string) => {
    if (closed) return;
    attempts += 1;
    const delay = Math.min(8000, 600 * attempts);
    options.handlers.onState('connecting', `${message} (${Math.round(delay / 1000)}s)`);
    window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => {
      destroyPeer();
      connect();
    }, delay);
  };

  const handle = (raw: unknown) => {
    const message = parseMessage(raw);
    if (!message) return;
    switch (message.t) {
      case 'approve':
        options.handlers.onState('paired');
        break;
      case 'reject':
        options.handlers.onState(
          'rejected',
          message.reason === 'busy'
            ? 'வேறு மொபைல் ஏற்கனவே இணைக்கப்பட்டுள்ளது'
            : message.reason === 'secret'
              ? 'QR குறியீடு தவறானது — மீண்டும் ஸ்கேன் செய்யவும்'
              : message.reason === 'unpair'
                ? 'Desktop-ல் இணைப்பு விலக்கப்பட்டது'
                : 'Desktop நிராகரித்தது',
        );
        break;
      case 'project':
        options.handlers.onProject(message.project);
        break;
      case 'run':
        options.handlers.onRun();
        break;
      case 'stop':
        options.handlers.onStop();
        break;
      case 'ping':
        send({ t: 'pong' });
        break;
      default:
        break;
    }
  };

  function connect() {
    if (closed) return;
    options.handlers.onState('connecting', 'Desktop-ஐத் தேடுகிறது…');
    const next = new Peer(phoneId(), { config: ICE });
    peer = next;

    next.on('open', () => {
      if (closed || peer !== next) return;
      const link = next.connect(deskId(options.code), { reliable: true });
      connection = link;
      link.on('open', () => {
        attempts = 0;
        options.handlers.onState('connected');
        link.send({
          t: 'hello',
          v: 1,
          device: options.device,
          secret: options.secret ?? '',
        } satisfies PairMessage);
      });
      link.on('data', handle);
      link.on('close', () => {
        if (connection !== link) return;
        connection = null;
        if (!closed) scheduleRetry('Desktop இணைப்பு துண்டானது');
      });
      link.on('error', () => {
        /* handled by the close event */
      });
    });

    next.on('error', (error) => {
      if (closed || peer !== next) return;
      const type = (error as { type?: string }).type;
      if (type === 'peer-unavailable') {
        scheduleRetry('Desktop கிடைக்கவில்லை — PairM திறந்திருக்கிறதா?');
        return;
      }
      options.handlers.onState('error', describePeerError(error));
      scheduleRetry('மீண்டும் முயற்சிக்கிறது');
    });

    next.on('disconnected', () => {
      if (closed || peer !== next) return;
      try {
        next.reconnect();
      } catch {
        /* ignore */
      }
    });
  }

  connect();

  return {
    send,
    close() {
      closed = true;
      window.clearTimeout(retryTimer);
      send({ t: 'log', text: 'Phone player closed', kind: 'info' });
      destroyPeer();
      options.handlers.onState('closed');
    },
  };
}

/* ------------------------------------------------------------------ */
/* URLs + device helpers                                               */
/* ------------------------------------------------------------------ */

export function mobilePairUrl(code: string, secret: string) {
  const url = new URL('mobile.html', window.location.href);
  url.hash = `p=${code}&s=${secret}`;
  return url.toString();
}

export function readPairFromLocation() {
  const hash = window.location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  const code = (params.get('p') ?? '').trim().toUpperCase();
  const secret = params.get('s') ?? '';
  return { code, secret };
}

export function rememberPhoneCode(code: string) {
  try {
    localStorage.setItem('cvlab.phone-code', code);
  } catch {
    /* ignore */
  }
}

export function readRememberedPhoneCode() {
  try {
    return localStorage.getItem('cvlab.phone-code') ?? '';
  } catch {
    return '';
  }
}

export function phoneDeviceName() {
  const ua = navigator.userAgent;
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/Android/i.test(ua)) return 'Android phone';
  if (/Windows/i.test(ua)) return 'Windows device';
  return 'Phone';
}
