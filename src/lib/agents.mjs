// ---------------------------------------------------------------------------
// Mera Virtual Office — pure logic engine (no DOM, no storage). Unit-tested.
//
// The user (Boss) types ANY office task in Hindi/English. The engine
//   1. classifies the task and picks a LEAD agent + supporting agents,
//   2. plans an inter-agent discussion (team talks, doubts clear hote hain),
//   3. builds an ordered step plan (manager -> support -> lead -> support
//      -> QA review -> manager delivers),
//   4. generates a REAL deliverable (email, document, report, presentation,
//      code, design, research, data/budget analysis, plan...),
//   5. validates the deliverable + office files; if QA finds an error, the
//      owning agent fixes it (fixWork) and QA re-checks until clean.
//
// This office is completely standalone — it has nothing to do with any
// school data. Its "workspace" is a small object ({ officeName, documents })
// that the UI persists in the browser. Everything runs locally/offline;
// no API key needed. To plug a hosted LLM later, replace generateOutput()
// with an async call and keep classifyTask()/buildPlan() as routing.
// ---------------------------------------------------------------------------

import { todayStr } from './domain.mjs';

export const AGENTS = [
  {
    id: 'manager', name: 'Aarav Boss', role: 'Manager', avatar: '🧑‍💼',
    color: '#8b5cf6', desk: 'Boss Cabin',
    skills: ['Task todna', 'Team assign', 'Final delivery'],
    line: 'Task do, main team ko kaam baant dunga.',
    home: { x: 86, y: 60 },
  },
  {
    id: 'researcher', name: 'Meera Research', role: 'Researcher', avatar: '🕵️‍♀️',
    color: '#0ea5e9', desk: 'Desk 1',
    skills: ['Khoj', 'Jaankari', 'Samjhana'],
    line: 'Main sahi jaankari khoj kar laati hoon.',
    home: { x: 13, y: 30 },
  },
  {
    id: 'coder', name: 'Dev Coder', role: 'Developer', avatar: '👨‍💻',
    color: '#10b981', desk: 'Desk 2',
    skills: ['Code', 'Website/App', 'Bug fix'],
    line: 'Code likhna mera kaam hai.',
    home: { x: 37, y: 30 },
  },
  {
    id: 'designer', name: 'Sana Design', role: 'Designer', avatar: '🎨',
    color: '#ec4899', desk: 'Desk 3',
    skills: ['Poster', 'Presentation', 'Social designs'],
    line: 'Main design aur sundar layout banati hoon.',
    home: { x: 61, y: 30 },
  },
  {
    id: 'writer', name: 'Kabir Writer', role: 'Writer', avatar: '✍️',
    color: '#f59e0b', desk: 'Desk 4',
    skills: ['Email', 'Letter', 'Documents'],
    line: 'Main email, letter aur document likhta hoon.',
    home: { x: 85, y: 30 },
  },
  {
    id: 'data', name: 'Tara Data', role: 'Data Analyst', avatar: '📊',
    color: '#3b82f6', desk: 'Desk 5',
    skills: ['Excel/Sheets', 'Budget hisaab', 'Reports'],
    line: 'Main numbers se hisaab aur report nikaalti hoon.',
    home: { x: 13, y: 60 },
  },
  {
    id: 'ops', name: 'Rohit Coordinator', role: 'Office Coordinator', avatar: '🗂️',
    color: '#f97316', desk: 'Desk 6',
    skills: ['Schedule', 'Files', 'Task tracking'],
    line: 'Main office ke tasks aur files sambhalta hoon.',
    home: { x: 37, y: 60 },
  },
  {
    id: 'qa', name: 'Inspector QA', role: 'Quality Check', avatar: '🔎',
    color: '#e11d48', desk: 'Desk 7',
    skills: ['Review', 'Galti check', 'Error fix'],
    line: 'Kaam tabhi pass hoga jab main check kar lu.',
    home: { x: 61, y: 60 },
  },
];

export const AGENT_MAP = Object.fromEntries(AGENTS.map((a) => [a.id, a]));

// Meeting-table spots (percentages on the office floor) around the table.
export const MEETING_SPOTS = {
  manager: { x: 50, y: 15 },
  supporter1: { x: 39, y: 17 },
  supporter2: { x: 61, y: 17 },
  lead: { x: 50, y: 21 },
  center: { x: 50, y: 45 },
};

/** Spot beside the lead agent's desk, where supporters stand while helping. */
export function besideLead(leadId, slot = 0) {
  const lead = AGENT_MAP[leadId] || AGENTS[0];
  const dx = slot % 2 === 0 ? -10 : 10;
  return {
    x: Math.min(94, Math.max(6, lead.home.x + dx)),
    y: Math.min(88, lead.home.y + 9),
  };
}

// ---------------------------------------------------------------- classify

const RULES = [
  {
    // User apna error/problem likhkar de sakta hai — team aapas me baat
    // karke wajah khojegi aur fix batayegi. Lead neeche debugRouting se
    // error ke hisse (code/email/design/data...) ke hisaab se banta hai.
    category: 'debug', label: 'Error Solve / Debugging', leadId: 'qa', supporterIds: ['researcher', 'ops'],
    keys: ['error', 'galti hai', 'galtiyan', 'problem hai', 'dikkatt', 'dikkat hai', 'solve karo', 'fix karo', 'problem solve', 'solution batao', 'nahi ho raha', 'nahi chal raha', 'nahi chal rahi', 'issue hai', 'broken hai', 'kharaab ho gaya'],
    leadTitle: 'Error ki wajah khoji aur fix bataya',
  },
  {
    category: 'email', label: 'Email / Message', leadId: 'writer', supporterIds: ['researcher', 'designer'],
    keys: ['email', 'e-mail', 'mail likho', 'mail bhejo', 'whatsapp', 'message likho', 'inbox'],
    leadTitle: 'Email ka draft taiyaar kiya',
  },
  {
    category: 'presentation', label: 'Presentation', leadId: 'designer', supporterIds: ['writer', 'researcher'],
    keys: ['presentation', 'ppt', 'slides', 'slide', 'pitch', 'powerpoint'],
    leadTitle: 'Presentation ke slides banaye',
  },
  {
    category: 'planning', label: 'Plan / Meeting', leadId: 'ops', supporterIds: ['manager', 'data'],
    keys: ['meeting', 'agenda', 'schedule', 'roadmap', 'project plan', 'plan banao', 'calendar', 'timeline', 'to-do', 'todo list'],
    leadTitle: 'Plan aur agenda taiyaar kiya',
  },
  {
    category: 'data', label: 'Data / Budget', leadId: 'data', supporterIds: ['researcher', 'writer'],
    keys: ['excel', 'sheet', 'budget', 'kharcha', 'expense', 'hisaab', 'chart', 'data analysis', 'spreadsheets', 'spreadsheet'],
    leadTitle: 'Numbers ka hisaab nikala',
  },
  {
    category: 'code', label: 'Coding Task', leadId: 'coder', supporterIds: ['researcher', 'designer'],
    keys: ['code', 'website', 'web site', 'app', 'bug', 'program', 'software', 'script', 'python', 'html', 'javascript'],
    leadTitle: 'Code / technical plan banaya',
  },
  {
    category: 'design', label: 'Design / Social Post', leadId: 'designer', supporterIds: ['writer', 'researcher'],
    keys: ['poster', 'design', 'banner', 'logo', 'flyer', 'pamphlet', 'thumbnail', 'social media', 'instagram', 'linkedin', 'caption', 'post banao'],
    leadTitle: 'Design aur post copy taiyaar ki',
  },
  {
    category: 'document', label: 'Document / Letter', leadId: 'writer', supporterIds: ['researcher', 'ops'],
    keys: ['letter', 'application', 'resume', 'biodata', 'draft', 'document', 'likho', 'likh do', 'notice', 'circular', 'essay', 'speech likho'],
    leadTitle: 'Document ka draft taiyaar kiya',
  },
  {
    category: 'research', label: 'Research / Samjhana', leadId: 'researcher', supporterIds: ['writer', 'data'],
    keys: ['research', 'khojo', 'khoj', 'kya hai', 'samjhao', 'explain', 'information', 'jaankari', 'meaning', 'kaise kaam karta'],
    leadTitle: 'Research karke samjhaya',
  },
  {
    category: 'report', label: 'Report / Summary', leadId: 'data', supporterIds: ['researcher', 'writer'],
    keys: ['report', 'summary', 'analysis', 'vivran', 'survey', 'review likho'],
    leadTitle: 'Report taiyaar ki',
  },
];

/** Error kis hisse ka hai — usi hisaab se debug lead chunta hai. */
export function debugContext(task) {
  const t = String(task || '').toLowerCase();
  if (/(code|website|web site|app\b|bug|button|click|python|html|javascript|software|program|script|login|software)/.test(t)) return 'code';
  if (/(email|mail|letter|document|message|application|whatsapp)/.test(t)) return 'document';
  if (/(poster|design|presentation|slide|banner|photo|image|thumbnail)/.test(t)) return 'design';
  if (/(excel|sheet|budget|kharcha|data|number|formula|chart|hisaab)/.test(t)) return 'data';
  if (/(meeting|schedule|file|plan|calendar)/.test(t)) return 'ops';
  return 'general';
}

function debugRouting(task) {
  const ctx = debugContext(task);
  const routes = {
    code: { leadId: 'coder', supporterIds: ['researcher', 'designer'] },
    document: { leadId: 'writer', supporterIds: ['researcher', 'designer'] },
    design: { leadId: 'designer', supporterIds: ['writer', 'researcher'] },
    data: { leadId: 'data', supporterIds: ['researcher', 'writer'] },
    ops: { leadId: 'ops', supporterIds: ['data', 'writer'] },
    general: { leadId: 'qa', supporterIds: ['researcher', 'ops'] },
  };
  return { ctx, ...routes[ctx] };
}

export function classifyTask(text) {
  const t = ` ${(text || '').toLowerCase()} `;
  // Score every rule by how many keywords appear, so the most specific
  // category wins (e.g. "budget report email ..." picks the strongest match).
  let best = null;
  let bestScore = 0;
  for (const rule of RULES) {
    const score = rule.keys.filter((k) => t.includes(k)).length;
    if (score > bestScore) {
      best = rule;
      bestScore = score;
    }
  }
  if (best) {
    if (best.category === 'debug') {
      const route = debugRouting(text);
      return {
        category: 'debug',
        label: 'Error Solve / Debugging',
        leadId: route.leadId,
        supporterIds: route.supporterIds,
        context: route.ctx,
        reason: `${AGENT_MAP[route.leadId].name} is error ke specialist hain — team aapas me baat karke wajah khojegi aur fix karegi.`,
      };
    }
    return {
      category: best.category,
      label: best.label,
      leadId: best.leadId,
      supporterIds: [...best.supporterIds],
      reason: `${AGENT_MAP[best.leadId].name} is kaam ke specialist hain, isliye ve lead honge.`,
    };
  }
  return {
    category: 'general', label: 'General Office Task', leadId: 'manager',
    supporterIds: ['researcher', 'writer'],
    reason: 'Ye general kaam hai — Boss khud lead karke team se karwayenge.',
  };
}

// ------------------------------------------------------------------- plan

const SUPPORT_TITLE = {
  researcher: 'Jaankari ikattha ki',
  data: 'Numbers / data check kiya',
  writer: 'Likhaai me madad ki',
  ops: 'Tasks aur files check kiye',
  designer: 'Design / format me madad ki',
  coder: 'Technical hissa banaya',
  qa: 'Review me madad ki',
  manager: 'Team coordinate ki',
};

export function buildPlan(task, classification) {
  const cls = classification || classifyTask(task);
  const lead = AGENT_MAP[cls.leadId];
  const sup1 = AGENT_MAP[cls.supporterIds[0]];
  const sup2 = AGENT_MAP[cls.supporterIds[1]];
  const leadRule = RULES.find((r) => r.category === cls.category);
  const short = String(task || '').trim().slice(0, 70);

  return [
    {
      id: 'plan', agentId: 'manager', kind: 'plan',
      title: 'Task samjha aur team banayi',
      detail: `"${short}" ko ${cls.label} kaam me baanta. Lead: ${lead.name}.`,
    },
    {
      id: 'support1', agentId: sup1.id, kind: 'support',
      title: SUPPORT_TITLE[sup1.id] || 'Support kiya',
      detail: `${sup1.name} ne lead agent ko ${sup1.skills.join(', ').toLowerCase()} me support kiya.`,
    },
    {
      id: 'work', agentId: lead.id, kind: 'work',
      title: leadRule?.leadTitle || 'Mukhya kaam kiya',
      detail: `${lead.name} ne is task par asal kaam kiya.`,
    },
    {
      id: 'support2', agentId: sup2.id, kind: 'support',
      title: SUPPORT_TITLE[sup2.id] || 'Support kiya',
      detail: `${sup2.name} ne ${sup2.skills.join(', ').toLowerCase()} me madad ki.`,
    },
    {
      id: 'review', agentId: 'qa', kind: 'review',
      title: 'Quality check aur error fix',
      detail: 'Inspector QA kaam check karega; galti milegi to agent fix karke dobara check hoga.',
    },
    {
      id: 'deliver', agentId: 'manager', kind: 'deliver',
      title: 'Final kaam deliver kiya',
      detail: 'Team ka taiyaar kaam aapke saamne pesh hai aur office library me save hoga.',
    },
  ];
}

// ------------------------------------------------- agents talking to each other
// Before work starts, the team discusses the task among themselves.

export function buildDialogue(task, classification) {
  const cls = classification || classifyTask(task);
  const L = (fromRole, toRole, text) => {
    const resolve = (r) => (r === 'manager' ? 'manager'
      : r === 'lead' ? cls.leadId
        : r === 'sup1' ? cls.supporterIds[0]
          : cls.supporterIds[1]);
    return { fromId: resolve(fromRole), toId: resolve(toRole), text };
  };

  const T = {
    debug: [
      L('lead', 'sup1', `Problem ye hai: "${extractTopic(task)}" — pehle wajah khojo, ilaaj baad me.`),
      L('sup1', 'lead', 'Maine 2-3 sambhavit wajahen nikali hain. Sabse pakki wajah pehle fix karte hain.'),
      L('lead', 'sup2', 'Tum apna hissa ek baar check karo — kahin koi purani galti to nahi atki hui?'),
      L('sup2', 'lead', 'Maine check kiya — meri taraf se wajah saaf dikh rahi hai, wahi fix wala kadam chalo.'),
      L('lead', 'manager', 'Wajah mil gayi aur fix ready hai — maine report me step-by-step likh diya hai.'),
    ],
    email: [
      L('manager', 'lead', 'Email ka subject saaf aur chhota rakho — padhne wala pehli line me samajh jaye kaam kya hai.'),
      L('lead', 'sup1', 'Meera, tone kaisa rakhoon — formal ya friendly?'),
      L('sup1', 'lead', 'Isse formal hi rakho, par aakhir me ek friendly line jod dena.'),
      L('lead', 'sup2', 'Sana, koi design element chahiye to batao, warna text hi saaf rakhoonga.'),
      L('sup2', 'lead', 'Text hi theek rahega, bas heading bold rakhna.'),
    ],
    presentation: [
      L('manager', 'lead', 'Slides kam aur saaf rakho — har slide me ek baat, zyada text nahi.'),
      L('lead', 'sup1', 'Kabir, har slide ki headline pakadne wali likh do.'),
      L('sup1', 'lead', 'Ho gaya, headline aur points ready hain — tum design lagao.'),
      L('lead', 'sup2', 'Meera, koi zaroori jaankari miss na ho, ek baar dekh lena.'),
      L('sup2', 'lead', 'Check kar liya maine, sab points aa gaye hain.'),
    ],
    planning: [
      L('manager', 'lead', 'Plan aisa banao jisme har kaam ka owner aur time saaf dikhe.'),
      L('lead', 'sup1', 'Numbers wala hissa aap dekh lena, main schedule banata hoon.'),
      L('sup1', 'lead', 'Theek hai, main budget/time ka andaza jod dunga.'),
      L('lead', 'sup2', 'Aur aakhir me risks wala hissa bhi rakho.'),
      L('sup2', 'lead', 'Rakha hai, maine soch rakha hai kya likhna hai.'),
    ],
    data: [
      L('manager', 'lead', 'Numbers ka hisaab bilkul saaf chahiye — total, kharcha aur bachat alag-alag.'),
      L('lead', 'sup1', 'Meera, pehle saare numbers task se nikaal kar lao.'),
      L('sup1', 'lead', 'Nikaal liye hain. Ab tum ganana karo, main cross-check karungi.'),
      L('lead', 'sup2', 'Kabir, aakhir me salah wala note jod dena.'),
      L('sup2', 'lead', 'Pakka, main format saaf rakhunga.'),
    ],
    code: [
      L('manager', 'lead', 'Chalta-hua code chahiye — samjhaya hua, taaki khud run kiya ja sake.'),
      L('lead', 'sup1', 'Meera, sahi aur aasan tareeka kaunsa rahega iske liye?'),
      L('sup1', 'lead', 'Maine dekha — sabse aasan approach wahi hai jo tum soch rahe ho.'),
      L('lead', 'sup2', 'Sana, interface par dhyaan dena.'),
      L('sup2', 'lead', 'Pakka, layout bilkul saaf rakhungi.'),
    ],
    design: [
      L('manager', 'lead', 'Design aisa banao ki door se padha jaye — title bada, rang saaf.'),
      L('lead', 'sup1', 'Kabir, text chhota aur pakadne wala rakho.'),
      L('sup1', 'lead', 'Headline taiyaar hai, tum design me fit karo.'),
      L('lead', 'sup2', 'Meera, details sahi hain ya nahi confirm kar do.'),
      L('sup2', 'lead', 'Details confirm hain, bhej di hain maine.'),
    ],
    document: [
      L('manager', 'lead', 'Document saaf likho — title upar, date sahi, aakhir me signature.'),
      L('lead', 'sup1', 'Meera, pehle batao koi zaroori jaankari miss to nahi ho rahi?'),
      L('sup1', 'lead', 'Maine check kiya, details clear hain. Tum draft banao.'),
      L('lead', 'sup2', 'Rohit, file ka naam saaf rakhna jab save karo.'),
      L('sup2', 'lead', 'Bilkul, library me sahi naam se jayegi.'),
    ],
    research: [
      L('manager', 'lead', 'Is sawal ka sahi aur aasan jawab khoj kar lao.'),
      L('lead', 'sup1', 'Kabir, jawab aasan bhasha me likhna hoga.'),
      L('sup1', 'lead', 'Main points bana raha hoon, tum jaankari bharo.'),
      L('lead', 'sup2', 'Tara, jahan numbers kaam aayein wahan jod dena.'),
      L('sup2', 'lead', 'Done, numbers de diye maine.'),
    ],
    report: [
      L('manager', 'lead', 'Report me summary pehle, phir details, aakhir me salah — is order me.'),
      L('lead', 'sup1', 'Meera, pehle sahi jaankari ikattha karo.'),
      L('sup1', 'lead', 'Jaankari ready hai, ab tum report banao.'),
      L('lead', 'sup2', 'Kabir, format saaf rakhna.'),
      L('sup2', 'lead', 'Ho jayega.'),
    ],
  };

  if (T[cls.category]) return T[cls.category];

  return [
    L('manager', 'sup1', 'Ye naya kaam hai. Pehle iski sahi jaankari ikattha karo.'),
    L('sup1', 'sup2', 'Kabir, jaankari milte hi tum draft shuru kar dena.'),
    L('sup2', 'sup1', 'Theek hai, main outline bana leta hoon.'),
    L('sup1', 'manager', 'Boss, jaankari ready hai — team kaam shuru kar sakti hai.'),
  ];
}

// -------------------------------------------------------------- generators

const officeNameOf = (office) => office?.officeName || 'Mera Virtual Office';
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

/** Remove command words so a task like "Client ko email likho" -> topic. */
export function extractTopic(task) {
  let t = String(task || '').trim().replace(/\s+/g, ' ');
  t = t
    .replace(/^(ek|please|pls|agent|team|boss)[\s,—-]*/i, '')
    .replace(/\b(ka|ki|ke|par|pe|about|on)\s+(email|letter|draft|poster|banner|report|presentation|resume|application|message)\b/gi, ' $2 ')
    .replace(/\b(email|letter|draft|poster|banner|report|presentation|resume|application|message|notice)\s+(likho|likh|banao|bana|do|bhejo|taiyaar karo|bana do)\b/gi, '')
    .replace(/\b(likho|likh|banao|bana do|bana|do|karo|taiyaar karo|bhejo|chahiye|mujhe|mera|ke liye|ka design|design karo)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,—-]+|[\s,—-]+$/g, '')
    .replace(/\s+(email|letter|presentation|poster|report|resume|application|message)$/i, '')
    .trim();
  return t ? t[0].toUpperCase() + t.slice(1) : 'Office kaam';
}

function footer(task, teamLine, office) {
  return `\n---\nOffice: ${officeNameOf(office)} | Task tha: "${task}"\nAgent Team: ${teamLine} | QA checked ✅`;
}

function emailOutput(task, office) {
  const topic = extractTopic(task);
  return `# Email — ${topic}
Subject: ${topic} — update aur jaankari

Namaste,

Aapko ye email "${topic}" ke sambandh me bheja ja raha hai. Hamari team is vishay par kaam kar rahi hai aur chahti hai ki aapko har kadam ki saaf jaankari mile.

Mukhya baatein:
• Kaam samay par aur sahi tareeke se hoga.
• Koi sawal ho to is email ka jawab dekar pooch sakte hain.
• Aakhiri update jald hi bhej di jayegi.

Aapke sahyog ke liye dhanyavaad. Hamari team hamesha aapki madad ke liye taiyaar hai.

${footer(task, 'Kabir Writer (lead) + Meera Research + Sana Design (support)', office)}

Dhanyavaad,
Team ${officeNameOf(office)}`;
}

function documentOutput(task, office) {
  const topic = extractTopic(task);
  const isResume = /resume|cv|biodata/i.test(task);
  if (isResume) {
    return `# Resume — ${topic}
Date: ${todayStr()}

## Sankshipt Parichay
Mera naam aur pad yahan aap apne hisaab se likh sakte hain. Main apne kaam me imaandar, mehnati aur team ke saath achhe se kaam karne wala hoon.

## Kaushal (Skills)
• Apne mukhya skills yahan bullet me likho — jaise computer, likhaai, ya koi hunar.
• Dusra skill — jo kaam aap sabse achhe se kar sakte ho.
• Teesra skill — seekhne ki aadat aur samay ki pabandi.

## Anubhav
• Pehle kahan aur kya kaam kiya, saal ke saath likho.
• Wahan kya achha parinaam mila, ek line me likho.

## Sampark
• Phone aur email likho taaki sampark aasan ho.
• Sheher ka naam likho.

${footer(task, 'Kabir Writer (lead) + Meera Research + Rohit Coordinator (support)', office)}`;
  }
  return `# ${topic}
${officeNameOf(office)}
Date: ${todayStr()}

## Vishay
${topic} ke sambandh me ye document taiyaar kiya gaya hai taaki baat saaf-saaf sab ke saamne rahe.

## Sharir (Mukhya Baat)
${topic} par dhyaan dena zaroori hai. Is document me mukhya baatein saaf tareeke se likhi gayi hain — kaam kya hai, kab tak hoga, aur iske liye kya-kya chahiye hoga. Har vyakti apni zimmedari samajh kar usi hisaab se kaam kare to parinaam achha milega.

## Aakhiri Baat
Upar di gayi jaankari ke aadhaar par aage badha ja sakta hai. Koi sawal ho to team se pooch sakte hain — madad ke liye hum yahin hain.

${footer(task, 'Kabir Writer (lead) + Meera Research + Rohit Coordinator (support)', office)}

Dhanyavaad,
Team ${officeNameOf(office)}`;
}

function parseNumbers(task) {
  const text = String(task || '');
  const all = (text.match(/\d[\d,]*(?:\.\d+)?/g) || [])
    .map((n) => Number(n.replace(/,/g, '')))
    .filter((n) => Number.isFinite(n));
  const near = (words) => {
    const m = text.toLowerCase().match(new RegExp(`(?:${words}|₹|rs\\.?)\\s*[:\\-]?\\s*₹?\\s*(\\d[\\d,]*(?:\\.\\d+)?)`, 'i'));
    return m ? Number(m[1].replace(/,/g, '')) : null;
  };
  const budget = near('budget|bajat');
  const spent = near('kharcha|kharch|expense|spent');
  const percents = (text.match(/\d+(?:\.\d+)?\s*%/g) || []).map((p) => p.trim());
  let b = budget;
  let s = spent;
  if (b === null && s === null && all.length >= 2) { b = Math.max(...all); s = Math.min(...all); }
  else if (b === null && all.length) { b = all[0]; }
  else if (s === null && all.length > 1) { s = all.find((n) => n !== b) ?? null; }
  return { budget: b, spent: s, all, percents };
}

function dataOutput(task, office) {
  const topic = extractTopic(task);
  const { budget, spent, percents } = parseNumbers(task);
  let calc = '';
  if (budget !== null && spent !== null && budget > 0) {
    const left = budget - spent;
    const pctUsed = Math.round((spent / budget) * 100);
    calc = `## Ganana (Tara Data)
• Kul budget: ${inr(budget)}
• Kharcha hua: ${inr(spent)}
• Bachat (budget − kharcha): ${inr(left)} ${left >= 0 ? '✅ budget ke andar' : '⚠️ budget se zyada kharcha!'}
• Budget ka istemal: ${pctUsed}%${percents.length ? `\n• Task me diye gaye percentage: ${percents.join(', ')}` : ''}`;
  } else if (budget !== null) {
    calc = `## Ganana (Tara Data)
• Kul budget: ${inr(budget)}
• Kharcha wala number task me nahi mila — number bhejoge to bachat aur % nikaal dungi.`;
  } else {
    calc = `## Ganana (Tara Data)
Task me koi number nahi mila, isliye formula taiyaar hai:
• Bachat = Kul Budget − Kul Kharcha
• Istemal % = (Kharcha ÷ Budget) × 100
Numbers bhej do — main turant hisaab nikaal dungi.`;
  }

  return `# Data / Budget Hisaab — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

${calc}

## Mukhya Baatein
• Numbers ko pehle saaf list me rakho, phir ganana karo — galti ki gunjaish kam hoti hai.
• Har kharche ka kaaran ek line me likho taaki baad me samajh aaye paisa kahan gaya.
• Hafte me ek baar hisaab dubara dekho, chhoti galtiyan wahi pakad me aa jayengi.

## Salah (Tara Data)
1. Bada kharcha karne se pehle socho — kya ye zaroori hai?
2. Budget ko hisso me baanto (jaise 50% zaroori, 30% kaam, 20% bachat) — follow karna aasan hoga.
3. Har mahine ke numbers ek file me save rakho, trend saaf dikhega.

${footer(task, 'Tara Data (lead) + Meera Research + Kabir Writer (support)', office)}`;
}

function reportOutput(task, office) {
  const topic = extractTopic(task);
  const { budget, spent } = parseNumbers(task);
  const numLine = budget !== null
    ? `\n• Task me mile numbers: budget ${inr(budget)}${spent !== null ? `, kharcha ${inr(spent)}, bachat ${inr(budget - spent)}` : ''}.`
    : '';
  return `# Report — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Summary (Sankshipt Jaankari)
"${topic}" par team ne jaankari ikattha karke ye report taiyaar ki hai. Neeche mukhya baatein saaf-saaf di gayi hain taaki nirnay lena aasan ho.${numLine}

## Mukhya Points
• Kaam kya hai aur kis ke liye hai — pehle ye saaf karo.
• Ab tak kya hua hai — sachhi sthiti ek line me.
• Aage kya karna hai — kadam-dar-kadam list.
• Samay aur laagat ka andaza — pehle se soch rakho.

## Salah (Tara Data)
1. Chhote kadam se shuru karo, har kadam ka parinaam dekho.
2. Jo kaam rukta dikhe, uski wajah pehchano aur madad maango.
3. Har hafte progress dekho — report ko file me save rakho.

${footer(task, 'Tara Data (lead) + Meera Research + Kabir Writer (support)', office)}`;
}

function presentationOutput(task, office) {
  const topic = extractTopic(task);
  return `# Presentation — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Slide 1: Swagat — ${topic}
• Title bada aur saaf rakho.
• Ek line me batao aaj kya bataya jayega.

## Slide 2: Samasya / Mauka
• Logon ko kis cheez ki dikkat hai.
• Agar ye hal na ho to kya nuksaan hai.

## Slide 3: Hamara Plan — ${topic}
• Pehla kadam, dusra kadam, teesra kadam.
• Har kadam par samay aur zimmedari saaf likho.

## Slide 4: Fayde (Benefits)
• Samay ki bachat.
• Kharcha kam aur kaam behtar.
• Sab ke liye aasan istemal.

## Slide 5: Aakhiri Salah aur Sawal
• Sabse zaroori baat ek line me dobara kaho.
• Sawal poochho — sunne walon ko bolne ka mauka do.

${footer(task, 'Sana Design (lead) + Kabir Writer + Meera Research (support)', office)}`;
}

function planningOutput(task, office) {
  const topic = extractTopic(task);
  return `# Plan / Meeting Agenda — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Maksad (Objective)
${topic} ka maksad saaf hai — kaam samay par, sahi tareeke se aur bina bhatke poora ho.

## Kaam ki List (Owner ke saath)
• Kaam 1 — Owner: Aarav Boss (Manager) — shuruaat aur dekh-rekh.
• Kaam 2 — Owner: Meera Research — jaankari ikattha karna.
• Kaam 3 — Owner: Kabir Writer — likhaai/document taiyaar karna.
• Kaam 4 — Owner: Dev Coder — technical hisaab/hissa (agar lage).
• Kaam 5 — Owner: Rohit Coordinator — files, schedule aur follow-up.

## Samay Ki Planning (Timeline)
• Din 1: Plan pakka karo, sab ko kaam batao.
• Din 2–3: Asal kaam — har owner apna hissa de.
• Aakhiri din: QA check, galti fix, phir final delivery.

## Meeting Agenda (agar meeting ho)
1. Pichhle kaam ki jhalak — kya hua, kya baaki hai.
2. Aaj ke kaam par baat — dikkat kya hai.
3. Nirnay aur zimmedariyaan saaf-saaf tay karo.
4. Agli meeting ki tareekh pakki karo.

## Khatre aur Hal (Risks)
• Samay kam pade to pehle zaroori kaam karo, baaki baad me.
• Koi kaam atke to turant manager ko batao — chhupana sabse badi galti hai.

${footer(task, 'Rohit Coordinator (lead) + Aarav Boss + Tara Data (support)', office)}`;
}

function designOutput(task, office) {
  const topic = extractTopic(task);
  return `# Design / Social Post — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Post par Chhapne Wala Text
**${topic.toUpperCase()}**
Sab ke liye khaas jaankari — dhyaan se padho aur aage badhao!

• Mukhya baat ek line me upar likho.
• Dusri line me fayda batao — padhne wale ko kya milega.
• Aakhiri line me bulawa (call) — aaj hi sampark karo.

## Design Layout (Sana Design)
• Upar: Bada title (motey aksharon me).
• Beech me: Vishay ki saaf photo ya illustration.
• Neeche: Date, jagah aur sampark — padhne layak size me.

## Rang Mishran (Palette)
• Gehra Neela #1E3A8A — bharosa.
• Sunehra Peela #F59E0B — khushi aur energy.
• Safed #FFFFFF — saaf padhne ke liye.

## Caption (ready to copy)
✨ ${topic}!
Poori jaankari post par dekho. Sawal ho to seedha message karo — team jawab degi. 🙏

${footer(task, 'Sana Design (lead) + Kabir Writer + Meera Research (support)', office)}`;
}

function codeOutput(task, office) {
  const t = task.toLowerCase();
  const isPython = t.includes('python');
  const topic = extractTopic(task);
  const snippet = isPython
    ? `# ${task}\n# Python starter — Dev Coder, ${officeNameOf(office)}\n\ndef main():\n    print("${topic}")\n    # yahan apna logic likho\n    name = input("Apna naam likho: ")\n    print("Namaste,", name)\n\nif __name__ == "__main__":\n    main()`
    : `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${topic}</title></head>\n<body>\n  <h1>${topic}</h1>\n  <p id="msg">Shuruaat yahan se karo.</p>\n  <script>\n    const msg = document.getElementById("msg");\n    function greet() {\n      msg.textContent = "Namaste! ${topic} ready hai.";\n    }\n    greet();\n  <\/script>\n</body>\n</html>`;

  return `# Coding Plan — ${topic}
Office: ${officeNameOf(office)}

## Team ne kya banaya
• **Dev Coder (lead):** Neeche starter code aur structure taiyaar kiya.
• **Meera Research:** Sahi approach/tech chuna.
• **Sana Design:** Interface ka dhyaan rakha.

## Folder Structure
\`\`\`
project/
├── index.html      (entry)
├── src/
│   └── main.js     (logic)
└── README.md
\`\`\`

## Starter Code
\`\`\`${isPython ? 'python' : 'html'}
${snippet}
\`\`\`

## Aage Kya Karein
1. Upar wale code ko kisi file me save karke run karo.
2. Chhote-chhote steps me feature add karo aur har step test karo.
3. Koi khaas feature chahiye to task me saaf likh kar dobara team ko do — Dev use add kar dega.

${footer(task, 'Dev Coder (lead) + Meera Research + Sana Design (support)', office)}`;
}

function researchOutput(task, office) {
  const topic = extractTopic(task);
  const docCount = Array.isArray(office?.documents) ? office.documents.length : 0;
  return `# Research Brief — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Sawal / Task
"${task}"

## Mukhya Points (Meera Research)
1. **Topic ko samjho:** "${topic}" asal me kis baat ke baare me hai — matlab aur maqsad saaf karo.
2. **Zaroori jaankari:** Isse jude mukhya tathya aur baatein ikattha karo.
3. **Kaam se jodav:** Iska aapke kaam par kya asar hoga, ye dekho.
4. **Aakhiri salah:** Upar ki jaankari ke aadhaar par ek chhota, saaf nirnay lo.

## Chhota Draft (Kabir Writer)
"${topic} par research karne par pata chalta hai ki ye vishay kaafi upyogi hai. Sahi samay par sahi kadam uthane se sabse achha parinaam mil sakta hai."

${docCount ? `## Office Library se Jodav\nAapki office library me abhi ${docCount} file(s) save hain — purani files se bhi is vishay par madad mil sakti hai.\n` : ''}
## Aage Kya Karein
1. Kisi khaas cheez ki jaankari chahiye to task me wahi saaf likho.
2. Team usi hisaab se gehra research karke degi.

${footer(task, 'Meera Research (lead) + Kabir Writer + Tara Data (support)', office)}`;
}

function generalOutput(task, office) {
  const topic = extractTopic(task);
  const docCount = Array.isArray(office?.documents) ? office.documents.length : 0;
  return `# Team Report — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Task Jo Aapne Diya
"${task}"

## Team Ne Kya Kiya
• **Aarav Boss (Manager)** ne task ko samjha aur poori team ko kaam baanta.
• **Meera Research** ne vishay ki jaankari ikattha ki.
• **Kabir Writer** ne final draft taiyaar kiya.
• **Inspector QA** ne kaam check karke pass kiya.

## Office Ki Taaza Jhalak
• Office library me save files: ${docCount}
• Aaj ki tareekh: ${todayStr()}

## Taiyaar Kaam / Draft
"${topic}" — is vishay par team ne poori taiyaari ke saath kaam kiya hai. Upar diye gaye points ke saath is draft ko seedha istemal kiya ja sakta hai. Kuch aur khaas chahiye (jaise naam, tareekh ya style) to task me likh dein — team usi hisaab se behtar bana degi.

## Aap Ab Kya Kar Sakte Hain
1. Upar wale draft ko copy karo / download karo — file library me bhi save ho jayegi.
2. Kuch badalna ho to naya task do — team phir se kaam karegi.

${footer(task, 'Aarav Boss (lead) + Meera Research + Kabir Writer (support)', office)}`;
}

function debugOutput(task, cls, office) {
  const topic = extractTopic(task);
  const ctx = cls.context || debugContext(task);
  const lead = AGENT_MAP[cls.leadId] || AGENT_MAP.qa;
  const supNames = (cls.supporterIds || []).map((id) => AGENT_MAP[id]?.name).filter(Boolean).join(' + ');

  const causes = {
    code: [
      'Code me koi chhota sa bracket ya spelling (syntax) galat hoga — ek galat akshar poora code rok deta hai.',
      'HTML me jiska naam (id) diya hai, JS me wahi naam dhoondha hi nahi ja raha hoga — isiliye click kaam nahi karta.',
      'Purana code browser me cache ho gaya hoga — nayi file purani se takra rahi hai.',
    ],
    document: [
      'Email/letter bhejne se pehle naam aur subject dobara check nahi hua hoga.',
      'Tone ya alfaaz aise reh gaye honge jo padhne wale ko galat lagein.',
      'Zaroori jaankari (date, jagah, sampark) adhoori reh gayi hogi.',
    ],
    design: [
      'Text ka size jagah se bada hoga — isiliye design me kata hua dikh raha hai.',
      'Kinare (margin) kam rakhe honge, jis se text chipak gaya hoga.',
      'Rangon ka farak (contrast) kam hoga — padhne me mushkil ho rahi hogi.',
    ],
    data: [
      'Formula me cell ka reference galat hoga — jaise jod me koi cell chhoot gaya.',
      'Number ko text samajh liya hoga — isiliye hisaab ajeeb aa raha hai (yehi #VALUE wali galti hai).',
      'Kisi khaali cell se bhaag (division) ho raha hoga.',
    ],
    ops: [
      'Kaam ki zimmedari ya samay saaf tay nahi hua hoga.',
      'Purani file ya purana schedule istemal ho raha hoga.',
      'Do log ek hi kaam par lage honge aur teesra kaam reh gaya hoga.',
    ],
    general: [
      'Kaam ke step saaf nahi hain — ek step chhoot gaya hoga.',
      'Input (jaankari) adhoori ya purani hogi, isiliye parinaam galat aa raha hai.',
      'Do jagah ek saath badlav hua hoga aur dono takra gaye honge.',
    ],
  }[ctx] || [];

  const firstStep = {
    code: 'Pehle code ko line-dar-line padho aur brackets ka milaap check karo. Phir browser me button ke naam (id) aur JS me dhoondhe gaye naam ka milaap karo.',
    document: 'Pehle galat bhejey hue hisse ko pehchano — kya nuksaan hua, kitna sudhaara ja sakta hai. Phir sahi naam, subject aur tone ke saath dobara bhejo.',
    design: 'Pehle text ko thoda chhota karo ya canvas bada karo, phir kinaron par saans (margin) chhodo.',
    data: 'Pehle galti wale cell par click karke formula dekho — kaunsa cell galat jud raha hai wahi dikhega. Number ko number bana do, text nahi.',
    ops: 'Pehle zimmedari aur samay ki list saaf likho, purani file hata kar nayi schedule hi istemal karo.',
    general: 'Pehle problem ko ek line me likho — asal dikkat kahan hai, wahi saaf hoga to aadha hal mil jata hai.',
  }[ctx] || 'Pehle problem ko ek line me likho — asal dikkat saaf hoga to aadha hal wahi mil jata hai.';

  return `# Error Solve Report — ${topic}
Office: ${officeNameOf(office)} | Date: ${todayStr()}

## Problem Kya Hai
Aapne bataya: "${task}"
Team ne iska matlab samjha — "${topic}" me dikkat aa rahi hai. Ghabraane ki koi baat nahi, team ne aapas me baat karke wajah khoji hai aur neeche fix diya hai.

## Team Ki Baatcheet (Summary)
• ${lead.name} (lead) ne problem uthaya aur sab ko bulaya.
• ${supNames || 'Team'} ne apne-apne hisse ki wajahen check kiin.
• Teeno ne milkar sabse pakki wajah chuni — wajah ek hi pakdi gayi, baaki shakk khatm ho gaye.

## Sambhavit Wajahen (Root Causes)
${causes.map((c, i) => `${i + 1}. ${c}`).join('\n')}

## Step-by-Step Fix
1. ${firstStep}
2. Ek-ek kadam badlo aur har kadam ke baad dobara dekho — poora badlav ek saath mat karo, wajah pakdi nahi jayegi.
3. Jo kadam kaam kare, usi ko rakho; jo kaam na kare use hata kar agla kadam try karo.
4. Aakhir me poora kaam shuru se aakhir tak ek baar chala kar dekho.

## Dobara Check (Verification)
• Problem wala kaam ab bina ruke chalta hai ya nahi — khud karke dekho.
• Ek baar saaf mann se dekho, kahin wahi galti dusri jagah to nahi bachi.
• Agar dobara aaye to wahi error ka text note karke team ko bhej do — dusra round tezi se hoga.

## Bachav (Aage Se Galti Na Ho)
• Kaam submit karne se pehle Inspector QA wali list se check karo.
• Chhota badlav ek baar me karo, phir test karo.
• Zaroori files ka ek copy (backup) hamesha rakho.

${footer(task, lead.name + ' (debug lead) + ' + (supNames || 'Team') + ' (support)', office)}`;
}

/**
 * Generate the final deliverable for a task.
 * `office` is the virtual-office workspace ({ officeName, documents }) —
 * used only for the office name and library context. No external data.
 * Third argument may also be a legacy object; unknown fields are ignored.
 * Returns { title, text, category, label }
 */
export function generateOutput(task, classification, office) {
  const cls = classification || classifyTask(task);
  const ctx = office && (office.officeName || office.documents) ? office : {};
  let result;

  switch (cls.category) {
    case 'email': result = { title: `Email — ${extractTopic(task)}`, text: emailOutput(task, ctx) }; break;
    case 'document': result = { title: extractTopic(task), text: documentOutput(task, ctx) }; break;
    case 'data': result = { title: `Data Hisaab — ${extractTopic(task)}`, text: dataOutput(task, ctx) }; break;
    case 'report': result = { title: `Report — ${extractTopic(task)}`, text: reportOutput(task, ctx) }; break;
    case 'presentation': result = { title: `Presentation — ${extractTopic(task)}`, text: presentationOutput(task, ctx) }; break;
    case 'planning': result = { title: `Plan — ${extractTopic(task)}`, text: planningOutput(task, ctx) }; break;
    case 'design': result = { title: `Design — ${extractTopic(task)}`, text: designOutput(task, ctx) }; break;
    case 'code': result = { title: `Code Plan — ${extractTopic(task)}`, text: codeOutput(task, ctx) }; break;
    case 'research': result = { title: `Research — ${extractTopic(task)}`, text: researchOutput(task, ctx) }; break;
    case 'debug': result = { title: `Error Solve — ${extractTopic(task)}`, text: debugOutput(task, cls, ctx) }; break;
    default: result = { title: `Report — ${extractTopic(task)}`, text: generalOutput(task, ctx) };
  }
  return { ...result, category: cls.category, label: cls.label };
}

// ------------------------------------------------------- error check & fix
// QA validates the deliverable text + office files. Every problem becomes
// an "issue" owned by one agent. fixWork() repairs the text/workspace copy
// (fills placeholders, adds missing email subject, balances code braces,
// renames duplicate files...) and QA re-validates until clean.

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

const PLACEHOLDER_RE = /\bTODO\b|\bXXX\b|Lorem ipsum|\[[^\]\n]{2,60}\]/gi;

function placeholderCount(text) {
  return (String(text || '').match(PLACEHOLDER_RE) || []).length;
}

function sectionCount(text) {
  return String(text || '').split('\n').filter((l) => /^##\s+/.test(l)).length;
}

/**
 * Validate a deliverable (and optionally the office workspace/files).
 * usage: validateWork({ output, classification, workspace, task })
 * Returns { checks: [{id,label,status,detail}], issues: [{id,code,ownerId,title,detail,fixLabel}] }
 */
export function validateWork({ output, classification, workspace, task } = {}) {
  const cls = classification || (task ? classifyTask(task) : null);
  const leadId = cls?.leadId && cls.leadId !== 'manager' ? cls.leadId : 'writer';
  const text = typeof output === 'string' ? output : '';
  const checks = [];
  const issues = [];
  const counts = {};
  const addCheck = (id, label, ok, detail) => checks.push({ id, label, status: ok ? 'pass' : 'fail', detail });
  const addIssue = (code, ownerId, title, detail, fixLabel) => {
    counts[code] = (counts[code] || 0) + 1;
    issues.push({ id: `${code}_${counts[code]}`, code, ownerId, title, detail, fixLabel });
  };

  // completeness
  const tooShort = text.trim().length < 200;
  addCheck('output-completeness', 'Kaam poora likha hai (adhoora nahi)',
    !tooShort, tooShort ? 'Kaam bahut chhota / adhoora hai' : `${text.trim().length} aksharon ka poora kaam`);

  // placeholders left behind
  const ph = placeholderCount(text);
  addCheck('output-placeholders', 'Koi TODO / khaali jagah (placeholder) nahi bachi',
    ph === 0, ph ? `${ph} jagah par TODO ya khaali bracket bacha hai` : 'Saaf hai — kuch adhoora nahi');
  if (tooShort) addIssue('output-too-short', leadId, 'Kaam bahut chhota / adhoora hai',
    'Report me poori jaankari nahi hai', 'Kaam ko vistaar ke saath poora likh diya');
  if (ph) addIssue('output-placeholders', leadId, 'Kaam me TODO / khaali jagah bachi hai',
    `${ph} jagah par abhi bhi kaam likhna baaki hai`, 'Saare TODO aur khaali jagah bhar di gayi');

  // structure per category
  if (cls?.category === 'email') {
    const hasSubject = /^Subject:/m.test(text);
    const hasGreeting = /(Namaste|Hello|Dear|Good morning|Good afternoon)/i.test(text);
    const hasClosing = /(Dhanyavaad|Thanks|Regards|Thank you)/i.test(text);
    addCheck('email-structure', 'Email ka format sahi hai (Subject + Namaste + Dhanyavaad)',
      hasSubject && hasGreeting && hasClosing,
      [hasSubject ? 'Subject hai' : 'Subject missing', hasGreeting ? 'Namaste hai' : 'Namaste missing', hasClosing ? 'Closing hai' : 'Closing missing'].join(' · '));
    if (!hasSubject) addIssue('email-missing-subject', 'writer', 'Email me Subject missing hai',
      'Subject ke bina email adhoora lagta hai', 'Upar saaf Subject jod diya');
    if (!hasGreeting) addIssue('email-missing-greeting', 'writer', 'Email me Namaste/Hello nahi hai',
      'Shuruaat me salaam hona chahiye', 'Namaste jod diya');
    if (!hasClosing) addIssue('email-missing-signature', 'writer', 'Email me aakhiri Dhanyavaad/Signature nahi hai',
      'Email achanak khatm ho gaya hai', 'Dhanyavaad aur signature jod diya');
  }

  if (cls?.category === 'presentation') {
    const slides = (text.match(/^##\s+Slide\s+\d+/gm) || []).length;
    addCheck('presentation-slides', 'Presentation me slides bane hain',
      slides >= 2, slides >= 2 ? `${slides} slides mile` : 'Slide headings nahi mili');
    if (slides < 2) addIssue('presentation-missing-slides', 'designer', 'Presentation me slides nahi hain',
      'Slide 1, Slide 2... wali structure missing hai', 'Saaf slides bana di gayi');
  }

  if (cls?.category === 'code') {
    const open = (text.match(/\{/g) || []).length;
    const close = (text.match(/\}/g) || []).length;
    const hasSnippet = text.includes('```');
    addCheck('code-syntax', 'Code sahi likha hai (brackets band + code diya hai)',
      open === close && hasSnippet,
      `${open} { khule, ${close} } band${hasSnippet ? '' : ' · code block missing'}`);
    if (open !== close) addIssue('code-unbalanced-braces', 'coder', 'Code me brackets band nahi hue',
      `{ ${open} baar khula, } ${close} baar band hua`, 'Brackets band karke code sahi kar diya');
    if (!hasSnippet) addIssue('code-missing-snippet', 'coder', 'Code ka hissa hi nahi diya',
      'Report me asal code missing hai', 'Starter code jod diya');
  }

  const SECTION_CATS = ['report', 'data', 'research', 'planning', 'document', 'design', 'presentation', 'general', 'debug'];
  if (cls && SECTION_CATS.includes(cls.category)) {
    const n = sectionCount(text);
    addCheck('output-sections', 'Kaam hisson (sections) me saaf banta hai',
      n >= 2, n >= 2 ? `${n} section mile` : 'Section headings missing hain');
    if (n < 2) addIssue('output-missing-sections', cls.leadId && cls.leadId !== 'manager' ? cls.leadId : 'writer',
      'Kaam me section/headings missing hain', 'Kaam bina heading ke ek hisse me beh gaya hai',
      'Kaam ko saaf sections me baant diya');
  }

  // office files (workspace library)
  if (workspace && Array.isArray(workspace.documents)) {
    const docs = workspace.documents;
    const titles = docs.map((d) => String(d.title || '').trim().toLowerCase()).filter(Boolean);
    const dupExtra = titles.length - new Set(titles).size;
    const emptyDocs = docs.filter((d) => !String(d.title || '').trim() && !String(d.text || '').trim()).length;
    addCheck('files-integrity', 'Office library ki files sahi hain (duplicate/khaali nahi)',
      dupExtra === 0 && emptyDocs === 0,
      `${docs.length} files check ki`);
    if (dupExtra) addIssue('files-duplicate-title', 'ops', 'Ek hi naam ki duplicate files hain',
      `${dupExtra} file ka naam pehle se hai`, 'Duplicate files ka naam badal diya (2, 3...)');
    if (emptyDocs) addIssue('files-empty-document', 'ops', 'Library me khaali file padi hai',
      `${emptyDocs} file bilkul khaali hai`, 'Khaali files hata di gayi');
  }

  return { checks, issues };
}

function fillPlaceholders(text, office) {
  return String(text)
    .split('\n')
    .filter((line) => !/TODO|Lorem ipsum|\bXXX\b/i.test(line))
    .join('\n')
    .replace(/\[[^\]\n]{2,60}\]/g, (m) => {
      if (/date|tareekh|din/i.test(m)) return todayStr();
      if (/naam|name|office|company|firm/i.test(m)) return officeNameOf(office);
      if (/jagah|place|venue|pata/i.test(m)) return 'Office (online meeting)';
      if (/number|phone|sampark/i.test(m)) return 'email se sampark karein';
      return '—';
    });
}

/**
 * Repair the deliverable text + workspace copy.
 * Returns { text, workspace, appliedIssues, remainingIssues }.
 */
export function fixWork({ output, classification, workspace, task, issues } = {}) {
  const cls = classification || (task ? classifyTask(task) : null);
  const topic = extractTopic(task || '');
  let text = String(output || '');
  const ws = workspace ? clone(workspace) : workspace;

  // placeholders / TODO lines
  text = fillPlaceholders(text, ws).replace(/\n{3,}/g, '\n\n').trim();

  // email structure
  if (cls?.category === 'email') {
    if (!/^Subject:/m.test(text)) {
      text = `Subject: ${topic} — update aur jaankari\n\n${text}`;
    }
    if (!/(Namaste|Hello|Dear|Good morning|Good afternoon)/i.test(text)) {
      text = text.replace(/^(Subject:[^\n]*\n+)/, `$1\nNamaste,\n\n`);
    }
    if (!/(Dhanyavaad|Thanks|Regards|Thank you)/i.test(text)) {
      text = `${text}\n\nDhanyavaad,\nTeam ${officeNameOf(ws)}`;
    }
  }

  // presentation slides
  if (cls?.category === 'presentation' && (text.match(/^##\s+Slide\s+\d+/gm) || []).length < 2) {
    text = `${text}\n\n## Slide 1: ${topic}\n• Title aur ek-line parichay.\n\n## Slide 2: Mukhya Baatein\n• Pehli mukhya baat.\n• Dusri mukhya baat.\n\n## Slide 3: Aakhiri Salah\n• Sabse zaroori baat aur agla kadam.`;
  }

  // code braces + snippet
  if (cls?.category === 'code') {
    const open = (text.match(/\{/g) || []).length;
    const close = (text.match(/\}/g) || []).length;
    if (open > close) text = `${text}\n${'}'.repeat(open - close)}`;
    else if (close > open) {
      let extra = close - open;
      text = text.replace(/\}/g, (m) => {
        if (extra > 0) { extra -= 1; return ''; }
        return m;
      });
    }
    if (!text.includes('```')) {
      text = `${text}\n\n## Starter Code\n\`\`\`\n// ${topic}\nfunction main() {\n  console.log("${topic}");\n}\nmain();\n\`\`\``;
    }
  }

  // missing sections
  if (cls && ['report', 'data', 'research', 'planning', 'document', 'design', 'general'].includes(cls.category)
    && sectionCount(text) < 2) {
    text = `${text}\n\n## Mukhya Points\n• "${topic}" par team ne soch-vichaar karke ye jaankari ikattha ki.\n• Har point ko amal me badalna sabse zaroori hai.\n\n## Aakhiri Salah\n• Chhote kadam se shuru karo aur har hafte progress dekho.`;
  }

  // too short -> add a detailed extension so the work is complete
  if (text.trim().length < 200) {
    text = `${text}\n\n## Vistaar me Jaankari\n"${topic}" par team ne achhe se soch-vichaar kiya hai:\n• Pehle maksad saaf rakho — kaam kyun kar rahe ho.\n• Phir kadam-dar-kadam list banao aur har kadam ko tick karo.\n• Darmiyan me koi dikkat aaye to manager ko turant batao.\n• Aakhir me QA check karwa kar hi kaam ko final maano — yahi hamara aadat hai.\n\n## Aakhiri Baat\nUpar ki jaankari ke saath ye kaam poora aur istemal ke layak hai.`;
  }

  // workspace files: drop empties, rename duplicates
  if (ws && Array.isArray(ws.documents)) {
    const seen = new Map();
    ws.documents = ws.documents
      .filter((d) => String(d.title || '').trim() || String(d.text || '').trim())
      .map((d) => {
        const title = String(d.title || 'Bina Naam File').trim() || 'Bina Naam File';
        const key = title.toLowerCase();
        const n = (seen.get(key) || 0) + 1;
        seen.set(key, n);
        return n > 1 ? { ...d, title: `${title} (${n})` } : { ...d, title };
      });
  }

  const remaining = validateWork({ output: text, classification: cls, workspace: ws, task }).issues;
  const remainingCodes = new Set(remaining.map((i) => i.code));
  const source = Array.isArray(issues) && issues.length ? issues : validateWork({ output, classification: cls, workspace, task }).issues;
  const appliedIssues = source.filter((i) => !remainingCodes.has(i.code));
  return { text, workspace: ws, appliedIssues, remainingIssues: remaining };
}

/**
 * Demo mode: inject realistic errors into a COPY of the deliverable text so
 * the team can be seen detecting and fixing them. Original text untouched.
 */
export function injectDemoErrors(text, classification, task) {
  const cls = classification || (task ? classifyTask(task) : null);
  const leadId = cls?.leadId && cls.leadId !== 'manager' ? cls.leadId : 'writer';
  let dirty = String(text || '');
  const injected = [];
  const push = (code, ownerId, title, detail, fixLabel) =>
    injected.push({ code, ownerId, title, detail, fixLabel });

  dirty = `${dirty}\n\nTODO: baaki hissa baad me likhenge. Lorem ipsum dolor sit amet.\n[Date yahan likho]`;
  push('output-placeholders', leadId, 'Kaam me TODO / khaali jagah bachi hai',
    'Aakhiri hissa abhi likha hi nahi gaya', 'Saare TODO aur khaali jagah bhar di gayi');

  if (cls?.category === 'email') {
    dirty = dirty.replace(/^Subject:[^\n]*\n?/m, '');
    push('email-missing-subject', 'writer', 'Email me Subject missing hai',
      'Subject wali line gayab ho gayi', 'Upar saaf Subject jod diya');
  } else if (cls?.category === 'code') {
    const idx = dirty.lastIndexOf('}');
    if (idx >= 0) dirty = dirty.slice(0, idx) + dirty.slice(idx + 1);
    push('code-unbalanced-braces', 'coder', 'Code me brackets band nahi hue',
      'Ek closing bracket gayab ho gaya', 'Brackets band karke code sahi kar diya');
  } else if (cls?.category === 'presentation') {
    dirty = dirty.replace(/^##\s+Slide\s+/gm, '## Hissa ');
    push('presentation-missing-slides', 'designer', 'Presentation me slides nahi hain',
      'Slide wali headings gayab ho gayi', 'Saaf slides bana di gayi');
  } else {
    dirty = dirty.replace(/^##\s+/gm, '### ');
    push('output-missing-sections', leadId, 'Kaam me section/headings missing hain',
      'Saari headings toot gayi hain', 'Kaam ko saaf sections me baant diya');
  }

  return { text: dirty, injected };
}

/** QA + owner exchange lines for the errors found (last line = all-pass).
 * Teesri awaaz bhi shamil hai: owner apne madadgar agent se poochta hai,
 * madadgar salah deta hai, phir owner fix lagata hai — asli team baatcheet.
 * `round` > 1 par lines dusre debug round ke hisaab se badalti hain. */
export function buildErrorDialogue(issues, round = 1) {
  const HELPER = {
    writer: 'researcher', coder: 'researcher', designer: 'writer',
    data: 'researcher', ops: 'data', qa: 'ops', researcher: 'data', manager: 'researcher',
  };
  const lowerFirst = (s) => `${String(s).charAt(0).toLowerCase()}${String(s).slice(1)}`;
  const list = issues || [];
  if (!list.length) return [];
  const groups = [];
  const byOwner = new Map();
  list.forEach((i) => {
    if (!byOwner.has(i.ownerId)) { byOwner.set(i.ownerId, []); groups.push(i.ownerId); }
    byOwner.get(i.ownerId).push(i);
  });

  const lines = [];
  groups.forEach((ownerId) => {
    const group = byOwner.get(ownerId);
    const titles = group.map((i) => i.title).join('; ');
    const fixes = group.map((i) => i.fixLabel).join(', ');
    const helperId = HELPER[ownerId] && HELPER[ownerId] !== ownerId ? HELPER[ownerId] : 'researcher';
    lines.push({
      fromId: 'qa', toId: ownerId,
      text: round > 1
        ? `🔁 Round ${round} — pehli fix kaafi nahi thi. Abhi baki hai: ${titles}`
        : `⚠️ Ruko! ${group.length > 1 ? `${group.length} errors mile` : 'Error mila'} — ${titles}`,
    });
    lines.push({
      fromId: ownerId, toId: helperId,
      text: `Dekh lo ek baar — "${group[0].title}". Tumhari salah chahiye, akele atak gaya hoon isme.`,
    });
    lines.push({
      fromId: helperId, toId: ownerId,
      text: round > 1
        ? `Deep check kiya maine — asal wajah yahi hai. ${lowerFirst(fixes)} ispe dhyaan do, purani wajah chhod do.`
        : `Meri salah hai — ${lowerFirst(fixes)}. Isi se kaam hoga, maine pehle bhi aisa dekha hai.`,
    });
    lines.push({
      fromId: ownerId, toId: 'qa',
      text: `🙏 Samajh gaya! Main abhi fix karta hoon — ${lowerFirst(fixes)}`,
    });
  });
  lines.push({
    fromId: 'qa', toId: 'manager',
    text: round > 1
      ? `🛠️ Round ${round} me saare errors fix ho gaye! Maine dobara poora check kiya — sab checks pass ✅`
      : '🛠️ Saare errors fix ho gaye! Maine dobara poora check kiya — sab checks pass ✅',
  });
  return lines;
}

/** Append a "errors found & fixed" appendix to a fixed deliverable. */
export function withFixAppendix(text, appliedIssues) {
  if (!appliedIssues || !appliedIssues.length) return text;
  const lines = appliedIssues.map((i) => `• ${i.title} → Fix: ${i.fixLabel}`);
  return `${text}\n\n## 🛠️ Errors Mile — Team Ne Baat Karke Fix Kiye\n${lines.join('\n')}\n\nQA ne dobara check kiya — sab pass ✅`;
}
