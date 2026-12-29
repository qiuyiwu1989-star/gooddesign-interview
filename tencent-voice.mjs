// 好设计馆托管（Claude 2026-11-26）：小D 语音改用腾讯云
// - 实时语音识别 WebSocket（https://cloud.tencent.com/document/product/1093/48982）：边说边出字
// - 实时语音合成 WebSocket（https://cloud.tencent.com/document/product/1073/94308）：边合成边播放
import crypto from 'node:crypto';
import { WebSocket } from 'ws';

export function tencentConfig() {
  const env = process.env;
  return env.INTERVIEW_TENCENT === '1' && env.TENCENT_SECRET_ID && env.TENCENT_SECRET_KEY && env.TENCENT_APPID
    ? env
    : null;
}

const hmacSha1 = (key, text) => crypto.createHmac('sha1', key).update(text).digest('base64');
const sorted = (params) =>
  Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

// ---------- 实时语音识别 ----------
export function asrUrl(env, terms = []) {
  const now = Math.floor(Date.now() / 1000);
  const params = {
    secretid: env.TENCENT_SECRET_ID,
    timestamp: now,
    expired: now + 3600,
    nonce: crypto.randomInt(1, 2_000_000_000),
    engine_model_type: env.TENCENT_ASR_ENGINE || '16k_zh',
    voice_id: crypto.randomUUID(),
    voice_format: 1,
    needvad: 1,
    vad_silence_time: 800,
    filter_dirty: 1,
    convert_num_mode: 1,
  };
  if (terms.length) params.hotword_list = terms.map((w) => w + '|5').join(',');
  const path = `asr.cloud.tencent.com/asr/v2/${env.TENCENT_APPID}`;
  const signature = encodeURIComponent(hmacSha1(env.TENCENT_SECRET_KEY, `${path}?${sorted(params)}`));
  if (params.hotword_list) params.hotword_list = encodeURIComponent(params.hotword_list);
  return `wss://${path}?${sorted(params)}&signature=${signature}`;
}

// 浏览器 ⇄ 本服务 ⇄ 腾讯：沿用原前端协议（audio / finish），返回 ready / partial / transcript / closed / error
// Legacy clients wait for ready without a context frame.
export function bridgeTencentAsr(client, env) {
  let started = false;
  function start(raw) {
    if (started) return;
    started = true;
    clearTimeout(wait);
    client.off('message', start);
    if (client.readyState !== 1) return;
    let terms = [];
    if (raw && raw.length <= 2048)
      try {
        const data = JSON.parse(String(raw));
        if (data.type === 'context' && Array.isArray(data.terms)) {
          terms = [
            ...new Set(
              data.terms
                .slice(0, 24)
                .filter(
                  (w) =>
                    typeof w === 'string' && /^[a-zA-Z0-9一-龥]{2,10}$/.test(w) && /[a-zA-Z一-龥]/.test(w),
                ),
            ),
          ].slice(0, 18);
        }
      } catch {}
    connectTencent(client, env, terms);
  }
  const wait = setTimeout(start, 450);
  client.once('message', start);
  client.once('close', () => clearTimeout(wait));
  client.once('error', () => {
    clearTimeout(wait);
    client.close();
  });
}
function connectTencent(client, env, terms) {
  const send = (data) => {
    if (client.readyState === 1) client.send(JSON.stringify(data));
  };
  let up,
    ready = false,
    ended = false;
  const timer = setTimeout(() => fail('语音识别连接超时'), 15000);
  function fail(text) {
    clearTimeout(timer);
    send({ type: 'error', text });
    try {
      client.close();
    } catch {}
    try {
      up?.close();
    } catch {}
  }
  try {
    up = new WebSocket(asrUrl(env, terms), { handshakeTimeout: 12000, maxPayload: 1024 * 1024 });
  } catch (e) {
    fail('语音识别连接失败');
    return;
  }
  up.on('message', (raw) => {
    let e;
    try {
      e = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (e.code !== 0) {
      console.warn('[tencent asr]', e.code, e.message);
      fail(
        e.code === 4002
          ? '语音识别鉴权失败'
          : e.code === 4006
            ? '语音识别并发已满，请稍后再试'
            : '语音识别出错，请再说一次',
      );
      return;
    }
    if (!ready) {
      ready = true;
      clearTimeout(timer);
      send({ type: 'ready' });
    }
    const r = e.result;
    if (r && typeof r.voice_text_str === 'string')
      send({
        type: r.slice_type === 2 ? 'transcript' : 'partial',
        index: r.index ?? 0,
        text: r.voice_text_str,
      });
    if (e.final === 1) {
      send({ type: 'closed', final: true });
      try {
        client.close();
      } catch {}
      try {
        up.close();
      } catch {}
    }
  });
  up.on('unexpected-response', (_q, r) => {
    r.resume();
    fail(`腾讯语音识别拒绝连接（HTTP ${r.statusCode}）`);
  });
  up.on('error', () => fail('语音识别连接失败'));
  up.on('close', () => {
    clearTimeout(timer);
    if (client.readyState === 1) {
      send({ type: 'closed' });
      client.close();
    }
  });
  client.on('message', (raw) => {
    let e;
    try {
      e = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (up.readyState !== 1) return;
    if (e.type === 'audio' && typeof e.audio === 'string' && !ended && up.bufferedAmount < 500000)
      up.send(Buffer.from(e.audio, 'base64'));
    if (e.type === 'finish' && !ended) {
      ended = true;
      up.send(JSON.stringify({ type: 'end' }));
      setTimeout(() => {
        try {
          up.close();
        } catch {}
      }, 8000);
    }
  });
  client.on('close', () => {
    if (!ended && up.readyState === 1) {
      ended = true;
      try {
        up.send(JSON.stringify({ type: 'end' }));
      } catch {}
    }
    setTimeout(() => {
      try {
        up.close();
      } catch {}
    }, 3000);
  });
  client.on('error', () => {
    try {
      up.close();
    } catch {}
  });
}

// ---------- 实时语音合成（mp3 流） ----------
export function ttsUrl(env, text, voice, { codec = 'mp3', sampleRate = 24000 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const params = {
    Action: 'TextToStreamAudioWS',
    AppId: Number(env.TENCENT_APPID),
    SecretId: env.TENCENT_SECRET_ID,
    Timestamp: now,
    Expired: now + 600,
    SessionId: crypto.randomUUID(),
    Text: text,
    VoiceType: Number(voice || env.TENCENT_TTS_VOICE || 403003),
    Codec: codec,
    SampleRate: sampleRate,
    Speed: Number(env.TENCENT_TTS_SPEED || 0.2),
    Volume: 0,
  };
  const signature = hmacSha1(env.TENCENT_SECRET_KEY, `GETtts.cloud.tencent.com/stream_ws?${sorted(params)}`);
  const query = Object.keys(params)
    .sort()
    .map((k) => `${k}=${encodeURIComponent(params[k])}`)
    .join('&');
  return `wss://tts.cloud.tencent.com/stream_ws?${query}&Signature=${encodeURIComponent(signature)}`;
}
// 逐帧回调 onChunk(Buffer)；返回 Promise，合成结束时 resolve；失败 reject
export function ttsStream(env, text, onChunk, { signal, voice } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(ttsUrl(env, text.slice(0, 600), voice), {
      handshakeTimeout: 10000,
      maxPayload: 8 * 1024 * 1024,
    });
    let got = false;
    const stop = () => {
      try {
        ws.close();
      } catch {}
    };
    signal?.addEventListener(
      'abort',
      () => {
        stop();
        reject(Error('aborted'));
      },
      { once: true },
    );
    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        got = true;
        onChunk(Buffer.from(data));
        return;
      }
      let e;
      try {
        e = JSON.parse(String(data));
      } catch {
        return;
      }
      if (e.code && e.code !== 0) {
        stop();
        reject(Error(`腾讯语音合成失败（${e.code} ${e.message || ''}）`));
        return;
      }
      if (e.final === 1) {
        stop();
        got ? resolve() : reject(Error('腾讯语音合成没有返回音频'));
      }
    });
    ws.on('unexpected-response', (_q, r) => {
      r.resume();
      reject(Error(`腾讯语音合成拒绝连接（HTTP ${r.statusCode}）`));
    });
    ws.on('error', (e) => reject(e));
    ws.on('close', () => {
      if (got) resolve();
    });
  });
}
