import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENTS, AGENT_MAP, classifyTask, buildPlan, generateOutput, extractTopic, besideLead,
  buildDialogue, validateWork, fixWork, injectDemoErrors, buildErrorDialogue, withFixAppendix,
  debugContext,
} from '../src/lib/agents.mjs';

const office = { officeName: 'Mera Virtual Office', documents: [] };

test('team has manager, specialists and QA with desk positions (no school roles)', () => {
  assert.equal(AGENTS.length, 8);
  assert.ok(AGENT_MAP.manager && AGENT_MAP.data && AGENT_MAP.coder && AGENT_MAP.designer && AGENT_MAP.qa);
  assert.match(AGENT_MAP.ops.role, /Coordinator/);
  for (const a of AGENTS) {
    assert.ok(a.home.x >= 0 && a.home.x <= 100 && a.home.y >= 0 && a.home.y <= 100, a.id);
    assert.ok(a.avatar && a.skills.length >= 2);
    assert.doesNotMatch(`${a.role} ${a.skills.join(' ')}`, /school|student|teacher/i, a.id);
  }
});

test('classifies general office tasks to the right lead agent', () => {
  assert.equal(classifyTask('Client ko project update wala email likho').leadId, 'writer');
  assert.equal(classifyTask('New product ki presentation ke slides banao').leadId, 'designer');
  assert.equal(classifyTask('Team meeting ka agenda aur plan banao').leadId, 'ops');
  assert.equal(classifyTask('Is mahine ka budget hisaab karo, excel sheet banao').leadId, 'data');
  assert.equal(classifyTask('Ek to-do app ke liye code banao').leadId, 'coder');
  assert.equal(classifyTask('Instagram post ke liye poster design karo').leadId, 'designer');
  assert.equal(classifyTask('Job application letter likho').leadId, 'writer');
  assert.equal(classifyTask('Marketing research karo aur samjhao social media kaise kaam karta hai').leadId, 'researcher');
  assert.equal(classifyTask('Quarterly progress report banao').leadId, 'data');
});

test('any random task still gets a lead + 2 supporters (general fallback)', () => {
  const cls = classifyTask('Kal office me party ka plan banao');
  assert.equal(cls.leadId, 'ops'); // "plan banao" -> planning
  const g = classifyTask('Kuch soch ke batao');
  assert.equal(g.leadId, 'manager');
  assert.equal(g.supporterIds.length, 2);
});

test('plan starts with manager, has lead work step, QA review and delivery', () => {
  const cls = classifyTask('Client ko email likho');
  const plan = buildPlan('Client ko email likho', cls);
  assert.equal(plan[0].agentId, 'manager');
  assert.equal(plan[0].kind, 'plan');
  assert.ok(plan.some((s) => s.kind === 'work' && s.agentId === 'writer'));
  assert.ok(plan.some((s) => s.kind === 'support' && cls.supporterIds.includes(s.agentId)));
  assert.equal(plan.at(-2).agentId, 'qa');
  assert.equal(plan.at(-1).kind, 'deliver');
});

test('email output has Subject, greeting and closing, and passes QA cleanly', () => {
  const out = generateOutput('Client ko project update wala email likho', null, office);
  assert.equal(out.category, 'email');
  assert.match(out.text, /^Subject:/m);
  assert.match(out.text, /Namaste/);
  const { issues } = validateWork({ output: out.text, classification: classifyTask('email likho'), workspace: office });
  assert.equal(issues.length, 0);
});

test('data output computes budget maths from numbers in the task', () => {
  const out = generateOutput('Is mahine ka budget report banao: budget 80000, kharcha 52300', null, office);
  assert.equal(out.category, 'data');
  assert.match(out.text, /₹80,000/);
  assert.match(out.text, /₹52,300/);
  assert.match(out.text, /₹27,700/); // bachat
  assert.match(out.text, /65%/);     // istemal
});

test('presentation, code and design outputs are complete and pass QA', () => {
  for (const task of [
    'New product launch ki presentation ke slides banao',
    'Ek calculator website ka code banao',
    'Christmas sale poster design karo',
    'Team meeting ka agenda banao',
    'Job application letter likho',
    'Marketing research karo samjhao',
  ]) {
    const cls = classifyTask(task);
    const out = generateOutput(task, null, office);
    const { issues } = validateWork({ output: out.text, classification: cls, workspace: office });
    assert.equal(issues.length, 0, `${task} -> ${JSON.stringify(issues.map((i) => i.code))}`);
  }
});

test('no generator leaks school words into a virtual-office deliverable', () => {
  for (const task of ['email likho', 'report banao', 'plan banao', 'code banao', 'poster design karo', 'kuch batao']) {
    const out = generateOutput(task, null, office);
    assert.doesNotMatch(out.text, /school|student|teacher|fees|attendance/i, task);
  }
});

test('random task produces a non-empty team report mentioning the task', () => {
  const out = generateOutput('Kal office party ka plan soch ke batao', null, office);
  assert.match(out.text, /office party/i);
  assert.ok(out.text.length > 200);
});

test('extractTopic strips command words', () => {
  assert.match(extractTopic('Client ko project update wala email likho'), /Client ko project update/i);
  assert.ok(extractTopic('likho').length > 0);
});

// ------------------------------------------------------------- dialogue

test('agents talk to each other before starting: dialogue has manager, lead and supporters', () => {
  const cls = classifyTask('Client ko email likho');
  const lines = buildDialogue('Client ko email likho', cls);
  assert.ok(lines.length >= 4);
  assert.equal(lines[0].fromId, 'manager');
  assert.ok(lines.some((l) => l.fromId === 'writer'));
  for (const l of lines) {
    assert.notEqual(l.fromId, l.toId, 'agent must not talk to itself');
    assert.ok(AGENT_MAP[l.fromId] && AGENT_MAP[l.toId], 'both speakers are real agents');
  }
});

test('general task dialogue: nobody talks to themselves', () => {
  const cls = classifyTask('Kuch nayi soch ke batao');
  const lines = buildDialogue('Kuch nayi soch ke batao', cls);
  assert.ok(lines.length >= 3);
  for (const l of lines) assert.notEqual(l.fromId, l.toId);
});

// -------------------------------------------------------- QA check & fix

test('clean deliverable + clean workspace passes QA with no issues', () => {
  const out = generateOutput('Quarterly progress report banao', null, office);
  const { checks, issues } = validateWork({
    output: out.text, classification: classifyTask('report banao'), workspace: office,
  });
  assert.equal(issues.length, 0);
  assert.ok(checks.length >= 3);
  assert.ok(checks.every((c) => c.status === 'pass'));
});

test('QA detects realistic errors and assigns the right owner agent', () => {
  const dirty = `# Adhoora email\n\nTODO: baaki baad me.\n[Date yahan likho]\n\nKuch text hai yahan jo kaam ke baare me batata hai, aur thoda lamba hai taaki completeness pass ho jaye.` + ' aur jaankari '.repeat(10);
  const { issues } = validateWork({ output: dirty, classification: classifyTask('client ko email likho'), workspace: office });
  const codes = issues.map((i) => i.code);
  assert.ok(codes.includes('output-placeholders'));
  assert.ok(codes.includes('email-missing-subject'));
  assert.ok(codes.includes('email-missing-greeting'));
  assert.ok(codes.includes('email-missing-signature'));
  assert.equal(issues.find((i) => i.code === 'email-missing-subject').ownerId, 'writer');
});

test('QA detects broken code and missing presentation slides', () => {
  const codeOut = generateOutput('Ek app ka code banao', null, office);
  const broken = codeOut.text.slice(0, codeOut.text.lastIndexOf('}'));
  const v1 = validateWork({ output: broken, classification: classifyTask('code banao') });
  assert.ok(v1.issues.some((i) => i.code === 'code-unbalanced-braces' && i.ownerId === 'coder'));

  const pres = generateOutput('Product presentation slides banao', null, office);
  const noSlides = pres.text.replace(/^##\s+Slide\s+/gm, '## Hissa ');
  const v2 = validateWork({ output: noSlides, classification: classifyTask('presentation banao') });
  assert.ok(v2.issues.some((i) => i.code === 'presentation-missing-slides' && i.ownerId === 'designer'));
});

test('fixWork repairs a dirty deliverable and re-validation is clean', () => {
  const task = 'Client ko project update wala email likho';
  const cls = classifyTask(task);
  const dirty = `Adhoora email draft\nTODO: baaki baad me likhenge Lorem ipsum\n[Date yahan likho]\n\nKaam chal raha hai, update jald milega.`;
  const before = validateWork({ output: dirty, classification: cls, workspace: office });
  assert.ok(before.issues.length >= 3);
  const { text, appliedIssues, remainingIssues } = fixWork({
    output: dirty, classification: cls, workspace: office, task, issues: before.issues,
  });
  assert.equal(remainingIssues.length, 0, JSON.stringify(remainingIssues));
  assert.ok(appliedIssues.length >= 3);
  assert.match(text, /^Subject:/m);
  assert.match(text, /Namaste/);
  assert.doesNotMatch(text, /TODO|Lorem|\[/);
  assert.ok(text.length >= 200);
});

test('fixWork balances broken code braces', () => {
  const task = 'Calculator website ka code banao';
  const cls = classifyTask(task);
  const out = generateOutput(task, null, office);
  const broken = out.text.slice(0, out.text.lastIndexOf('}'));
  const before = validateWork({ output: broken, classification: cls });
  const { text, remainingIssues } = fixWork({ output: broken, classification: cls, task, issues: before.issues });
  assert.equal(remainingIssues.length, 0);
  assert.equal((text.match(/\{/g) || []).length, (text.match(/\}/g) || []).length);
});

test('workspace file errors (duplicate / empty) are detected and fixed', () => {
  const ws = {
    officeName: 'Mera Virtual Office',
    documents: [
      { id: '1', title: 'Report', text: 'content one' },
      { id: '2', title: 'report', text: 'content two' },
      { id: '3', title: '', text: '' },
    ],
  };
  const out = generateOutput('Monthly report banao', null, office);
  const { issues } = validateWork({ output: out.text, classification: classifyTask('report banao'), workspace: ws });
  const codes = issues.map((i) => i.code);
  assert.ok(codes.includes('files-duplicate-title'));
  assert.ok(codes.includes('files-empty-document'));

  const fixed = fixWork({ output: out.text, classification: classifyTask('report banao'), workspace: ws, issues });
  assert.equal(fixed.remainingIssues.length, 0);
  assert.equal(fixed.workspace.documents.length, 2);
  assert.match(fixed.workspace.documents[1].title, /\(2\)/);
});

test('demo error injection creates detectable errors without touching the original text', () => {
  const task = 'Team meeting ka agenda banao';
  const cls = classifyTask(task);
  const clean = generateOutput(task, null, office);
  const { text: dirty, injected } = injectDemoErrors(clean.text, cls, task);
  assert.ok(injected.length >= 2);
  assert.notEqual(dirty, clean.text);
  assert.match(clean.text, /^##\s+/m, 'original must stay clean');
  const { issues } = validateWork({ output: dirty, classification: cls, workspace: office });
  assert.ok(issues.length >= 2);
  const fixed = fixWork({ output: dirty, classification: cls, workspace: office, task, issues });
  assert.equal(fixed.remainingIssues.length, 0, JSON.stringify(fixed.remainingIssues));
});

test('demo injection works for email and code tasks too', () => {
  for (const task of ['Client ko email likho', 'Ek website ka code banao', 'Product presentation slides banao']) {
    const cls = classifyTask(task);
    const clean = generateOutput(task, null, office);
    const { text: dirty } = injectDemoErrors(clean.text, cls, task);
    const { issues } = validateWork({ output: dirty, classification: cls, workspace: office });
    assert.ok(issues.length >= 2, `${task} -> ${issues.map((i) => i.code)}`);
    const fixed = fixWork({ output: dirty, classification: cls, workspace: office, task, issues });
    assert.equal(fixed.remainingIssues.length, 0, `${task} -> ${JSON.stringify(fixed.remainingIssues)}`);
  }
});

test('error dialogue: QA alerts the owner, owner promises the fix, QA passes at the end', () => {
  const issues = [
    { code: 'output-placeholders', ownerId: 'writer', title: 'TODO bacha hai', fixLabel: 'TODO bhar diya' },
    { code: 'code-unbalanced-braces', ownerId: 'coder', title: 'Brackets band nahi hue', fixLabel: 'Brackets band kar diye' },
  ];
  const lines = buildErrorDialogue(issues);
  assert.equal(lines[0].fromId, 'qa');
  assert.equal(lines[0].toId, 'writer');
  assert.ok(lines.some((l) => l.fromId === 'coder' && l.toId === 'qa'));
  assert.match(lines.at(-1).text, /pass/);
  assert.equal(lines.at(-1).fromId, 'qa');
  assert.equal(lines.at(-1).toId, 'manager');
  assert.deepEqual(buildErrorDialogue([]), []);
});

test('fix appendix lists every applied fix', () => {
  const out = withFixAppendix('Report text', [
    { title: 'TODO bacha hai', fixLabel: 'TODO bhar diya' },
  ]);
  assert.match(out, /Errors Mile/);
  assert.match(out, /TODO bacha hai/);
  assert.equal(withFixAppendix('Report text', []), 'Report text');
});

test('supporters stand beside the lead desk, inside the floor', () => {
  const p1 = besideLead('data', 0);
  const p2 = besideLead('data', 1);
  assert.notDeepEqual(p1, p2);
  for (const p of [p1, p2]) assert.ok(p.x >= 6 && p.x <= 94 && p.y <= 94);
});

// -------------------------------------------------- error likho, team solve karegi

test('user ka likha error sahi specialist ko debug lead banata hai', () => {
  const a = classifyTask('Website me button click nahi ho raha, error solve karo');
  assert.equal(a.category, 'debug');
  assert.equal(a.leadId, 'coder');

  const b = classifyTask('Excel me #VALUE error aa raha hai, fix batao');
  assert.equal(b.category, 'debug');
  assert.equal(b.leadId, 'data');

  const c = classifyTask('Poster me text kat raha hai, design error fix karo');
  assert.equal(c.category, 'debug');
  assert.equal(c.leadId, 'designer');

  const d = classifyTask('Gaati ho gayi, email galat bande ko bhej diya — solve karo');
  assert.equal(d.category, 'debug');
  assert.equal(d.leadId, 'writer');

  const e = classifyTask('Printer nahi chal raha, problem solve karo');
  assert.equal(e.category, 'debug');
  assert.equal(e.leadId, 'qa');
  assert.equal(debugContext('website button click error'), 'code');
});

test('debug report me wajah, step-by-step fix aur bachav hota hai aur QA pass karta hai', () => {
  const task = 'Website me button click nahi ho raha, error solve karo';
  const out = generateOutput(task, null, office);
  assert.equal(out.category, 'debug');
  assert.match(out.text, /Sambhavit Wajahen/);
  assert.match(out.text, /Step-by-Step Fix/);
  assert.match(out.text, /Bachav/);
  const { issues } = validateWork({ output: out.text, classification: classifyTask(task), workspace: office });
  assert.equal(issues.length, 0, JSON.stringify(issues));
});

test('debug dialogue me agents aapas me wajah khojte hain, koi khud se nahi bolta', () => {
  const task = 'Website me button click nahi ho raha, error solve karo';
  const cls = classifyTask(task);
  const lines = buildDialogue(task, cls);
  assert.ok(lines.length >= 4);
  assert.equal(lines[0].fromId, 'coder');
  assert.ok(lines.some((l) => l.fromId === 'researcher'));
  for (const l of lines) assert.notEqual(l.fromId, l.toId);
});

test('error dialogue 3-tarfa hai: QA alert, owner madadgar se poochta hai, madadgar salah deta hai', () => {
  const issues = [
    { code: 'email-missing-subject', ownerId: 'writer', title: 'Email me Subject missing hai', fixLabel: 'Upar saaf Subject jod diya' },
  ];
  const lines = buildErrorDialogue(issues);
  assert.equal(lines[0].fromId, 'qa');
  assert.equal(lines[0].toId, 'writer');
  assert.ok(lines.some((l) => l.fromId === 'writer' && l.toId === 'researcher'), 'owner madadgar se poochta hai');
  assert.ok(lines.some((l) => l.fromId === 'researcher' && l.toId === 'writer'), 'madadgar salah deta hai');
  assert.ok(lines.some((l) => l.fromId === 'writer' && l.toId === 'qa'), 'owner QA ko fix pakka karta hai');
});

test('round 2 dialogue pehle round se alag escalation wala hota hai', () => {
  const issues = [
    { code: 'output-placeholders', ownerId: 'data', title: 'TODO bacha hai', fixLabel: 'TODO bhar diya' },
  ];
  const lines = buildErrorDialogue(issues, 2);
  assert.match(lines[0].text, /Round 2/);
  assert.match(lines.at(-1).text, /Round 2/);
  assert.match(lines.at(-1).text, /pass/);
});

test('XXX jaisi khaali jagah bhi pakdi aur fix hoti hai', () => {
  const task = 'Monthly report banao';
  const dirty = '# Report\n\nXXX yahan baaki hai\n\n' + 'Poora vistaar wala text hai yahan. '.repeat(8);
  const { issues } = validateWork({ output: dirty, classification: classifyTask(task) });
  assert.ok(issues.some((i) => i.code === 'output-placeholders'));
  const fixed = fixWork({ output: dirty, classification: classifyTask(task), task, issues });
  assert.equal(fixed.remainingIssues.length, 0, JSON.stringify(fixed.remainingIssues));
});
