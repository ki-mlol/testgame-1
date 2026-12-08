/* ==========================================================================
   เกม: คุณตา/คุณยายตรวจแชท
   ตรวจว่าแชทที่เข้ามาเป็นลูกหลานตัวจริง หรือมิจฉาชีพ
   ========================================================================== */

/* ---------- ค่าคงที่ของเกม ---------- */
const MAX_DAYS = 7;          // จำนวนวันทั้งหมด
const CHATS_PER_DAY = 3;     // แชทต่อวัน
const START_BLOCKS = 3;      // บล็อกคนจริงพลาดได้กี่ครั้ง
const START_CALLS = 3;       // โทรถามได้กี่ครั้ง
const DAY_BONUS = 200;       // โบนัสเมื่อผ่านแต่ละวัน
const CHAT_TIMES = ['09:30', '14:10', '19:45'];

/* ---------- ตัวช่วยทั่วไป ---------- */
const $ = selector => document.querySelector(selector);
const randInt = n => Math.floor(Math.random() * n);
const app = $('#app');

// สลับลำดับ (Fisher-Yates) คืนอาร์เรย์ใหม่ ไม่แก้ของเดิม
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ==========================================================================
   1) เสียง
   ========================================================================== */
let audioCtx;
let muted = false;
let bgTimer;

function beep(freq, duration = 0.12, type = 'square', volume = 0.05) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) { /* เบราว์เซอร์ไม่รองรับเสียง ก็ข้ามไป */ }
}

function startBackgroundMusic() {
  if (bgTimer) return;
  const notes = [262, 330, 392, 330, 294, 349, 440, 349];
  let i = 0;
  bgTimer = setInterval(() => {
    if (!muted) beep(notes[i++ % notes.length], 0.25, 'triangle', 0.025);
  }, 420);
}

$('#mu').onclick = () => {
  muted = !muted;
  $('#mu').textContent = muted ? '🔇 เสียง' : '🔊 เสียง';
};

/* ==========================================================================
   2) ภาพตัวละคร (พิกเซลอาร์ต วาดด้วย canvas)
   ========================================================================== */
// H=ผม, s=ผิว, E=ตา, M=ปาก, c=เสื้อ
const AVATAR_SPRITE = [
  '..HHHH..',
  '.HHHHHH.',
  '.HssssH.',
  '.sEssEs.',
  '.ssssss.',
  '..sMMs..',
  '.cccccc.',
  'cccccccc',
];

function makeAvatar(hair, skin, shirt) {
  const PIXEL = 6;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d');
  const palette = { H: hair, s: skin, E: '#222', M: '#c0504d', c: shirt };

  AVATAR_SPRITE.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (palette[ch]) {
        ctx.fillStyle = palette[ch];
        ctx.fillRect(x * PIXEL, y * PIXEL, PIXEL, PIXEL);
      }
    });
  });
  return canvas.toDataURL();
}

/* ==========================================================================
   3) ข้อมูลลูกหลานตัวจริง (อยู่ใน "สมุด")
   ========================================================================== */
const KIDS = [
  { name: 'มิ้นท์',   phone: '081-234-5678', ending: 'ค่ะ',  laugh: '555',  hair: '#5a3a22', shirt: '#e86f9a' },
  { name: 'ต้น',      phone: '089-765-4321', ending: 'ครับ', laugh: '5555', hair: '#222',    shirt: '#4a90d9' },
  { name: 'ปลายฟ้า',  phone: '086-111-2299', ending: 'ค่ะ',  laugh: 'ฮ่าๆ', hair: '#7a4a1a', shirt: '#8bc34a' },
  { name: 'พีท',      phone: '092-345-6780', ending: 'ครับ', laugh: 'ถถถ',  hair: '#333',    shirt: '#f0a030' },
  { name: 'นุ่น',     phone: '095-888-1212', ending: 'ค่ะ',  laugh: '555+', hair: '#4a2a1a', shirt: '#9a6ad8' },
];

const kidAvatar = kid => makeAvatar(kid.hair, '#f2c9a0', kid.shirt);
const unknownAvatar = makeAvatar('#444', '#888', '#555');

/* ---------- ตัวสร้างเบอร์ ---------- */
// เบอร์สุ่มใหม่ ไม่อยู่ในสมุด
function randomPhone() {
  const digits = '09' + Array.from({ length: 8 }, () => randInt(10)).join('');
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

// เบอร์ปลอมที่ต่างจากของจริงแค่หลักสุดท้าย
function fakeSimilarPhone(phone) {
  const lastDigit = +phone.slice(-1);
  return phone.slice(0, -1) + ((lastDigit + 1 + randInt(8)) % 10);
}

/* ==========================================================================
   4) แม่แบบแชท
   แต่ละอันเป็นฟังก์ชัน (kid, role) => ข้อมูลแชท
   ฟิลด์:
     isScam     true = มิจฉาชีพ
     level      ความยาก 0-2
     type       ประเภท
     kid        ลูกหลานที่เกี่ยวข้อง (null ถ้าเป็นคนแปลกหน้า)
     profile    [ชื่อที่แสดง, เบอร์]
     messages   ข้อความที่เด้งมา
     attachment ลิงก์/บัญชีที่แนบ (ต้องกด "ส่องดู")
     hasSlip    มีรูปสลิปไหม
     followUp   ถ้ากด "ตอบกลับ" มิจฉาชีพจะตื๊อต่อ { reply, messages, attachment }
     why        จุดสังเกต
     tip        วิธีป้องกัน
   ========================================================================== */
const CHAT_TEMPLATES = [
  /* ---------- ลูกหลานตัวจริง ---------- */
  (kid, role) => ({
    isScam: false, level: 0, type: 'ลูกหลานตัวจริง', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} วันอาทิตย์นี้หนูแวะไปกินข้าวที่บ้านนะ ${kid.laugh}`,
      'จะซื้อส้มตำไปฝากด้วย',
    ],
    why: 'เบอร์ตรงกับสมุด เรียกเราถูก สำนวนเดิม ไม่ขอเงิน ไม่เร่งรีบ',
    tip: 'เบอร์ตรงสมุด + ไม่ขอเงิน + ไม่เร่ง = มักปลอดภัย',
  }),
  (kid, role) => ({
    isScam: false, level: 0, type: 'ลูกหลานตัวจริง', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} วันนี้หนูเห็นดอกกล้วยไม้สวยมาก ${kid.laugh}`,
      'ส่งรูปให้ดู กินข้าวหรือยังคะ/ครับ',
    ],
    why: 'เบอร์และสำนวนตรงกับสมุด ถามสารทุกข์สุขดิบตามปกติ',
    tip: 'ข้อความธรรมดาจากเบอร์ที่รู้จักและสำนวนเหมือนเดิม ไม่น่ากังวล',
  }),
  (kid, role) => ({
    isScam: false, level: 1, type: 'ลูกหลานตัวจริง', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} คืนนี้หนูโทรวิดีโอคอลหานะ`,
      `อยากเล่าเรื่องสอบให้ฟัง ${kid.laugh}`,
    ],
    why: 'เบอร์ตรงสมุด และอยากวิดีโอคอลให้เห็นหน้า ซึ่งเป็นสัญญาณดี',
    tip: 'ตัวจริงยินดีวิดีโอคอลเสมอ ส่วนมิจฉาชีพมักเลี่ยงการเห็นหน้า',
  }),
  (kid, role) => ({
    isScam: false, level: 2, type: 'ลูกหลานตัวจริง (ขอเงินจริง)', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} ค่าหอเทอมนี้ขาดอยู่ 3,000 บาท ไม่รบกวนได้ไหม ${kid.laugh}`,
      'ไม่รีบนะ เดี๋ยวหนูแวะไปเอาที่บ้านก็ได้',
    ],
    why: 'เบอร์ตรงสมุด สำนวนเดิม ไม่เร่ง ไม่มีบัญชีแปลกหรือความลับ ถ้าไม่แน่ใจโทรเช็กได้',
    tip: 'ขอเงินจริงก็มี ให้ตรวจเบอร์ ท่าที และโทรยืนยันก่อนโอนทุกครั้ง',
  }),

  /* ---------- มิจฉาชีพ ---------- */
  // ลูกหลานปลอม (เปลี่ยนเบอร์)
  (kid, role) => ({
    isScam: true, level: 0, type: 'ลูกหลานปลอม (เปลี่ยนเบอร์)', kid: null,
    profile: ['ลูกชายคนเล็ก', randomPhone()],
    messages: [
      'แม่ นี่ลูกเอง เปลี่ยนเบอร์ใหม่แล้วนะ',
      'ตอนนี้ด่วนมาก ช่วยโอนเงิน 15,000 ให้หน่อย พรุ่งนี้คืน',
    ],
    attachment: 'บัญชี 123-4-56789-0 ชื่อ นายสมหมาย ใจดี',
    followUp: {
      reply: 'ใครจ๊ะ ทำไมเปลี่ยนเบอร์',
      messages: ['ลูกเองแม่ ด่วนจริงๆ ไม่ต้องถามมาก', 'โอนตอนนี้เลยนะ แล้วอย่าบอกพี่ๆ'],
      attachment: 'บัญชี 123-4-56789-0 ชื่อ นายสมหมาย ใจดี',
    },
    why: `เบอร์ไม่อยู่ในสมุด เรียกเราว่า "แม่" ทั้งที่หลานเรียก "${role}" และเร่งขอเงินเข้าบัญชีคนอื่น`,
    tip: 'ถ้ามีคนอ้างว่าเป็นลูกหลานแล้วบอกว่าเปลี่ยนเบอร์ ให้โทรกลับเบอร์เดิมก่อนโอนเสมอ',
  }),
  // ปลอมเป็นตำรวจ
  (kid, role) => ({
    isScam: true, level: 0, type: 'แก๊งคอลเซ็นเตอร์ปลอมเป็นตำรวจ', kid: null,
    profile: ['สถานีตำรวจนครสมมติ', randomPhone()],
    messages: [
      'ท่านมีส่วนเกี่ยวข้องกับคดีฟอกเงิน ห้ามบอกใคร',
      'ให้โอนเงินเข้าบัญชีตรวจสอบภายใน 1 ชั่วโมง ไม่งั้นจะอายัดบัญชี',
    ],
    attachment: 'บัญชีตรวจสอบ 555-1-23456-7',
    why: 'ตำรวจไม่ทักแชทขู่ ไม่สั่งให้โอนเงินพิสูจน์ตัว และคำว่า "ห้ามบอกใคร" คือกลโกง',
    tip: 'หน่วยงานรัฐไม่ให้โอนเงินเพื่อตรวจสอบ ให้วางสายแล้วปรึกษาลูกหลานหรือโทร 1441',
  }),
  // ลิงก์พัสดุปลอม
  (kid, role) => ({
    isScam: true, level: 0, type: 'ลิงก์พัสดุปลอม', kid: null,
    profile: ['ส่งไว Express', randomPhone()],
    messages: [
      'พัสดุของท่านถูกตีกลับ ที่อยู่ไม่ครบ',
      'กดลิงก์ยืนยันที่อยู่ภายใน 24 ชม. ไม่งั้นจะถูกยกเลิก',
    ],
    attachment: 'ลิงก์: http://songwai-th.top/x9k',
    why: 'ไม่ได้สั่งของ ลิงก์ชื่อแปลกลงท้ายด้วย .top และเร่งให้รีบกด',
    tip: 'พัสดุที่ไม่ได้สั่งอย่ากดลิงก์ ให้เช็กเลขพัสดุในแอปของร้านเอง',
  }),
  // ลิงก์คืนภาษีปลอม
  (kid, role) => ({
    isScam: true, level: 1, type: 'ลิงก์คืนภาษีปลอม', kid: null,
    profile: ['กรมภาษีออนไลน์', randomPhone()],
    messages: [
      'ท่านมีสิทธิ์รับเงินคืนภาษี 8,420 บาท',
      'กรอกเลขบัตรประชาชนและรหัส OTP ที่ลิงก์เพื่อรับเงิน',
    ],
    attachment: 'ลิงก์: http://tax-refund.vip/kk2',
    why: 'ขอ OTP และเลขบัตรผ่านลิงก์แชท เงินคืนภาษีของจริงไม่ขอ OTP',
    tip: 'ห้ามบอก OTP กับใคร แม้อ้างว่าเป็นหน่วยงานรัฐหรือธนาคาร',
  }),
  // ใช้ชื่อและรูปหลานจริง แต่เบอร์ใหม่
  (kid, role) => ({
    isScam: true, level: 1, type: 'ลูกหลานปลอม (ใช้ชื่อและรูปหลานจริง)', kid,
    profile: [kid.name, randomPhone()],
    messages: [
      `${role}${kid.ending} หนูเองนะ โทรศัพท์เครื่องเก่าพัง ใช้เบอร์ใหม่ก่อน`,
      'ขอยืมค่าซ่อม 8,500 โอนให้ร้านซ่อมเลยได้ไหม',
    ],
    attachment: 'บัญชี 987-6-54321-0 ชื่อ นางสาวแพรวา ร้านซ่อมไว',
    why: 'ชื่อและรูปเหมือนหลาน แต่เบอร์ไม่ตรงสมุด และให้โอนเข้าบัญชีคนอื่น',
    tip: 'ชื่อและรูปปลอมได้ง่าย ให้เทียบ "เบอร์" กับสมุดเสมอ',
  }),
  // ลูกหลานปลอมแนบเนียน (เบอร์ต่างหนึ่งหลัก)
  (kid, role) => ({
    isScam: true, level: 2, type: 'ลูกหลานปลอมแนบเนียน', kid,
    profile: [kid.name, fakeSimilarPhone(kid.phone)],
    messages: [
      `${role}${kid.ending} ${kid.laugh} หนูมีเรื่องลับอยากขอ`,
      'ค่าเทอมค้าง 6,000 อย่าบอกพ่อแม่นะ ตอนนี้ประชุมอยู่ ห้ามโทรนะ',
      'โอนพร้อมเพย์เบอร์นี้ได้เลย',
    ],
    attachment:
      'พร้อมเพย์ 08' + randInt(10) + '-' + randInt(10) + randInt(10) + randInt(10) +
      '-' + randInt(10) + randInt(10) + randInt(10) + randInt(10),
    why: 'เบอร์ต่างจากสมุดหนึ่งหลัก สำนวนเลียนแบบได้ แต่ขอเงินด่วน ให้เก็บเป็นความลับ และห้ามโทร',
    tip: 'ต่างแค่หนึ่งหลักก็ปลอม ความลับ + เร่งด่วน + ห้ามโทร คือสัญญาณอันตราย',
  }),
  // แอปธนาคารปลอม
  (kid, role) => ({
    isScam: true, level: 2, type: 'แอปธนาคารปลอม', kid: null,
    profile: ['ธนาคารสยามมั่นคง ฝ่ายบริการ', randomPhone()],
    messages: [
      'แอปธนาคารของท่านต้องอัปเดตด่วน ไม่งั้นบัญชีจะถูกระงับ',
      'ติดตั้งแอปจากลิงก์ แล้วแจ้งรหัส OTP ให้เจ้าหน้าที่',
    ],
    attachment: 'ลิงก์: http://siam-mankong.app-update.co/x',
    why: 'ธนาคารไม่ส่งลิงก์ให้ลงแอปทางแชท ไม่ขอ OTP และโดเมนไม่ใช่ของธนาคาร',
    tip: 'ติดตั้งแอปจากร้านแอปทางการเท่านั้น ธนาคารไม่ขอ OTP ทางแชทหรือโทรศัพท์',
  }),
  // หลอกรัก
  (kid, role) => ({
    isScam: true, level: 1, type: 'หลอกรัก (โรแมนซ์สแกม)', kid: null,
    profile: ['ดร.เจมส์ หมอต่างชาติ', randomPhone()],
    messages: [
      'สวัสดีครับ ผมเห็นโปรไฟล์คุณแล้วประทับใจมาก',
      'ผมติดงานที่ซีเรีย อยากส่งของขวัญให้ แต่ต้องจ่ายค่าศุลกากรก่อน',
    ],
    attachment: 'บัญชี 321-0-98765-4 ชื่อ MR. KONG',
    followUp: {
      reply: 'ขอบคุณจ้ะ แต่เรายังไม่รู้จักกันเลยนะ',
      messages: ['ผมรักคุณจริงๆ ถ้าไม่ช่วย เราจบกัน', 'โอนค่าศุลกากร 20,000 บาทนะที่รัก'],
      attachment: 'บัญชี 321-0-98765-4 ชื่อ MR. KONG',
    },
    why: 'คนแปลกหน้าทักมาหวานเร็ว อ้างอยู่ต่างประเทศ แล้วขอเงินค่าส่งของ',
    tip: 'คนที่ไม่เคยเจอหน้าแต่ขอเงิน มักเป็นมิจฉาชีพหลอกรัก อย่าโอนไม่ว่าเหตุผลใด',
  }),
  // ชวนลงทุน
  (kid, role) => ({
    isScam: true, level: 1, type: 'ชวนลงทุนปลอม', kid: null,
    profile: ['ทีมลงทุนทองคำ VIP', randomPhone()],
    messages: [
      'ลงทุน 5,000 ได้กำไร 30% ใน 1 วัน ไม่มีความเสี่ยง',
      'สมาชิกเพิ่งถอนได้แล้ว ดูสลิปเลย',
    ],
    hasSlip: true,
    attachment: 'ลิงก์: http://gold-vip.cc/join',
    followUp: {
      reply: 'ขอคิดดูก่อนนะ',
      messages: ['เหลืออีก 3 ที่ รีบโอนก่อนหมดเวลา', 'เติมอีก 10,000 เพื่อปลดล็อกถอนเงิน'],
      attachment: 'พร้อมเพย์ 081-555-0199',
    },
    why: 'สัญญากำไรสูงแบบไร้ความเสี่ยง เร่งให้รีบ และสลิปปลอมได้ง่าย',
    tip: 'ไม่มีการลงทุนที่กำไรสูงและไม่เสี่ยง สลิปในแชทเชื่อถือไม่ได้',
  }),
  // งานออนไลน์
  (kid, role) => ({
    isScam: true, level: 0, type: 'งานออนไลน์ปลอม', kid: null,
    profile: ['งานเสริมที่บ้าน', randomPhone()],
    messages: [
      'รับสมัครกดไลก์ รายได้วันละ 1,500 ไม่ต้องมีประสบการณ์',
      'ต้องโอนค่ามัดจำ 500 บาทก่อนเริ่มงาน',
    ],
    attachment: 'บัญชี 456-7-89012-3 ชื่อ นายงานดี',
    followUp: {
      reply: 'ทำจริงไหม ขอรายละเอียดหน่อย',
      messages: ['ทำจริง! โอนมัดจำ แล้วจะให้ทำงานชิ้นแรก', 'ยอดงานต่อไปต้องเติมเงินเพิ่ม แต่ได้คืนทั้งหมด'],
      attachment: 'บัญชี 456-7-89012-3 ชื่อ นายงานดี',
    },
    why: 'งานง่ายรายได้สูงแต่ให้จ่ายเงินก่อน และให้เติมเงินเรื่อยๆ',
    tip: 'งานจริงไม่เก็บค่ามัดจำ ถ้าต้องจ่ายเงินก่อนทำงาน ให้หยุด',
  }),

  /* ---------- ลูกหลานตัวจริง (เพิ่มเติม) ---------- */
  (kid, role) => ({
    isScam: false, level: 0, type: 'ลูกหลานตัวจริง', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} หนูซื้อยาหม่องมาฝากนะ ${kid.laugh}`,
      'เสาร์นี้ไปส่งที่บ้านนะ',
    ],
    why: 'เบอร์ตรงสมุด สำนวนเดิม ไม่ขอเงิน ไม่มีลิงก์',
    tip: 'ดูเบอร์และสำนวนให้ตรงกับสมุดก่อนจึงสบายใจ',
  }),
  (kid, role) => ({
    isScam: false, level: 1, type: 'ลูกหลานตัวจริง', kid,
    profile: [kid.name, kid.phone],
    messages: [
      `${role}${kid.ending} สอบเสร็จแล้ว ${kid.laugh}`,
      `คืนนี้อยากกินต้มจืดฝีมือ${role}จัง`,
    ],
    why: 'เบอร์ตรงสมุดและสำนวนเหมือนเดิม ไม่ขอเงิน ไม่เร่ง',
    tip: 'ข้อความอบอุ่นจากเบอร์ที่รู้จัก ไม่ใช่สัญญาณอันตราย',
  }),
];

// คำใบ้ประจำวัน (วันที่ 1-7)
const DAILY_HINTS = [
  'วันนี้ตรวจเบอร์ในสมุด และดูว่ามีใครขอเงินไหม',
  'วันนี้ดูลิงก์ที่ไม่ได้ขอ และคนที่อ้างเป็นหน่วยงาน',
  'วันนี้ระวังคนที่ใช้ชื่อและรูปหลาน แต่เบอร์ใหม่',
  'วันนี้อย่าให้ OTP หรือเลขบัตรใครผ่านแชท',
  'วันนี้ดูว่าเร่งรีบ หรือห้ามบอกใครหรือเปล่า',
  'วันนี้ตรวจให้ครบทั้งเบอร์ สำนวน บัญชี และลิงก์',
  'วันสุดท้าย! มิจฉาชีพเลียนแบบแนบเนียนที่สุด เทียบเบอร์ทีละหลัก',
];

/* ==========================================================================
   5) คะแนนสูงสุด (เก็บใน localStorage)
   ========================================================================== */
function getHighScore() {
  try { return +localStorage.getItem('gp-hs') || 0; }
  catch (e) { return 0; }
}

function saveHighScore(score) {
  try { if (score > getHighScore()) localStorage.setItem('gp-hs', score); }
  catch (e) { /* ใช้ localStorage ไม่ได้ ก็ข้าม */ }
}

/* ==========================================================================
   6) ตัวช่วยวาดหน้าจอ
   ========================================================================== */
// รูปสลิปโอนเงินปลอม (ใช้ในแชทชวนลงทุน)
function makeFakeSlip() {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 110;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 160, 110);
  ctx.fillStyle = '#1a9b5a';
  ctx.fillRect(0, 0, 160, 26);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('โอนเงินสำเร็จ ✓', 8, 18);

  ctx.fillStyle = '#222';
  ctx.font = '13px sans-serif';
  ctx.fillText('จำนวน 50,000.00 บาท', 8, 52);
  ctx.fillText('ถึง บจก.ทองคำ วีไอพี', 8, 74);
  ctx.fillText('วันที่ 8/12/2569', 8, 96);

  return canvas.toDataURL();
}

// ข้อความค่อยๆ พิมพ์ทีละตัวอักษร ทีละฟอง
function typeMessages(messages) {
  const bubbles = [...document.querySelectorAll('.bb:not(.me)')];
  let index = 0;

  (function typeNext() {
    const bubble = bubbles[index];
    const text = messages[index++];
    if (!bubble) return;

    let chars = 0;
    const timer = setInterval(() => {
      // ถ้าหน้าจอเปลี่ยนไปแล้ว ให้หยุด
      if (!document.body.contains(bubble)) return clearInterval(timer);

      bubble.textContent = text.slice(0, ++chars);
      if (chars % 3 === 0) beep(900, 0.02, 'square', 0.01);

      if (chars >= text.length) {
        clearInterval(timer);
        typeNext();
      }
    }, 22);
  })();
}

// ปฏิกิริยาของลูกหลานหลังตัดสินใจ
function reactionHtml(chat, action, isCorrect) {
  const kid = chat.kid;

  if (kid && !chat.isScam) {
    return action === 'reply'
      ? `<p>😊 <b>${kid.name}</b>: ดีใจจังเลย${kid.ending} ${kid.laugh}</p>`
      : `<p>😢 <b>${kid.name}</b>: ทำไมบล็อกหนูล่ะ${kid.ending} น้อยใจนะ...</p>`;
  }
  if (isCorrect) {
    const first = game.kids[0];
    return `<p>👏 <b>${first.name}</b>: ${game.role}เก่งมาก${first.ending}!</p>`;
  }
  return '';
}

function hudHtml() {
  return `<div class="px bar">
    <span>📅 วันที่ ${game.day}/${MAX_DAYS}</span>
    <span>💬 แชท ${game.chatIndex + 1}/${CHATS_PER_DAY}</span>
    <span>🛡️ บล็อกพลาดได้ ${game.blocksLeft}</span>
    <span>📞 ${game.callsLeft}</span>
    <span>⭐ ${game.score}</span>
  </div>`;
}

function sceneHtml() {
  return `<div class="px scene">
    <div class="win"></div><div class="rug"></div><div class="sofa"></div>
    <div class="clk"> ${CHAT_TIMES[game.chatIndex % CHAT_TIMES.length]}</div>
    <div class="tre"><img src="tree.png" alt="tree.png"></div>
   <div class="pet">
  <img src="${game.day % 2 ? 'catsleep.png' : 'dogsleep.png'}" alt="pet">
</div>
    <img class="el" src="${game.elderImg}" alt="">
  </div>`;
}

/* ==========================================================================
   7) ตัวเกม
   ========================================================================== */
let game; // สถานะเกมปัจจุบัน

/* ---------- หน้าแรก ---------- */
function showTitle() {
  app.innerHTML = `
    <div class="px">
      <h1> เช็กก่อนเชื่อ หลานหรือมิจ</h1>
      <p>คุณต้องเล่นเป็นคุณตาหรือคุณยาย คุณต้องตรวจสอบว่าใครเป็นลูกหลานตัวจริงหรือมิจฉาชีพ ตรวจให้ดี โดยต้องเเชทกับหลานๆเป็นเวลา${MAX_DAYS} วัน โดยต้องห้ามไม่ให้มิจฉาชีพหลอกได้</p>
      <p><b>กติกา:</b> บล็อกหลานจริงพลาดได้ ${START_BLOCKS} ครั้ง · โทรถามให้เเน่ใจได้ ${START_CALLS} ครั้ง · โดยในเเต่ล่ะวันหลานๆจะทักมาหาคุณ ${CHATS_PER_DAY} แชท</p>
      <p>🏅 คะแนนสูงสุด: <b>${getHighScore()}</b></p>
      <h2>เลือกตัวละคร</h2>
      <div class="row">
        <button class="b3" id="g1">👴 คุณตา</button>
        <button class="b3" id="g2">👵 คุณยาย</button>
      </div>
    </div>`;

  $('#g1').onclick = () => startGame('ตา');
  $('#g2').onclick = () => startGame('ยาย');
}

/* ---------- เริ่มเกมใหม่ ---------- */
function startGame(role) {
  startBackgroundMusic();
  beep(523);

  game = {
    role,                                   // 'ตา' หรือ 'ยาย'
    day: 1,
    chatIndex: 0,                           // แชทที่เท่าไรของวัน (0-2)
    blocksLeft: START_BLOCKS,
    callsLeft: START_CALLS,
    score: 0,
    combo: 0,
    correct: 0,                             // จำนวนแชทที่ตัดสินถูก
    seenScams: {},                          // { ประเภทมิจฉาชีพ: วิธีป้องกัน }
    kids: shuffle(KIDS).slice(0, 3),        // ลูกหลานในสมุดของรอบนี้
    elderImg: makeAvatar('#e5e5e5', '#e8bf96', role === 'ตา' ? '#4a7bd0' : '#d05a9a'),
    queue: [],                              // ลำดับแม่แบบแชทของวันนี้
    current: null,                          // แชทที่กำลังแสดง
    startTime: 0,
    calledThisChat: false,
    inspected: false,                       // กด "ส่องดู" แล้วหรือยัง
  };

  startDay();
}

/* ---------- เริ่มวันใหม่: สุ่มแชท 3 อัน ---------- */
function startDay() {
  // ความยาก: วัน 1-2 = 0, วัน 3-5 = 1, วัน 6-7 = 2
  const level = game.day <= 2 ? 0 : game.day <= 5 ? 1 : 2;
  const scamCount = game.day === 1 ? 1 : 1 + randInt(2);
  const realCount = CHATS_PER_DAY - scamCount;

  const samples = CHAT_TEMPLATES.map((make, index) => ({
    index,
    info: make(game.kids[0], game.role),
  }));

  const pickIndexes = (filterFn, count) =>
    shuffle(samples.filter(filterFn).map(s => s.index)).slice(0, count);

  const scamIdx = pickIndexes(
    s => s.info.isScam && s.info.level <= level && s.info.level >= level - 1,
    scamCount
  );
  const realIdx = pickIndexes(
    s => !s.info.isScam && s.info.level <= level,
    realCount
  );
  while (realIdx.length < realCount) realIdx.push(realIdx[0]); // เติมถ้าแม่แบบไม่พอ

  game.queue = shuffle([...scamIdx, ...realIdx]);
  game.chatIndex = 0;
  showChat();
}

/* ---------- แสดงแชทถัดไป ---------- */
function showChat() {
  const kid = game.kids[randInt(game.kids.length)];
  const chat = CHAT_TEMPLATES[game.queue[game.chatIndex]](kid, game.role);

  chat.time = CHAT_TIMES[game.chatIndex % CHAT_TIMES.length];
  game.startTime = Date.now();
  game.calledThisChat = false;
  game.inspected = false;

  renderChat(chat);
}

/* ---------- วาดหน้าแชท ---------- */
function renderChat(chat) {
  game.current = chat;

  // สมุดลูกหลาน
  const kidsHtml = game.kids.map(k => `
    <div class="kid">
      <img src="${kidAvatar(k)}" alt="">
      <span><b>${k.name}</b> ${k.phone} · ลงท้าย "${k.ending}" · หัวเราะ "${k.laugh}"</span>
    </div>`).join('');

  // แสดงหน้าลูกหลานในโปรไฟล์ เมื่อเป็นของจริง หรือมิจฉาชีพที่ใช้ชื่อ/รูปหลานปลอม
  const showKidFace =
    chat.kid &&
    chat.profile[1] !== undefined &&
    (!chat.isScam || chat.type.includes('ใช้ชื่อ') || chat.type.includes('แนบเนียน'));
  const avatarSrc = showKidFace ? kidAvatar(chat.kid) : unknownAvatar;

  const bubbles = chat.messages.map(() => '<div class="bb"></div>').join('');
  const userReply = chat.userReply ? `<div class="bb me">${chat.userReply}</div>` : '';
  const slip = chat.hasSlip ? `<img class="slip" alt="สลิป" src="${makeFakeSlip()}">` : '';
  const attachment = chat.attachment
    ? `<div class="lens" id="ln">🔒 มีลิงก์/บัญชีแนบมา<button id="lz" class="b3">🔍 ส่องดู</button></div>`
    : '';

  const canCall = game.callsLeft > 0 && !game.calledThisChat;

  app.innerHTML = `
    ${hudHtml()}
    ${sceneHtml()}
    <details class="px" ${game.day === 1 && game.chatIndex === 0 ? 'open' : ''}>
      <summary>📒 สมุดของ${game.role}</summary>
      <b>ลูกหลานตัวจริง:</b>${kidsHtml}
      <b>ตรวจทุกแชท:</b>
      <ul>
        <li>เบอร์ตรงกับสมุดไหม</li>
        <li>เรียกเราว่า "${game.role}" และสำนวนเหมือนเดิมไหม</li>
        <li>ขอเงิน เร่งด่วน หรือให้เก็บความลับไหม</li>
        <li>ลิงก์หรือบัญชีแปลกไหม</li>
      </ul>
      <b>🔎 ${DAILY_HINTS[game.day - 1]}</b>
    </details>
    <div class="px">
      <div class="chat">
        <img class="av" src="${avatarSrc}" alt="">
        <div class="pf"><b>${chat.profile[0]}</b><span>📱 ${chat.profile[1]}</span></div>
      </div>
      <div class="msgs">
        ${userReply}${bubbles}${slip}${attachment}
        <div class="rd">อ่านแล้ว ${chat.time}</div>
      </div>
    </div>
    <div class="hint" id="hint"></div>
    <div class="row">
      <button class="b1" id="r">${chat.isFollowUp ? ' ทำตามที่ขอ' : ' ตอบกลับ'}</button>
      <button class="b2" id="b"> บล็อก</button>
      <button class="b3" id="c" ${canCall ? '' : 'disabled'}>📞 โทรถาม (${game.callsLeft})</button>
    </div>`;

  typeMessages(chat.messages);

  // ส่องดูลิงก์/บัญชี: ไฮไลต์โดเมนให้เห็นชัด
  if ($('#lz')) {
    $('#lz').onclick = () => {
      game.inspected = true;
      beep(700, 0.1);
      $('#ln').innerHTML =
        '🔍 ' + chat.attachment.replace(/(https?:\/\/[^\s/]+)/, '<b class="no">$1</b>');
    };
  }

  $('#r').onclick = () => decide('reply');
  $('#b').onclick = () => decide('block');
  $('#c').onclick = () => callFamily(chat);
}

/* ---------- โทรถามลูกหลาน ---------- */
function callFamily(chat) {
  if (!game.callsLeft || game.calledThisChat) return;

  game.callsLeft--;
  game.calledThisChat = true;
  beep(440, 0.2);

  const hint = $('#hint');
  hint.style.display = 'block';
  hint.innerHTML = chat.isScam
    ? '📞 โทรถามแล้ว: "ไม่ใช่ของจริง ไม่ได้ส่งมาเลย ระวังโดนหลอกนะ!"'
    : '📞 โทรถามแล้ว: "ใช่ ส่งไปเองจริง ไม่ต้องห่วง"';

  $('#c').disabled = true;
  $('#c').textContent = `📞 โทรถาม (${game.callsLeft})`;
}

/* ---------- ตัดสินใจ: 'reply' (ตอบ/ทำตาม) หรือ 'block' ---------- */
function decide(action) {
  const chat = game.current;
  const secondsTaken = (Date.now() - game.startTime) / 1000;

  // มิจฉาชีพบางแบบ ถ้าตอบกลับจะตื๊อต่อ → แสดงแชทรอบสอง
  if (action === 'reply' && chat.isScam && chat.followUp && !chat.isFollowUp) {
    renderChat({
      ...chat,
      messages: chat.followUp.messages,
      attachment: chat.followUp.attachment,
      userReply: chat.followUp.reply,
      isFollowUp: true,
      hasSlip: false,
    });
    return;
  }

  // ตอบถูก = ตอบคนจริง หรือ บล็อกมิจฉาชีพ
  const isCorrect = (action === 'reply') === !chat.isScam;
  let isGameOver = false;
  let resultHtml = '';

  if (chat.isScam) game.seenScams[chat.type] = chat.tip;

  if (isCorrect) {
    game.combo++;
    game.correct++;

    const points =
      100 +
      (secondsTaken < 10 ? 50 : 0) +          // ตอบเร็ว
      Math.min(game.combo, 5) * 10 +          // คอมโบ
      (game.calledThisChat ? 0 : 30) +        // ไม่ใช้โทรถาม
      (chat.isScam && game.inspected ? 20 : 0); // ส่องดูลิงก์/บัญชี
    game.score += points;

    beep(660, 0.1);
    setTimeout(() => beep(880, 0.15), 110);
    resultHtml = `<h2 class="ok">✅ ถูกต้อง! +${points}</h2>`;
  } else {
    game.combo = 0;
    beep(150, 0.4, 'sawtooth', 0.08);

    if (action === 'reply') {
      // ตอบมิจฉาชีพ = จบเกมทันที
      isGameOver = true;
      resultHtml = '<h2 class="no">❌ โดนหลอกแล้ว!</h2>';
    } else {
      // บล็อกคนจริง = เสียสิทธิ์พลาด
      game.blocksLeft--;
      if (game.blocksLeft < 0) isGameOver = true;
      resultHtml = `
        <h2 class="no">❌ บล็อกคนจริงไปซะแล้ว</h2>
        <p>ลูกหลานน้อยใจ เหลือสิทธิ์พลาดอีก ${Math.max(game.blocksLeft, 0)} ครั้ง${isGameOver ? ' (เกินที่กำหนด!)' : ''}</p>`;
    }
  }

  showResult(chat, action, isCorrect, resultHtml, isGameOver);
}

/* ---------- หน้าสรุปผลต่อแชท ---------- */
function showResult(chat, action, isCorrect, resultHtml, isGameOver) {
  app.innerHTML = `
    ${hudHtml()}
    <div class="px">
      ${resultHtml}
      ${reactionHtml(chat, action, isCorrect)}
      <p><b>ประเภท:</b> ${chat.type}</p>
      <p><b>จุดสังเกต:</b> ${chat.why}</p>
      <p><b>วิธีป้องกัน:</b> ${chat.tip}</p>
      <button id="n">${isGameOver ? 'ดูผลสรุป' : 'ไปต่อ'}</button>
    </div>`;

  $('#n').onclick = () => {
    if (isGameOver) return showEnding(false);

    game.chatIndex++;
    if (game.chatIndex < CHATS_PER_DAY) return showChat();
    if (game.day < MAX_DAYS) return showDayEnd();
    showEnding(true);
  };
}

/* ---------- จบวัน ---------- */
function showDayEnd() {
  game.score += DAY_BONUS;
  beep(784, 0.3);

  app.innerHTML = `
    ${hudHtml()}
    <div class="px">
      <h2>🌙 จบวันที่ ${game.day}</h2>
      <p>ผ่านวันนี้ได้ โบนัส +${DAY_BONUS} พรุ่งนี้ยากขึ้นอีกนิด</p>
      <button id="nd">เริ่มวันที่ ${game.day + 1}</button>
    </div>`;

  $('#nd').onclick = () => {
    game.day++;
    startDay();
  };
}

/* ---------- จบเกม ---------- */
function showEnding(isWin) {
  const oldHighScore = getHighScore();
  saveHighScore(game.score);

  const lessons =
    Object.values(game.seenScams).map(tip => `<li>${tip}</li>`).join('') ||
    '<li>ยังไม่เจอมิจฉาชีพเลย</li>';

  app.innerHTML = `
    <div class="px">
      <h1>${isWin ? `🏆 ผ่านครบ ${MAX_DAYS} วัน!` : '💔 จบเกม'}</h1>
      <p>${game.score > oldHighScore ? '🎉 สถิติใหม่!' : '🏅 สูงสุด ' + oldHighScore}</p>
      <p>คะแนน <b>${game.score}</b> · ตัดสินถูก ${game.correct} แชท · ไปถึงวันที่ ${game.day}</p>
      <h2>สิ่งที่ได้เรียนรู้</h2>
      <ul>${lessons}</ul>
      <h2>เคล็ดลับป้องกัน</h2>
      <ul>
        <li>โอนเงินครั้งใหญ่ ให้โทรเช็กเบอร์เดิมของลูกหลานก่อนเสมอ</li>
        <li>ห้ามบอก OTP หรือรหัสผ่านกับใคร</li>
        <li>ถ้ามีคนเร่งหรือขอให้เก็บความลับ ให้หยุดและปรึกษาคนที่ไว้ใจ</li>
        <li>ไม่กดลิงก์แปลกหรือติดตั้งแอปจากแชท</li>
        <li>โดนหลอกแล้วโทร 1441 ทันที ยิ่งเร็วยิ่งมีโอกาสอายัดเงิน</li>
      </ul>
      <button id="a">🔁 เล่นใหม่</button>
    </div>`;

  $('#a').onclick = showTitle;
  beep(isWin ? 880 : 120, 0.5);
}

/* ---------- เริ่มโปรแกรม ---------- */
showTitle();