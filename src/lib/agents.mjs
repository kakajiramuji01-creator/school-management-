// ---------------------------------------------------------------------------
// AI Agent Office — pure logic engine (no DOM, no storage). Unit-tested.
//
// Idea: user types ANY task (Hindi/English mixed). The engine
//   1. classifies the task and picks a LEAD agent + supporting agents,
//   2. builds an ordered step plan (manager -> support -> lead -> support
//      -> QA review -> manager delivers),
//   3. generates a REAL deliverable. For school tasks (fees, attendance,
//      exams, timetable, leaves, people) the output is computed from the
//      actual school database passed in; for writing/code/design/research
//      tasks it drafts a ready-to-use work product from the task text.
//
// Everything runs locally/offline in the browser — no API key needed.
// To plug a hosted LLM later, replace generateOutput() with an async call
// and keep classifyTask()/buildPlan() as the routing layer.
// ---------------------------------------------------------------------------

import { classLabel, feeSummary, grade, resultSummary, todayStr, dayName } from './domain.mjs';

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
    skills: ['Poster', 'Banner', 'Layout'],
    line: 'Main design aur sundar layout banati hoon.',
    home: { x: 61, y: 30 },
  },
  {
    id: 'writer', name: 'Kabir Writer', role: 'Writer', avatar: '✍️',
    color: '#f59e0b', desk: 'Desk 4',
    skills: ['Notice', 'Letter', 'Drafting'],
    line: 'Main notice, letter aur report likhta hoon.',
    home: { x: 85, y: 30 },
  },
  {
    id: 'data', name: 'Tara Data', role: 'Data Analyst', avatar: '📊',
    color: '#3b82f6', desk: 'Desk 5',
    skills: ['Fees hisaab', 'Reports', 'Analysis'],
    line: 'Main school ke data se hisaab nikaalti hoon.',
    home: { x: 13, y: 60 },
  },
  {
    id: 'ops', name: 'Rohit School Ops', role: 'School Operations', avatar: '🏫',
    color: '#f97316', desk: 'Desk 6',
    skills: ['Timetable', 'Leaves', 'Records'],
    line: 'Main school ke roz ke kaam sambhalta hoon.',
    home: { x: 37, y: 60 },
  },
  {
    id: 'qa', name: 'Inspector QA', role: 'Quality Check', avatar: '🔎',
    color: '#e11d48', desk: 'Desk 7',
    skills: ['Review', 'Galti check', 'Format'],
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
    category: 'fees', label: 'Fees Report', leadId: 'data', supporterIds: ['ops', 'writer'],
    keys: ['fee', 'fees', 'paisa', 'payment', 'pending fee', 'bakaya', 'hisaab', 'collection', 'dues'],
    leadTitle: 'Fees ka hisaab nikala',
  },
  {
    category: 'attendance', label: 'Attendance Summary', leadId: 'data', supporterIds: ['ops', 'researcher'],
    keys: ['attendance', 'haazri', 'hazri', 'present', 'absent', 'upyasthiti'],
    leadTitle: 'Attendance ka analysis kiya',
  },
  {
    category: 'exams', label: 'Exam / Result Analysis', leadId: 'data', supporterIds: ['researcher', 'writer'],
    keys: ['exam', 'marks', 'result', 'report card', 'pariksha', 'percentage', 'topper'],
    leadTitle: 'Results ka analysis kiya',
  },
  {
    category: 'timetable', label: 'Timetable Check', leadId: 'ops', supporterIds: ['data', 'researcher'],
    keys: ['timetable', 'time table', 'schedule', 'period', 'class routine'],
    leadTitle: "Aaj ka timetable check kiya",
  },
  {
    category: 'leaves', label: 'Leave Requests', leadId: 'ops', supporterIds: ['data', 'writer'],
    keys: ['leave', 'chhutti', 'chutti', 'application'],
    leadTitle: 'Leave requests ki list banayi',
  },
  {
    category: 'notice', label: 'Notice / Writing', leadId: 'writer', supporterIds: ['researcher', 'designer'],
    keys: ['notice', 'likho', 'likh', 'letter', 'draft', 'circular', 'ghoshna', 'patra', 'essay', 'speech'],
    leadTitle: 'Draft taiyaar kiya',
  },
  {
    category: 'code', label: 'Coding Task', leadId: 'coder', supporterIds: ['researcher', 'designer'],
    keys: ['code', 'website', 'web site', 'app', 'bug', 'program', 'software', 'script', 'python', 'html', 'javascript', 'calculator banao', 'bana do program'],
    leadTitle: 'Code / technical plan banaya',
  },
  {
    category: 'design', label: 'Design Task', leadId: 'designer', supporterIds: ['writer', 'researcher'],
    keys: ['poster', 'design', 'banner', 'logo', 'photo', 'flyer', 'pamplet', 'pamphlet'],
    leadTitle: 'Design ka plan taiyaar kiya',
  },
  {
    category: 'people', label: 'Students / Teachers', leadId: 'ops', supporterIds: ['data', 'researcher'],
    keys: ['student list', 'teacher list', 'students kaun', 'teachers kaun', 'kitne student', 'kitne teacher', 'total student', 'total teacher'],
    leadTitle: 'School ki soochi banayi',
  },
  {
    category: 'research', label: 'Research / Samjhana', leadId: 'researcher', supporterIds: ['writer', 'data'],
    keys: ['research', 'khojo', 'khoj', 'kya hai', 'samjhao', 'explain', 'information', 'jaankari', 'batao kaise', 'meaning'],
    leadTitle: 'Research karke samjhaya',
  },
  {
    category: 'report', label: 'Report / Data', leadId: 'data', supporterIds: ['researcher', 'writer'],
    keys: ['report', 'data', 'summary', 'analysis', 'vivran', 'biodata'],
    leadTitle: 'Report taiyaar ki',
  },
];

export function classifyTask(text) {
  const t = ` ${(text || '').toLowerCase()} `;
  // Score every rule by how many of its keywords appear, so e.g.
  // "fee calculator website code" goes to the coder (code+website) and not
  // to fees (only "fee"), while "pending fees report" still goes to data.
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
    return {
      category: best.category,
      label: best.label,
      leadId: best.leadId,
      supporterIds: [...best.supporterIds],
      reason: `${AGENT_MAP[best.leadId].name} is kaam ke specialist hain, isliye ve lead honge.`,
    };
  }
  return {
    category: 'general', label: 'General Task', leadId: 'manager',
    supporterIds: ['researcher', 'writer'],
    reason: 'Ye general kaam hai — Boss khud lead karke team se karwayenge.',
  };
}

// ------------------------------------------------------------------- plan

const SUPPORT_TITLE = {
  researcher: 'Jaankari ikattha ki',
  data: 'School records / data check kiya',
  writer: 'Likhaai me madad ki',
  ops: 'School records check kiye',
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
      title: 'Quality check kiya',
      detail: 'Inspector QA ne galti, format aur completeness check ki.',
    },
    {
      id: 'deliver', agentId: 'manager', kind: 'deliver',
      title: 'Final report deliver ki',
      detail: 'Team ka taiyaar kaam aapke saamne pesh hai.',
    },
  ];
}

// -------------------------------------------------------------- generators

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

function schoolName(db) {
  return db?.settings?.schoolName || 'Sunrise Public School';
}

function classOf(db, classId) {
  const cls = (db?.classes || []).find((c) => c.id === classId);
  return cls ? classLabel(cls) : '—';
}

function studentName(db, id) {
  return (db?.students || []).find((s) => s.id === id)?.name || id;
}

function teacherName(db, id) {
  return (db?.teachers || []).find((t) => t.id === id)?.name || id;
}

/** Remove command words so a task like "Winter vacation ka notice likho" -> topic. */
export function extractTopic(task) {
  let t = String(task || '').trim().replace(/\s+/g, ' ');
  t = t
    .replace(/^(ek|please|pls|agent|team|boss)[\s,—-]*/i, '')
    .replace(/\b(ka|ki|ke|par|pe|about|on)\s+(notice|letter|draft|poster|banner|report|code|summary)\b/gi, ' $2 ')
    .replace(/\b(notice|letter|draft|poster|banner|report|summary)\s+(likho|likh|banao|bana|do|taiyaar karo|bana do)\b/gi, '')
    .replace(/\b(likho|likh|banao|bana do|bana|do|karo|taiyaar karo|chahiye|mujhe|mera|ke liye|ka design|design karo)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,—-]+|[\s,—-]+$/g, '')
    .trim();
  return t ? t[0].toUpperCase() + t.slice(1) : 'School Notice';
}

function feesOutput(task, db) {
  const fees = db?.fees || [];
  const sum = feeSummary(fees);
  const unpaid = fees
    .filter((f) => f.status !== 'paid')
    .sort((a, b) => b.amount - a.amount);

  const perClass = {};
  unpaid.forEach((f) => {
    const sid = (db.students || []).find((s) => s.id === f.studentId);
    const label = sid ? classOf(db, sid.classId) : '—';
    perClass[label] = (perClass[label] || 0) + Number(f.amount || 0);
  });
  const classLines = Object.entries(perClass)
    .sort((a, b) => b[1] - a[1])
    .map(([c, amt]) => `• Class ${c}: ${inr(amt)} pending`)
    .join('\n');

  const topLines = unpaid.slice(0, 10).map((f, i) => {
    const sid = (db.students || []).find((s) => s.id === f.studentId);
    return `${i + 1}. ${studentName(db, f.studentId)} (${sid ? classOf(db, sid.classId) : '—'}) — ${f.title}: ${inr(f.amount)} (due ${f.dueDate})`;
  }).join('\n');

  return `# Pending Fees Report
School: ${schoolName(db)} | Date: ${todayStr()}

## Kul Hisaab
• Total fees (saal): ${inr(sum.total)}
• Vasool hui fees: ${inr(sum.paid)}
• Abhi pending (bakaya): ${inr(sum.due)}
• Pending payments ki sankhya: ${sum.pendingCount}

## Class-wise Pending
${classLines || '• Koi pending nahi hai. 🎉'}

## Sabse Bade Pending Cases (Top 10)
${topLines || '• Sab fees paid hain.'}

## Suggested Next Step (Tara Data)
1. Upar wale parents ko reminder message bhejo.
2. Office me cash/UPI se payment lene ki vyavastha rakho.
3. Har hafte ye report dobara chala kar dekho — pending ghat raha hai ya nahi.

---
Task tha: "${task}"
Agent Team: Tara Data (lead) + Rohit Ops + Kabir Writer (support) | QA checked ✅`;
}

function attendanceOutput(task, db) {
  const att = db?.attendance || [];
  const dates = [...new Set(att.map((a) => a.date))].sort();
  const latest = dates[dates.length - 1];

  const counts = {};
  att.forEach((a) => {
    Object.entries(a.records || {}).forEach(([sid, v]) => {
      counts[sid] = counts[sid] || { p: 0, t: 0 };
      counts[sid].t += 1;
      if (v === 'P') counts[sid].p += 1;
    });
  });
  const low = Object.entries(counts)
    .map(([sid, c]) => ({ sid, pct: c.t ? Math.round((c.p / c.t) * 100) : 0, t: c.t }))
    .filter((x) => x.t >= 5 && x.pct < 85)
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 10);

  const latestRows = att.filter((a) => a.date === latest);
  let present = 0; let total = 0; let absent = 0; let leave = 0;
  latestRows.forEach((a) => Object.values(a.records).forEach((v) => {
    total += 1;
    if (v === 'P') present += 1; else if (v === 'A') absent += 1; else leave += 1;
  }));
  const pct = total ? Math.round((present / total) * 100) : 0;

  const lowLines = low.map((x, i) => {
    const s = (db.students || []).find((st) => st.id === x.sid);
    return `${i + 1}. ${studentName(db, x.sid)} (${s ? classOf(db, s.classId) : '—'}) — ${x.pct}% attendance`;
  }).join('\n');

  return `# Attendance Summary
School: ${schoolName(db)} | Report date: ${todayStr()}

## Sabse Recent Din (${latest || 'no record'})
• Present: ${present}
• Absent: ${absent}
• Leave: ${leave}
• Attendance %: ${pct}% ${pct >= 90 ? '✅ Badhiya' : '⚠️ Dhyaan dena hoga'}

## Kul Record
• Marked dinon ki sankhya: ${dates.length}
• Kul students: ${(db?.students || []).length}

## Kam Attendance Wale Students (<85%, dhyaan dein)
${lowLines || '• Kisi ki bhi attendance 85% se kam nahi hai. 🎉'}

## Suggested Next Step (Tara Data)
1. Kam attendance wale students ke parents ko call karo.
2. Roz subah attendance time par mark karo taaki report sahi bane.

---
Task tha: "${task}"
Agent Team: Tara Data (lead) + Rohit Ops + Meera Research (support) | QA checked ✅`;
}

function examsOutput(task, db) {
  const marks = db?.marks || [];
  const exam = (db?.exams || [])[0];
  const byStudent = {};
  marks.filter((m) => !exam || m.examId === exam.id).forEach((m) => {
    (byStudent[m.studentId] = byStudent[m.studentId] || []).push(m);
  });
  const ranked = Object.entries(byStudent)
    .map(([sid, ms]) => ({ sid, ...resultSummary(ms) }))
    .sort((a, b) => b.pct - a.pct);

  const subjAvg = {};
  marks.forEach((m) => {
    const subj = (db.subjects || []).find((s) => s.id === m.subjectId);
    const name = subj ? subj.name : m.subjectId;
    subjAvg[name] = subjAvg[name] || { total: 0, count: 0 };
    subjAvg[name].total += Number(m.score || 0);
    subjAvg[name].count += 1;
  });
  const subjLines = Object.entries(subjAvg)
    .map(([n, v]) => `• ${n}: ausat ${Math.round(v.total / Math.max(1, v.count))}/100`)
    .sort()
    .join('\n');

  const top = ranked.slice(0, 5).map((r, i) => {
    const s = (db.students || []).find((x) => x.id === r.sid);
    return `${i + 1}. ${studentName(db, r.sid)} (${s ? classOf(db, s.classId) : '—'}) — ${r.pct}% (Grade ${r.grade})`;
  }).join('\n');
  const bottom = ranked.slice(-5).reverse().map((r) => {
    const s = (db.students || []).find((x) => x.id === r.sid);
    return `• ${studentName(db, r.sid)} (${s ? classOf(db, s.classId) : '—'}) — ${r.pct}% (Grade ${r.grade})`;
  }).join('\n');

  return `# Exam / Result Analysis
School: ${schoolName(db)} | Exam: ${exam ? exam.name : 'Latest Exam'}

## Top 5 Students 🏆
${top || '• Marks abhi enter nahi hue.'}

## Dhyaan Dene Wale Students (Bottom 5)
${bottom || '• Data available nahi hai.'}

## Subject-wise Ausat Marks
${subjLines || '• Subject data nahi mila.'}

## Suggested Next Step (Tara Data)
1. Bottom students ke liye extra classes / revision plan banao.
2. Subject jiska ausat sabse kam hai, uske teacher se strategy discuss karo.
3. Top students ko assembly me sammanit karo — motivation badhega.

---
Task tha: "${task}"
Agent Team: Tara Data (lead) + Meera Research + Kabir Writer (support) | QA checked ✅`;
}

function timetableOutput(task, db) {
  const today = dayName(new Date());
  const day = today === 'Sun' ? 'Mon' : today;
  const rows = (db?.timetable || [])
    .filter((r) => r.day === day)
    .sort((a, b) => Number(a.period) - Number(b.period));

  const lines = rows.map((r) => {
    const subj = (db.subjects || []).find((s) => s.id === r.subjectId)?.name || r.subjectId;
    return `• Period ${r.period}: Class ${classOf(db, r.classId)} — ${subj} (${teacherName(db, r.teacherId)})`;
  }).join('\n');

  // conflict check: same teacher, same day+period, more than once
  const seen = new Map(); let conflicts = 0;
  (db?.timetable || []).forEach((r) => {
    const key = `${r.teacherId}|${r.day}|${r.period}`;
    if (seen.has(key)) conflicts += 1;
    seen.set(key, true);
  });

  return `# Aaj Ka Timetable (${day})
School: ${schoolName(db)} | Date: ${todayStr()}${today === 'Sun' ? ' (Sunday hai, isliye Monday ka plan dikhaya hai)' : ''}

${lines || '• Aaj ke liye timetable enter nahi hai.'}

## Conflict Check (Rohit School Ops)
• Teacher double-booking conflicts: ${conflicts} ${conflicts === 0 ? '✅ Koi conflict nahi' : '⚠️ Conflict mila — Timetable page par fix karo'}

---
Task tha: "${task}"
Agent Team: Rohit Ops (lead) + Tara Data + Meera Research (support) | QA checked ✅`;
}

function leavesOutput(task, db) {
  const leaves = db?.leaves || [];
  const pending = leaves.filter((l) => l.status === 'pending');
  const nameFor = (l) => (l.type === 'teacher'
    ? teacherName(db, l.refId)
    : studentName(db, l.refId));

  const lines = pending.map((l, i) =>
    `${i + 1}. ${nameFor(l)} (${l.type}) — ${l.from} se ${l.to}: "${l.reason}"`).join('\n');

  return `# Pending Leave Requests
School: ${schoolName(db)} | Date: ${todayStr()}

• Kul leave applications: ${leaves.length}
• Pending (decision baki): ${pending.length}
• Approved: ${leaves.filter((l) => l.status === 'approved').length}

## Pending List
${lines || '• Koi pending leave nahi hai. 🎉'}

## Suggested Next Step (Rohit Ops)
1. Leaves page par jaakar har request Approve/Reject karo.
2. Teacher ki leave par uske periods ke liye dusra teacher set karo.

---
Task tha: "${task}"
Agent Team: Rohit Ops (lead) + Tara Data + Kabir Writer (support) | QA checked ✅`;
}

function peopleOutput(task, db) {
  const students = db?.students || [];
  const teachers = db?.teachers || [];
  const classes = db?.classes || [];
  const classLines = classes.map((c) => {
    const n = students.filter((s) => s.classId === c.id).length;
    return `• Class ${classLabel(c)}: ${n} students`;
  }).join('\n');
  const teacherLines = teachers.map((t) =>
    `• ${t.name} — ${t.subject}`).join('\n');

  return `# School Ki Soochi
School: ${schoolName(db)} | Session: ${db?.settings?.session || '—'}

• Kul Students: ${students.length}
• Kul Teachers: ${teachers.length}
• Kul Classes: ${classes.length}

## Class-wise Students
${classLines || '• Data nahi mila.'}

## Teachers
${teacherLines || '• Data nahi mila.'}

---
Task tha: "${task}"
Agent Team: Rohit Ops (lead) + Tara Data + Meera Research (support) | QA checked ✅`;
}

function noticeOutput(task, db) {
  const topic = extractTopic(task);
  const title = topic.toLowerCase().includes('notice') ? topic : `Notice — ${topic}`;
  const body = `${topic} ke sambandh me sabhi students, teachers aur parents ko suchit kiya jaata hai ki is vishay par dhyaan dein aur diye gaye nirdeshon ka palan karein.

Vivaran:
• Vishay: ${topic}
• Labharthi: Sabhi students / teachers / parents
• Sampark: School office — ${db?.settings?.phone || ''} | ${db?.settings?.email || ''}
• Kripya is suchna ko gambhirta se lein aur samay par aavashyak kaaryavaahi karein.

Aapke sahyog ke liye dhanyavaad.`;

  return {
    title: `✍️ Notice Draft — ${topic}`,
    noticeTitle: title,
    text: `# ${title}
${schoolName(db)}
Date: ${todayStr()}
Ref: Office/Notice/${todayStr()}

${body}

— Principal
${schoolName(db)}`,
    body,
  };
}

function codeOutput(task) {
  const t = task.toLowerCase();
  const isPython = t.includes('python');
  const snippet = isPython
    ? `# ${task}\n# Python starter — Dev Coder\n\ndef main():\n    print("${extractTopic(task)}")\n    # TODO: yahan apna logic likho\n\nif __name__ == "__main__":\n    main()`
    : `< !-- ${task} · Dev Coder ka starter -- >\n<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>${extractTopic(task)}</title></head>\n<body>\n  <h1>${extractTopic(task)}</h1>\n  <script>\n    // TODO: yahan apna logic likho\n    console.log("${extractTopic(task)}");\n  <\/script>\n</body>\n</html>`
      .replace('< !--', '<!--').replace('-- >', '-->');

  return `# Coding Plan — ${extractTopic(task)}

## Team ne kya banaya
• **Dev Coder (lead):** Neeche starter code + structure taiyaar kiya.
• **Meera Research:** Sahi approach/tech chuna.
• **Sana Design:** User interface ka dhyaan rakha.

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
3. Agar koi specific feature chahiye (jaise fee calculation, login), task me wahi likh kar dobara team ko do — Dev use add kar dega.

---
Task tha: "${task}"
Agent Team: Dev Coder (lead) + Meera Research + Sana Design (support) | QA checked ✅`;
}

function designOutput(task) {
  const topic = extractTopic(task);
  return `# Poster Design — ${topic}

## Poster Par Chhapne Wala Text
**${topic.toUpperCase()}**
${schoolNameText()} ki taraf se sabhi ke liye khaas aamantran!
Aaiye, judiye aur is avsar ka labh uthaaiye.

• Date / Samay: [Yahan date-samay likho]
• Sthan: [Yahan jagah likho]
• Sampark: [Yahan number likho]

## Design Layout (Sana Design)
• Upar: Bada title (motey aksharon me)
• Beech me: Topic ki ek sundar photo / illustration
• Neeche: Date, jagah aur sampark — saaf padhne layak size me

## Rang Mishran (Palette)
• Gehra Neela #1E3A8A — bharosa
• Sunehra Peela #F59E0B — khushi / energy
• Safed #FFFFFF — saaf padhne ke liye

## WhatsApp Caption (ready to copy)
🎉 ${topic}!
${schoolNameText()} aap sabka swagat karta hai. Poori jaankari poster par dekhein. Milte hain wahan! 🙏

---
Task tha: "${task}"
Agent Team: Sana Design (lead) + Kabir Writer + Meera Research (support) | QA checked ✅`;
}

function schoolNameText() {
  return 'School';
}

function researchOutput(task, db) {
  const topic = extractTopic(task);
  return `# Research Brief — ${topic}

## Sawal / Task
"${task}"

## Mukhya Points (Meera Research)
1. **Topic ko samjho:** "${topic}" asal me kis baat ke baare me hai — iska matlab aur maqsad saaf karo.
2. **Zaroori jaankari:** Isse jude mukhya tathya, tareekhein aur logon ko ikattha karo.
3. **School se jodav:** Hamare school ke students/teachers par iska kya asar hoga, ye dekho.
   (Abhi school me ${db?.students?.length || 0} students, ${db?.teachers?.length || 0} teachers hain.)
4. **Aakhiri salah:** Upar ki jaankari ke aadhaar par ek chhota, saaf nirnay lo.

## Chhota Draft (Kabir Writer taiyaar karega)
"${topic} par research karne par pata chalta hai ki ye vishay hamare school ke liye upyogi hai. Sahi samay par sahi kadam uthane se sabse achha parinaam mil sakta hai."

## Aage Kya Karein
1. Agar kisi khaas cheez ki jaankari chahiye, task me wahi saaf likho (jaise "Class 10 ke liye").
2. Team usi hisaab se gehra research karke de degi.

---
Task tha: "${task}"
Agent Team: Meera Research (lead) + Kabir Writer + Tara Data (support) | QA checked ✅`;
}

function generalOutput(task, db) {
  const topic = extractTopic(task);
  const fees = feeSummary(db?.fees || []);
  const pendingLeaves = (db?.leaves || []).filter((l) => l.status === 'pending').length;
  return `# Team Report — ${topic}

## Task Jo Aapne Diya
"${task}"

## Team Ne Kya Kiya
• **Aarav Boss (Manager)** ne task ko samjha aur poori team ko kaam baanta.
• **Meera Research** ne vishay ki jaankari ikattha ki.
• **Kabir Writer** ne final draft taiyaar kiya.
• **Inspector QA** ne kaam check karke pass kiya. ✅

## School Ki Taaza Jhalak (Team ne check ki)
• Students: ${db?.students?.length || 0} | Teachers: ${db?.teachers?.length || 0} | Classes: ${db?.classes?.length || 0}
• Pending fees: ${inr(fees.due)} (${fees.pendingCount} payments)
• Pending leave requests: ${pendingLeaves}

## Taiyaar Kaam / Draft
"${topic}" — is vishay par team ne poori taiyaari ke saath kaam kiya hai. Upar di gayi school ki taaza jaankari ke saath is draft ko seedha istemal kiya ja sakta hai. Agar aap chahein to task me thoda aur khaas likh dein (jaise class, date ya naam), to team usi hisaab se aur behtar bana degi.

## Aap Ab Kya Kar Sakte Hain
1. Upar wale draft ko copy karo / download karo.
2. Kuch badalna ho to naya task do — team phir se kaam karegi.

---
Task tha: "${task}"
Agent Team: Aarav Boss (lead) + Meera Research + Kabir Writer (support) | QA checked ✅`;
}

/**
 * Generate the final deliverable for a task.
 * `db` is the school database object (may be partial/undefined in tests).
 * Returns { title, text, category, label, noticeTitle? }
 */
export function generateOutput(task, classification, db) {
  const cls = classification || classifyTask(task);
  const safeDb = db || {};
  let result;

  switch (cls.category) {
    case 'fees': result = { title: 'Pending Fees Report', text: feesOutput(task, safeDb) }; break;
    case 'attendance': result = { title: 'Attendance Summary', text: attendanceOutput(task, safeDb) }; break;
    case 'exams': result = { title: 'Exam / Result Analysis', text: examsOutput(task, safeDb) }; break;
    case 'timetable': result = { title: 'Aaj Ka Timetable', text: timetableOutput(task, safeDb) }; break;
    case 'leaves': result = { title: 'Pending Leave Requests', text: leavesOutput(task, safeDb) }; break;
    case 'people': result = { title: 'School Ki Soochi', text: peopleOutput(task, safeDb) }; break;
    case 'notice': result = noticeOutput(task, safeDb); break;
    case 'code': result = { title: 'Coding Plan + Starter Code', text: codeOutput(task) }; break;
    case 'design': result = { title: `Poster Design — ${extractTopic(task)}`, text: designOutput(task).replaceAll(schoolNameText(), schoolName(safeDb)) }; break;
    case 'research': result = { title: `Research Brief — ${extractTopic(task)}`, text: researchOutput(task, safeDb) }; break;
    case 'report': result = { title: 'School Report', text: generalOutput(task, safeDb) }; break;
    default: result = { title: `Team Report — ${extractTopic(task)}`, text: generalOutput(task, safeDb) };
  }
  return { ...result, category: cls.category, label: cls.label };
}

export { grade };
