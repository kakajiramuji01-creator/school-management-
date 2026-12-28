import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Btn, Card } from '../components/ui.jsx';
import {
  AGENTS, AGENT_MAP, MEETING_SPOTS, besideLead,
  classifyTask, buildPlan, generateOutput,
  buildDialogue, validateWork, fixWork, injectDemoErrors,
  buildErrorDialogue, withFixAppendix,
} from '../lib/agents.mjs';

// Mera Virtual Office — standalone page. Is office ka school data se
// koi lena-dena nahi hai: iski apni library hai (browser localStorage me).
const WORKSPACE_KEY = 'virtual-office:v1';

const EXAMPLE_TASKS = [
  '💻 Website me button click nahi ho raha, error solve karo',
  '📊 Excel me #VALUE error aa raha hai, fix batao',
  '🎨 Poster me text kat raha hai, design error fix karo',
  'Client ko project update wala email likho',
  'Is mahine ka budget report banao: budget 80000, kharcha 52300',
  'Team meeting ka agenda aur plan banao',
  'New product launch ki presentation ke slides banao',
  'Instagram post ke liye caption aur poster ka design banao',
  'Ek to-do app ke liye code aur plan do',
  'Job application letter likho',
  'Marketing research karo aur samjhao social media kaise kaam karta hai',
];

const PROJECT_TASKS = [
  { id: 'plan', agentId: 'manager', title: 'Project plan & team assign' },
  { id: 'research', agentId: 'researcher', title: 'Market research' },
  { id: 'docs', agentId: 'writer', title: 'Documents likhna' },
  { id: 'design', agentId: 'designer', title: 'App design' },
  { id: 'code', agentId: 'coder', title: 'Coding' },
  { id: 'qa', agentId: 'qa', title: 'QA check & fix' },
  { id: 'deliver', agentId: 'manager', title: 'Launch delivery' },
];

const STATUS_META = {
  idle: { label: 'Idle', dot: 'bg-slate-300', ring: 'ring-slate-200', cls: '' },
  thinking: { label: 'Soch raha hai…', dot: 'bg-amber-400', ring: 'ring-amber-300', cls: 'anim-bob-fast' },
  walking: { label: 'Chal raha hai 🚶', dot: 'bg-sky-400', ring: 'ring-sky-300', cls: 'anim-walk' },
  working: { label: 'Kaam kar raha hai ⌨️', dot: 'bg-emerald-500', ring: 'ring-emerald-300', cls: 'anim-bob-fast' },
  supporting: { label: 'Support kar raha hai 🤝', dot: 'bg-violet-500', ring: 'ring-violet-300', cls: 'anim-bob' },
  review: { label: 'Review kar raha hai 🔎', dot: 'bg-rose-500', ring: 'ring-rose-300', cls: 'anim-bob-fast' },
  talking: { label: 'Baat kar raha hai 🗣️', dot: 'bg-indigo-500', ring: 'ring-indigo-300', cls: 'anim-bob' },
  fixing: { label: 'Error fix kar raha hai 🛠️', dot: 'bg-red-500', ring: 'ring-red-300', cls: 'anim-bob-fast' },
  error: { label: 'Error mila! 🐛', dot: 'bg-red-500', ring: 'ring-red-400', cls: 'anim-bob-fast' },
  done: { label: 'Ho gaya ✅', dot: 'bg-emerald-600', ring: 'ring-emerald-400', cls: 'anim-bob' },
};

const STEP_ICON = { pending: '⚪', active: '🔄', done: '✅' };

const makeId = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const todayStrLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function initialAgents() {
  const map = {};
  AGENTS.forEach((a) => {
    map[a.id] = { status: 'idle', x: a.home.x, y: a.home.y, bubble: '' };
  });
  return map;
}

function loadWorkspace() {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      return {
        officeName: parsed.officeName || 'Mera Virtual Office',
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      };
    }
  } catch { /* start fresh */ }
  return { officeName: 'Mera Virtual Office', documents: [] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function AgentOffice() {
  const [workspace, setWorkspace] = useState(loadWorkspace);
  const workspaceRef = useRef(workspace);
  const [taskInput, setTaskInput] = useState('');
  const [running, setRunning] = useState(false);
  const [agents, setAgents] = useState(initialAgents);
  const [feed, setFeed] = useState([
    {
      id: 'welcome', agentId: 'manager', toId: null,
      text: 'Namaste Boss! 🙏 Ye aapka apna Virtual Office hai. Neeche koi bhi office kaam likho — team pehle aapas me baat karke plan pakka karegi, phir lead agent kaam karega aur baaki support karenge. Kaam ke baad QA har cheez check karega; galti milegi to agent aapas me baat karke khud fix kar dega — aur chaaho to apna error seedha likh do, team wajah khojkar fix bata degi! 🛠️ Final file aapki office library me save ho jayegi.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [steps, setSteps] = useState([]);
  const [activeStep, setActiveStep] = useState(-1);
  const [output, setOutput] = useState('');
  const [fullOutput, setFullOutput] = useState('');
  const [resultMeta, setResultMeta] = useState(null);
  const [savedDocId, setSavedDocId] = useState(null);
  const [whiteboard, setWhiteboard] = useState('Task do — plan yahan banega 📋');
  const [copied, setCopied] = useState(false);
  const [celebrate, setCelebrate] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [checks, setChecks] = useState([]);
  const [debugRound, setDebugRound] = useState(0);
  const [project, setProject] = useState(null);

  const runToken = useRef(0);
  const streamTimer = useRef(null);
  const feedEndRef = useRef(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [feed.length]);

  useEffect(() => () => {
    runToken.current += 1;
    if (streamTimer.current) clearInterval(streamTimer.current);
  }, []);

  // Visuals turant dikhein: office pehli baar khulte hi demo task khud chal jata hai.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        if (sessionStorage.getItem('vo-autodemo') === '1') return;
        sessionStorage.setItem('vo-autodemo', '1');
      } catch { /* ignore */ }
      setTaskInput('Nexora app launch project — poori team kaam karegi');
      document.getElementById('office-floor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      runProject();
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateWorkspace = (next) => {
    workspaceRef.current = next;
    setWorkspace(next);
    try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const preview = useMemo(() => {
    const t = taskInput.trim();
    return t.length >= 3 ? classifyTask(t) : null;
  }, [taskInput]);

  const doneCounts = useMemo(() => {
    const counts = {};
    workspace.documents.forEach((h) => {
      [h.leadId, ...(h.supporterIds || [])].forEach((id) => {
        counts[id] = (counts[id] || 0) + 1;
      });
    });
    return counts;
  }, [workspace.documents]);

  const setAgent = (id, patch) => {
    setAgents((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const sendHome = (id, status = 'idle') => {
    const home = AGENT_MAP[id].home;
    setAgents((prev) => ({
      ...prev,
      [id]: {
        ...prev[id], x: home.x, y: home.y, status,
        bubble: status === 'idle' ? '' : prev[id].bubble,
      },
    }));
  };

  const addFeed = (agentId, text, toId = null) => {
    setFeed((prev) => [...prev.slice(-60), {
      id: makeId('msg'),
      agentId, toId, text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }]);
  };

  const wait = async (ms, token) => {
    let elapsed = 0;
    while (elapsed < ms) {
      if (runToken.current !== token) throw new Error('aborted');
      await sleep(90);
      elapsed += 90;
    }
    if (runToken.current !== token) throw new Error('aborted');
  };

  // Agents gather at the meeting table and talk to each other, line by line.
  const playDialogue = async (lines, token) => {
    const spots = new Map([['manager', MEETING_SPOTS.manager]]);
    const extraSpots = [MEETING_SPOTS.supporter1, MEETING_SPOTS.supporter2, MEETING_SPOTS.lead];
    const spotFor = (id) => {
      if (!spots.has(id)) spots.set(id, extraSpots[(spots.size - 1) % extraSpots.length] || MEETING_SPOTS.lead);
      return spots.get(id);
    };
    const participants = new Set();
    for (const line of lines || []) {
      const speaker = AGENT_MAP[line.fromId];
      if (!speaker) continue;
      participants.add(line.fromId);
      if (line.toId) participants.add(line.toId);
      const spot = spotFor(line.fromId);
      setAgent(line.fromId, { status: 'walking', x: spot.x, y: spot.y, bubble: '' });
      await wait(600, token);
      setAgent(line.fromId, {
        status: 'talking',
        bubble: line.text.length > 62 ? `${line.text.slice(0, 62)}…` : line.text,
      });
      if (line.toId && AGENT_MAP[line.toId]) {
        const tSpot = spotFor(line.toId);
        setAgent(line.toId, { status: 'supporting', x: tSpot.x, y: tSpot.y, bubble: '👂 Sun raha hai…' });
      }
      addFeed(line.fromId, line.text, line.toId || null);
      await wait(line.text.length > 90 ? 1550 : 1200, token);
      setAgent(line.fromId, { status: 'talking', bubble: '' });
    }
    participants.forEach((id) => sendHome(id, 'idle'));
  };

  const streamOutput = (full, token) => new Promise((resolve) => {
    let i = 0;
    streamTimer.current = setInterval(() => {
      if (runToken.current !== token) {
        clearInterval(streamTimer.current);
        resolve(false);
        return;
      }
      i = Math.min(full.length, i + 16);
      setOutput(full.slice(0, i));
      if (i >= full.length) {
        clearInterval(streamTimer.current);
        resolve(true);
      }
    }, 24);
  });

  const stopTask = () => {
    runToken.current += 1;
    if (streamTimer.current) clearInterval(streamTimer.current);
    setRunning(false);
    setActiveStep(-1);
    setSteps((prev) => prev.map((s) => ({ ...s, state: 'pending' })));
    setAgents(initialAgents());
    setChecks([]);
    setDebugRound(0);
    setProject((prev) => (prev ? { ...prev, progress: 0, tasks: prev.tasks.map((t) => ({ ...t, state: 'pending' })) } : prev));
    addFeed('manager', 'Task roka gaya. 🛑 Koi naya task do, team phir ready hai!');
  };

  const saveDocument = (result, cls, task, errorsFixed, useDemo) => {
    const base = workspaceRef.current;
    const taken = new Set(base.documents.map((d) => String(d.title || '').toLowerCase()));
    let title = result.title || cls.label;
    if (taken.has(title.toLowerCase())) {
      let n = 2;
      while (taken.has(`${title} (${n})`.toLowerCase())) n += 1;
      title = `${title} (${n})`;
    }
    const doc = {
      id: makeId('doc'), title, text: result.text,
      category: cls.category, label: cls.label,
      leadId: cls.leadId, supporterIds: cls.supporterIds,
      errorsFixed: errorsFixed.length, demo: useDemo,
      at: new Date().toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
    };
    updateWorkspace({
      officeName: base.officeName,
      documents: [doc, ...base.documents].slice(0, 40),
    });
    setSavedDocId(doc.id);
    return doc;
  };

  const runTask = async (rawTask) => {
    const task = String(rawTask || '').trim();
    if (!task) {
      addFeed('manager', 'Boss, pehle task likho to sahi! 😊 Upar wale example par click bhi kar sakte ho.');
      return;
    }

    const token = ++runToken.current;
    if (streamTimer.current) clearInterval(streamTimer.current);
    const cls = classifyTask(task);
    const plan = buildPlan(task, cls);
    const useDemo = demoMode;
    const wsSnapshot = workspaceRef.current;
    let result;
    let genError = null;
    try {
      result = generateOutput(task, cls, wsSnapshot);
    } catch (e) {
      genError = e;
      result = generateOutput(task, cls, { officeName: wsSnapshot.officeName });
    }
    let demoInjected = [];
    if (useDemo) {
      const injected = injectDemoErrors(result.text, cls, task);
      result = { ...result, text: injected.text };
      demoInjected = injected.injected;
    }
    let errorsFixed = [];
    let checkedWorkspace = wsSnapshot;
    const lead = AGENT_MAP[cls.leadId];
    const supNames = cls.supporterIds.map((id) => AGENT_MAP[id].name).join(' + ');

    setRunning(true);
    setOutput('');
    setFullOutput(result.text);
    setResultMeta({ ...result, task, demo: useDemo, errorsFixed: 0 });
    setSavedDocId(null);
    setCopied(false);
    setChecks([]);
    setDebugRound(0);
    setProject(null);
    setWhiteboard(task.length > 46 ? `${task.slice(0, 46)}…` : task);
    setSteps(plan.map((s) => ({ ...s, state: 'pending' })));
    setActiveStep(0);
    setAgents(initialAgents());

    addFeed('you', task);
    addFeed('manager', `Task mila! 📥 Ye "${cls.label}" ka kaam hai. Lead agent ${lead.name} (${lead.role}) hoga, support karenge: ${supNames}.`);
    if (useDemo) {
      addFeed('manager', `🐛 Demo Error Test ON hai — maine ${demoInjected.length} galtiyan is kaam ki copy me daal di hain. Dekho QA pakadta hai ya nahi, aur team fix karti hai ya nahi! (Aapki library safe hai — galti wali copy library me nahi jayegi.)`);
    }
    if (genError) {
      addFeed('qa', `⚠️ Kaam banate hue error aaya: ${genError.message}. Ghabrao mat — maine fallback report banwa diya hai, aage main dhyaan se check karunga.`, 'manager');
    }

    try {
      // Step 1: manager plans at the meeting table
      setAgent('manager', {
        status: 'thinking', x: MEETING_SPOTS.manager.x, y: MEETING_SPOTS.manager.y,
        bubble: 'Plan bana raha hoon… 📋',
      });
      addFeed('manager', 'Main team ko meeting table par bulata hoon aur kaam baantta hoon…');
      await wait(1100, token);
      setSteps((prev) => prev.map((s, i) => (i === 0 ? { ...s, state: 'done' } : s)));
      setAgent('manager', { status: 'working', bubble: 'Team ready hai! 💪' });

      // Team aapas me baat karke plan pakka karti hai (meeting table par)
      addFeed('manager', 'Ab team aapas me baat karke plan pakka karegi — kaun kya karega, koi doubt ho to abhi pooch lo… 🗣️', null);
      await playDialogue(buildDialogue(task, cls), token);

      // Steps 2..5: support -> lead -> support -> QA (check + fix)
      for (let i = 1; i < plan.length - 1; i += 1) {
        const step = plan[i];
        const agent = AGENT_MAP[step.agentId];
        setActiveStep(i);
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, state: 'active' } : s)));

        let extraWait = step.kind === 'work' ? 1700 : 1300;
        if (step.kind === 'support') {
          const slot = cls.supporterIds.indexOf(step.agentId);
          const spot = besideLead(cls.leadId, slot < 0 ? 0 : slot);
          setAgent(step.agentId, { status: 'walking', x: spot.x, y: spot.y, bubble: 'Main aa gaya, support karta hoon! 🤝' });
          addFeed(step.agentId, `${agent.line} Lead ${lead.name} ke desk par ja raha hoon support karne…`);
          await wait(800, token);
          setAgent(step.agentId, { status: 'supporting', bubble: step.title });
        } else if (step.kind === 'review') {
          extraWait = 600;
          const leadHome = AGENT_MAP[cls.leadId].home;
          setAgent('qa', { status: 'walking', x: leadHome.x, y: Math.max(8, leadHome.y - 11), bubble: 'Review karne aaya hoon 🔎' });
          addFeed('qa', 'Kaam submit ho gaya hai. Ab main poora QA check chalata hoon — format, adhoora hissa, TODO, aur library ki files sab verify karunga. 🔎');
          await wait(900, token);
          setAgent('qa', { status: 'review', bubble: 'Check kar raha hoon…' });

          // Multi-round debug: QA check → team baat (3-tarfa) → fix → dobara check.
          // Errors baaki rahein to dusra/teesra round khud chalega.
          const firstCheck = validateWork({ output: result.text, classification: cls, workspace: checkedWorkspace, task });
          setChecks(firstCheck.checks);
          let remainingIssues = firstCheck.issues;
          let currentText = result.text;
          let attempts = 0;
          let lastPassLine = null;
          const cumulativeFixed = [];
          const fixedSeen = new Set();

          while (remainingIssues.length && attempts < 3) {
            attempts += 1;
            setDebugRound(attempts);
            const owners = [...new Set(remainingIssues.map((x) => x.ownerId))];
            owners.forEach((id) => setAgent(id, { status: 'error', bubble: '🐛 Error! Fix karna hoga…' }));
            setAgent('qa', { status: 'error', bubble: `🐛 Round ${attempts}: ${remainingIssues.length} error` });
            addFeed('qa', attempts > 1
              ? `🔁 Round ${attempts} shuru — pichhle round ke baad bhi ${remainingIssues.length} error baaki hai. Team phir aapas me baat karke fix karegi.`
              : `⚠️ Ruko! Check me ${remainingIssues.length} error mile hain. Main unke owners ko bulata hoon — team aapas me baat karke fix karegi.`, 'manager');

            const errDialogue = buildErrorDialogue(remainingIssues, attempts);
            await playDialogue(errDialogue.slice(0, -1), token);

            owners.forEach((id) => setAgent(id, { status: 'fixing', bubble: '🛠️ Fix laga raha hoon…' }));
            addFeed('manager', `🛠️ Round ${attempts}: fix lag raha hai…`, null);
            await wait(1000, token);

            const fixed = fixWork({
              output: currentText, classification: cls, workspace: checkedWorkspace, task, issues: remainingIssues,
            });
            checkedWorkspace = fixed.workspace || checkedWorkspace;
            if (fixed.workspace) updateWorkspace(fixed.workspace);
            fixed.appliedIssues.forEach((issue) => {
              const key = `${issue.code}|${issue.title}`;
              if (!fixedSeen.has(key)) { fixedSeen.add(key); cumulativeFixed.push(issue); }
            });
            currentText = fixed.text;
            owners.forEach((id) => setAgent(id, { status: 'done', bubble: '🛠️ Fix ho gaya!' }));

            const recheck = validateWork({ output: currentText, classification: cls, workspace: checkedWorkspace, task });
            setChecks(recheck.checks);
            remainingIssues = recheck.issues;
            lastPassLine = errDialogue[errDialogue.length - 1];
            if (remainingIssues.length) {
              addFeed('manager', `🔁 Round ${attempts} ke baad bhi ${remainingIssues.length} error baaki hai — team ek aur round baatcheet karke fix karegi…`, 'qa');
              await wait(800, token);
            }
          }

          if (attempts > 0) {
            errorsFixed = cumulativeFixed;
            result = {
              ...result,
              text: withFixAppendix(currentText, errorsFixed),
            };
            setFullOutput(result.text);
            setResultMeta({ ...result, task, demo: useDemo, errorsFixed: errorsFixed.length });
            const finalCheck = validateWork({ output: result.text, classification: cls, workspace: checkedWorkspace, task });
            setChecks(finalCheck.checks);
            if (!finalCheck.issues.length && lastPassLine) {
              setAgent('qa', { status: 'review', bubble: 'Dobara check kar raha hoon…' });
              addFeed(lastPassLine.fromId, lastPassLine.text, lastPassLine.toId);
              await wait(1000, token);
              setAgent('qa', { status: 'done', bubble: 'Sab pass ✅' });
            } else {
              setAgent('qa', { status: 'error', bubble: '⚠️ Manual dhyaan chahiye' });
              addFeed('qa', `⚠️ ${finalCheck.issues.length} error ${attempts} rounds ke baad bhi baaki hai — maine report me saaf likh diya hai, isme manual dhyaan chahiye hoga. Jhoota pass nahi bolunga.`, 'manager');
            }
          } else {
            setAgent('qa', { status: 'done', bubble: 'Koi error nahi! ✅' });
            addFeed('qa', 'Maine saari checks ki — koi error nahi mila! ✅ Kaam bilkul sahi aur poora hai.');
            await wait(900, token);
          }
        } else {
          setAgent(step.agentId, { status: 'working', bubble: step.title });
          addFeed(step.agentId, `Main lead hoon, asal kaam shuru karta hoon: ${step.title}. ${supNames} mere saath hain.`);
          if (useDemo && demoInjected.length) {
            await wait(700, token);
            await playDialogue([
              { fromId: step.agentId, toId: 'qa', text: `⚠️ Kaam ke beech dikkat aayi: ${demoInjected[0].title}. Tum dekhoge?` },
              { fromId: 'qa', toId: step.agentId, text: 'Bilkul — tum kaam aage badhao. Submit hote hi main QA me pakka check karke fix karwaunga.' },
            ], token);
            setAgent(step.agentId, { status: 'working', bubble: step.title });
            addFeed('manager', 'Team ne kaam ke beech hi dikkat pakad li — QA se huddle ho gaya, aage QA me fix pakka hoga. 💪', null);
          }
        }

        await wait(extraWait, token);
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, state: 'done' } : s)));
        setAgent(step.agentId, { status: 'done', bubble: 'Ho gaya! ✅' });
      }

      // Final: manager delivers in the centre, output streams in
      const last = plan.length - 1;
      setActiveStep(last);
      setSteps((prev) => prev.map((s, idx) => (idx === last ? { ...s, state: 'active' } : s)));
      setAgent('manager', {
        status: 'working', x: MEETING_SPOTS.center.x, y: MEETING_SPOTS.center.y,
        bubble: 'Report ready hai! 🎉',
      });
      addFeed('manager', 'Team ka kaam taiyaar hai! 🎉 Final kaam aapke saamne pesh kar raha hoon…');
      setCelebrate((c) => c + 1);
      await wait(700, token);

      const streamed = await streamOutput(result.text, token);
      if (!streamed) throw new Error('aborted');

      setSteps((prev) => prev.map((s, idx) => (idx === last ? { ...s, state: 'done' } : s)));
      setActiveStep(-1);

      // Final (fix ke baad wala saaf) kaam office library me save karo
      const doc = saveDocument(result, cls, task, errorsFixed, useDemo);
      addFeed('ops', `📁 File save ho gayi: "${doc.title}" — office library me mil jayegi.`, 'manager');
      addFeed('manager', errorsFixed.length
        ? `Kaam poora! ✅ Beech me ${errorsFixed.length} error mile the — team ne aapas me baat karke sab fix kar diye, QA ne dobara check karke pass kiya. Saaf file library me save hai!`
        : 'Kaam poora! ✅ Report neeche hai aur file library me save hai — copy, download kar sakte ho. Naya task do to team phir kaam karegi!');

      await wait(1200, token);
      AGENTS.forEach((a) => sendHome(a.id, 'done'));
      await wait(1400, token);
      setAgents(initialAgents());
    } catch (e) {
      if (e.message !== 'aborted') throw e;
      return;
    } finally {
      if (runToken.current === token) setRunning(false);
    }
  };

  // 🏗️ Project Mode: poori team ek project par sequence me kaam karti hai —
  // har agent apna hissa karke agle agent ko desk par chal kar hand-off deta hai.
  const runProject = async () => {
    const token = ++runToken.current;
    if (streamTimer.current) clearInterval(streamTimer.current);
    const projectName = 'Nexora App Launch';
    const total = PROJECT_TASKS.length;
    setRunning(true);
    setOutput('');
    setFullOutput('');
    setResultMeta(null);
    setSavedDocId(null);
    setChecks([]);
    setDebugRound(0);
    setWhiteboard(`${projectName} 🚀`);
    setAgents(initialAgents());
    setSteps(PROJECT_TASKS.map((t) => ({
      id: t.id, agentId: t.agentId, kind: 'work', title: t.title,
      detail: `${AGENT_MAP[t.agentId].name} is kadam par kaam karega.`, state: 'pending',
    })));
    setProject({
      name: projectName, progress: 0,
      tasks: PROJECT_TASKS.map((t) => ({ ...t, state: 'pending' })),
    });
    addFeed('manager', `🏗️ Naya project: ${projectName}! Poori team lag gayi hai — har agent apna hissa karega aur agle ko hand-off karega. Upar board par progress dekho!`);

    const markActive = (idx) => setProject((prev) => (prev ? {
      ...prev, progress: Math.round((idx / total) * 100),
      tasks: prev.tasks.map((t, ti) => (ti === idx ? { ...t, state: 'active' } : t)),
    } : prev));
    const markDone = (idx) => setProject((prev) => (prev ? {
      ...prev, progress: Math.round(((idx + 1) / total) * 100),
      tasks: prev.tasks.map((t, ti) => (ti === idx ? { ...t, state: 'done' } : t)),
    } : prev));
    const markStep = (idx, state) => setSteps((prev) => prev.map((s2, si) => (si === idx ? { ...s2, state } : s2)));
    const handoff = async (fromId, toId, text) => {
      const spot = besideLead(toId, 0);
      setAgent(fromId, { status: 'walking', x: spot.x, y: spot.y, bubble: text.length > 62 ? `${text.slice(0, 62)}…` : text });
      setAgent(toId, { status: 'supporting', bubble: '👂 Sun raha hai…' });
      addFeed(fromId, text, toId);
      await wait(1400, token);
      setAgent(fromId, { status: 'done', bubble: 'Ho gaya! ✅' });
      sendHome(fromId, 'done');
      setAgent(toId, { status: 'working', bubble: 'Samajh gaya! 💪' });
    };

    let errorsFixed = [];
    try {
      // 1) Manager plan — team ko meeting table par assign
      markActive(0); markStep(0, 'active');
      await playDialogue([
        { fromId: 'manager', toId: 'researcher', text: 'Meera, pehle Nexora ke users ki research karo — market kya chahta hai?' },
        { fromId: 'researcher', toId: 'manager', text: 'Ho jayega Boss, main abhi research desk par jaati hoon.' },
        { fromId: 'manager', toId: 'qa', text: 'Inspector, aakhir me har cheez tum check karoge — aur beech me galti dikhe to turant baat karenge.' },
      ], token);
      markDone(0); markStep(0, 'done');
      setAgent('manager', { status: 'done', bubble: 'Plan ready! ✅' });

      // 2) Research → Manager hand-off
      markActive(1); markStep(1, 'active');
      setAgent('researcher', { status: 'working', bubble: 'Research kar rahi hoon 🔍' });
      addFeed('researcher', 'Main Nexora ke users aur market ki research kar rahi hoon…');
      await wait(1800, token);
      await handoff('researcher', 'manager', 'Boss, research report ready hai! 📄 Users ko chahiye: tez, saaf aur aasan app.');
      markDone(1); markStep(1, 'done');

      // 3) Documents → Designer hand-off
      markActive(2); markStep(2, 'active');
      setAgent('writer', { status: 'working', bubble: 'Documents likh raha hoon ✍️' });
      addFeed('writer', 'Research padh liya — ab Nexora ke documents likhta hoon…');
      await wait(1800, token);
      await handoff('writer', 'designer', 'Sana, copy ready hai! 🎨 Isi par sundar design lagao.');
      markDone(2); markStep(2, 'done');

      // 4) Design → Coder hand-off
      markActive(3); markStep(3, 'active');
      setAgent('designer', { status: 'working', bubble: 'Design bana rahi hoon 🎨' });
      addFeed('designer', 'Copy mil gayi — main Nexora ka design banati hoon…');
      await wait(1800, token);
      await handoff('designer', 'coder', 'Dev, design ready hai! 💻 Ab coding tumhari.');
      markDone(3); markStep(3, 'done');

      // 5) Coding → QA hand-off
      markActive(4); markStep(4, 'active');
      setAgent('coder', { status: 'working', bubble: 'Code likh raha hoon ⌨️' });
      addFeed('coder', 'Design dekh liya — coding shuru karta hoon…');
      await wait(1800, token);
      await handoff('coder', 'qa', 'Inspector, code ready hai — check karo 🔎');
      markDone(4); markStep(4, 'done');

      // 6) QA check — asal validation, galti milegi to team baat karke fix karegi
      markActive(5); markStep(5, 'active');
      setDebugRound(1);
      const coderHome = AGENT_MAP.coder.home;
      setAgent('qa', { status: 'walking', x: coderHome.x, y: Math.max(8, coderHome.y - 11), bubble: 'Review karne aaya hoon 🔎' });
      addFeed('qa', 'Code aur documents submit ho gaye. Main QA check chalata hoon… 🔎', 'coder');
      await wait(900, token);
      const draftCls = { category: 'document', label: 'Document', leadId: 'writer', supporterIds: ['researcher', 'ops'] };
      const draft = '# Nexora Project Docs\n\n## Khaka\n' + 'Team ne Nexora ke documents ka khaka taiyaar kiya hai aur har hisse ko saaf rakha hai. '.repeat(6) + '\nTODO: baaki hissa baad me likhenge.\n[Date yahan likho]';
      let wsNow = workspaceRef.current;
      const validation = validateWork({ output: draft, classification: draftCls, workspace: wsNow, task: 'Nexora documents' });
      setChecks(validation.checks);
      let finalDocs = draft;
      if (validation.issues.length) {
        const owners = [...new Set(validation.issues.map((x) => x.ownerId))];
        owners.forEach((id) => setAgent(id, { status: 'error', bubble: '🐛 Error! Fix karna hoga…' }));
        setAgent('qa', { status: 'error', bubble: `🐛 ${validation.issues.length} error mila!` });
        const errDialogue = buildErrorDialogue(validation.issues, 1);
        await playDialogue(errDialogue.slice(0, -1), token);
        owners.forEach((id) => setAgent(id, { status: 'fixing', bubble: '🛠️ Fix laga raha hoon…' }));
        addFeed('manager', '🛠️ QA ne galti pakdi — team fix laga rahi hai…', null);
        await wait(1000, token);
        const fixed = fixWork({ output: draft, classification: draftCls, workspace: wsNow, task: 'Nexora documents', issues: validation.issues });
        if (fixed.workspace) { wsNow = fixed.workspace; updateWorkspace(fixed.workspace); }
        errorsFixed = fixed.appliedIssues;
        finalDocs = fixed.text;
        owners.forEach((id) => setAgent(id, { status: 'done', bubble: '🛠️ Fix ho gaya!' }));
        const recheck = validateWork({ output: finalDocs, classification: draftCls, workspace: wsNow, task: 'Nexora documents' });
        setChecks(recheck.checks);
        const lastLine = errDialogue[errDialogue.length - 1];
        setAgent('qa', { status: 'review', bubble: 'Dobara check kar raha hoon…' });
        addFeed(lastLine.fromId, lastLine.text, lastLine.toId);
        await wait(1000, token);
      } else {
        addFeed('qa', 'Koi error nahi mila! ✅ Sab pass hai.');
        await wait(700, token);
      }
      setAgent('qa', { status: 'done', bubble: 'Sab pass ✅' });
      markDone(5); markStep(5, 'done');

      // 7) Manager delivery — centre me, report stream + library save
      markActive(6); markStep(6, 'active');
      setAgent('manager', { status: 'working', x: MEETING_SPOTS.center.x, y: MEETING_SPOTS.center.y, bubble: 'Nexora ready hai! 🚀' });
      addFeed('manager', '🎉 Nexora App taiyaar hai! Poori team ne milkar banaya — project report pesh kar raha hoon…');
      setCelebrate((c) => c + 1);
      await wait(800, token);
      const doneList = PROJECT_TASKS.slice(0, 6).map((t, i) => `${i + 1}. ✅ ${t.title} — ${AGENT_MAP[t.agentId].name}`).join('\n');
      const reportText = `# ${projectName} — Project Report\nOffice: ${workspaceRef.current.officeName} | Date: ${todayStrLocal()}\n\n## Poora Hua Kaam\n${doneList}\n\n## QA Check ke Baad ke Documents\n${withFixAppendix(finalDocs, errorsFixed)}\n\n## Aakhiri Baat\nPoori team ne aapas me baat karke, ek-dusre ko hand-off karke ye project poora kiya. Galtiyan mili to team ne khud fix kiin.\n`;
      setFullOutput(reportText);
      setResultMeta({ title: `${projectName} Report`, text: reportText, category: 'project', label: 'Project', demo: false, errorsFixed: errorsFixed.length, task: `${projectName} project` });
      const streamed = await streamOutput(reportText, token);
      if (!streamed) throw new Error('aborted');
      markDone(6);
      setSteps((prev) => prev.map((s2) => ({ ...s2, state: 'done' })));
      const doc = saveDocument(
        { title: `${projectName} Report`, text: reportText },
        { category: 'project', label: 'Project', leadId: 'manager', supporterIds: ['researcher', 'writer', 'designer', 'coder', 'qa'] },
        projectName, errorsFixed, false,
      );
      addFeed('ops', `📁 Project file save ho gayi: "${doc.title}" — library me mil jayegi.`, 'manager');
      addFeed('manager', `🏆 Project complete! ${errorsFixed.length ? `${errorsFixed.length} error mile the, team ne baat karke fix kar diye. ` : ''}Nexora taiyaar hai Boss! 🚀`);
      await wait(1200, token);
      AGENTS.forEach((a) => sendHome(a.id, 'done'));
      await wait(1500, token);
      setAgents(initialAgents());
    } catch (e) {
      if (e.message !== 'aborted') throw e;
      return;
    } finally {
      if (runToken.current === token) setRunning(false);
    }
  };

  const playDemo = () => {
    setTaskInput('Nexora app launch project — poori team kaam karegi');
    document.getElementById('office-floor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    runProject();
  };

  const loadDocument = (doc) => {
    if (running) return;
    runToken.current += 1;
    setTaskInput(doc.task || '');
    setFullOutput(doc.text);
    setOutput(doc.text);
    setResultMeta({
      title: doc.title, text: doc.text, category: doc.category, label: doc.label,
      demo: !!doc.demo, errorsFixed: doc.errorsFixed || 0,
    });
    setSavedDocId(doc.id);
    setChecks([]);
    setDebugRound(0);
    setWhiteboard(doc.title.length > 46 ? `${doc.title.slice(0, 46)}…` : doc.title);
    setSteps(buildPlan(doc.title, classifyTask(doc.title)).map((s) => ({ ...s, state: 'done' })));
    addFeed('manager', `Library se file khol di: "${doc.title}" — neeche dekho. Dobara chalana ho to "Team Ko Kaam Do" dabao.`);
  };

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(fullOutput || output);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const downloadOutput = () => {
    const blob = new Blob([fullOutput || output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `virtual-office-${todayStrLocal()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-100">
      {/* ---------- Standalone office top bar ---------- */}
      <header className="sticky top-0 z-30 border-b border-slate-700 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-3 px-4 py-3 md:px-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500 text-xl" aria-hidden>🏢</span>
          <div className="min-w-0">
            <label className="sr-only" htmlFor="office-name">Office ka naam</label>
            <input
              id="office-name"
              value={workspace.officeName}
              onChange={(e) => updateWorkspace({ ...workspaceRef.current, officeName: e.target.value })}
              className="w-52 max-w-[52vw] truncate rounded-md bg-transparent px-1 text-base font-bold text-white outline-none transition hover:bg-white/10 focus:bg-white/10"
              title="Apne office ka naam yahan likho"
            />
            <p className="px-1 text-[11px] text-slate-400">Mera Virtual Office · aapka apna office, agents ke saath</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-200 sm:inline">
              📁 Library: {workspace.documents.length} files
            </span>
            <Link to="/" className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white">
              🏫 School App →
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-5 md:px-6 md:py-6">
        <div className="mb-5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">🏢 {workspace.officeName || 'Mera Virtual Office'}</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Task do — agents aapas me baat karke kaam karenge, galti milegi to khud fix karke dobara check karenge. File library me save hogi.
          </p>
        </div>

        {/* ---------- Office floor + live feed ---------- */}
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="p-3 md:p-4 xl:col-span-2">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">🏢 Office Floor — Live</h2>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${running ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                <span className={`h-2 w-2 rounded-full ${running ? 'animate-pulse bg-emerald-500' : 'bg-slate-300'}`} />
                {running ? 'Team office me kaam kar rahi hai' : 'Office khamosh hai — task ka intezaar hai'}
              </span>
              <div className="ml-auto flex gap-1.5">
                {running ? (
                  <Btn variant="danger" onClick={stopTask}>🛑 Roko</Btn>
                ) : (
                  <Btn onClick={runProject} style={{ backgroundColor: '#7c3aed', color: '#fff' }} className="animate-pulse">🏗️ Nexora Project Chalao</Btn>
                )}
              </div>
            </div>

            {project && (
              <div className="feed-in mb-3 rounded-xl bg-slate-900 px-3 py-3 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold">🏗️ Project: {project.name}</p>
                  <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[11px] font-bold">{project.progress}% complete</span>
                  {running && <span className="text-xs text-emerald-300">poori team kaam kar rahi hai…</span>}
                  {!running && project.progress === 100 && <span className="text-xs font-semibold text-emerald-300">ho gaya! 🎉</span>}
                </div>
                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-emerald-400 transition-all duration-700" style={{ width: `${project.progress}%` }} />
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {project.tasks.map((t) => {
                    const a = AGENT_MAP[t.agentId];
                    return (
                      <span key={t.id} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${t.state === 'done' ? 'bg-emerald-500/90 text-white' : t.state === 'active' ? 'animate-pulse bg-amber-400 text-slate-900' : 'bg-white/10 text-slate-300'}`}>
                        {t.state === 'done' ? '✅' : t.state === 'active' ? '🔄' : '⚪'} {a?.avatar} {t.title}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              id="office-floor"
              className="relative h-[430px] select-none overflow-hidden rounded-2xl border border-amber-900/20 sm:h-[470px]"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(180deg,#dbeafe 0%,#fef3c7 17%,#a16207 17.5%,#854d0e 100%)',
                backgroundSize: '100% 56px, 56px 56px, 100% 100%',
              }}
              aria-label="Animated virtual office floor"
            >
              <div className="absolute left-[3%] top-[2%] hidden gap-1.5 sm:flex" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="block h-12 w-10 rounded-md border-2 border-white/80 bg-sky-200/80 shadow-inner" />
                ))}
              </div>
              <span className="absolute right-[3%] top-[2%] hidden text-2xl sm:block" aria-hidden>🕰️</span>

              <div className="absolute left-1/2 top-[1.5%] w-[52%] max-w-[380px] -translate-x-1/2 rounded-lg border-4 border-amber-800 bg-white/95 px-3 py-2 shadow md:w-[44%]">
                <p className="text-center text-[10px] font-bold uppercase tracking-wide text-rose-500">📋 Whiteboard</p>
                <p className="truncate text-center text-xs font-medium text-slate-700" title={whiteboard}>{whiteboard}</p>
              </div>

              <div className="absolute left-1/2 top-[12%] w-[30%] -translate-x-1/2 rounded-[28px] border border-amber-900/30 bg-amber-800/90 px-2 py-2 text-center shadow-lg">
                <span className="text-sm" aria-hidden>☕ 📄 🍪 ☕</span>
                <p className="text-[9px] font-semibold uppercase tracking-wide text-amber-100">Meeting Table</p>
              </div>

              <span className="absolute bottom-[2%] left-[1%] text-2xl" aria-hidden>🪴</span>
              <span className="absolute bottom-[2%] right-[1%] text-2xl" aria-hidden>🌿</span>
              <span className="absolute left-[1%] top-[38%] hidden text-xl sm:block" aria-hidden>🪴</span>

              {celebrate > 0 && (
                <div key={celebrate} className="pointer-events-none absolute left-1/2 top-[42%] z-30 -translate-x-1/2" aria-hidden>
                  {['🎉', '⭐', '🎊', '✅'].map((e, i) => (
                    <span
                      key={e}
                      className="float-up absolute text-xl"
                      style={{ left: `${(i - 1.5) * 34}px`, animationDelay: `${i * 0.12}s` }}
                    >
                      {e}
                    </span>
                  ))}
                </div>
              )}

              {AGENTS.map((a) => {
                const st = agents[a.id];
                const active = ['working', 'supporting', 'review', 'talking', 'fixing'].includes(st.status);
                return (
                  <div
                    key={a.id}
                    className="absolute z-10 w-[21%] min-w-[92px] max-w-[150px] -translate-x-1/2"
                    style={{ left: `${a.home.x}%`, top: `calc(${a.home.y}% + 18px)` }}
                    aria-hidden
                  >
                    <div className={`mx-auto w-[58%] rounded-t-md bg-slate-800 px-1 py-1 shadow ${active ? 'ring-2 ring-emerald-300' : ''}`}>
                      <div className={`h-7 rounded-sm sm:h-8 ${active ? 'animate-pulse bg-emerald-300/90' : 'bg-slate-600/80'}`}>
                        <div className={`space-y-1 px-1.5 pt-1.5 ${active ? '' : 'opacity-40'}`}>
                          <div className="h-1 w-4/5 rounded bg-slate-700/70" />
                          <div className="h-1 w-3/5 rounded bg-slate-700/70" />
                          <div className="h-1 w-2/3 rounded bg-slate-700/70" />
                        </div>
                      </div>
                    </div>
                    <div className="mx-auto h-1.5 w-[72%] bg-slate-700" />
                    <div className="mx-auto h-3 w-[82%] rounded-b-md bg-gradient-to-b from-amber-700 to-amber-900 shadow" />
                    <p className="mt-1 truncate text-center text-[9px] font-bold text-white drop-shadow sm:text-[10px]">
                      {a.avatar} {a.name}
                    </p>
                  </div>
                );
              })}

              {AGENTS.map((a) => {
                const st = agents[a.id];
                // office floor me kabhi school nahi — sirf aapka virtual office
                const meta = STATUS_META[st.status] || STATUS_META.idle;
                const moving = st.status === 'walking';
                return (
                  <div
                    key={a.id}
                    className="absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-in-out"
                    style={{ left: `${st.x}%`, top: `${st.y}%`, zIndex: moving ? 40 : 20 }}
                  >
                    {st.bubble && (
                      <div
                        key={st.bubble}
                        className="bubble-pop absolute bottom-full left-1/2 mb-1 w-32 max-w-[9rem] -translate-x-1/2 rounded-xl bg-white px-2 py-1 text-center text-[10px] font-medium leading-tight text-slate-700 shadow-lg ring-1 ring-slate-200 sm:w-36"
                      >
                        {st.bubble}
                        <span className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 bg-white" />
                      </div>
                    )}
                    <div className={`relative mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-[22px] shadow-lg ring-2 ${meta.ring} sm:h-12 sm:w-12 sm:text-2xl`}>
                      <span className={st.status === 'idle' ? 'anim-bob' : meta.cls}>{a.avatar}</span>
                      <span className={`absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white ${meta.dot} ${st.status !== 'idle' ? 'animate-pulse' : ''}`} />
                    </div>
                    <p className="mt-0.5 whitespace-nowrap text-center text-[9px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] sm:text-[10px]">
                      {a.name.split(' ')[0]}
                    </p>
                    {st.status !== 'idle' && (
                      <p className="whitespace-nowrap rounded-full bg-slate-900/75 px-1.5 py-px text-center text-[8px] font-medium text-white">
                        {meta.label}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-400" />Soch raha hai</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-400" />Chal raha hai (support ke liye)</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />Kaam kar raha hai</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-violet-500" />Support kar raha hai</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-500" />Review</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-indigo-500" />Aapas me baat 🗣️</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500" />Error / Fix 🐛🛠️</span>
            </div>
          </Card>

          {/* ---------- Live activity feed ---------- */}
          <Card className="flex min-h-[300px] flex-col p-4">
            <h2 className="mb-2 font-semibold text-slate-900">💬 Office me kya ho raha hai — Live</h2>
            <div className="max-h-[430px] flex-1 space-y-2.5 overflow-y-auto pr-1">
              {feed.map((m) => {
                if (m.agentId === 'you') {
                  return (
                    <div key={m.id} className="feed-in flex justify-end">
                      <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-slate-900 px-3 py-2 text-white shadow-sm">
                        <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">👤 Aap (Boss) · {m.time}</p>
                        <p className="text-sm leading-snug">{m.text}</p>
                      </div>
                    </div>
                  );
                }
                const a = AGENT_MAP[m.agentId] || AGENTS[0];
                return (
                  <div key={m.id} className="feed-in flex items-start gap-2">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base ring-2"
                      style={{ backgroundColor: `${a.color}22`, ['--tw-ring-color']: a.color }}
                      aria-hidden
                    >
                      {a.avatar}
                    </span>
                    <div className={`min-w-0 flex-1 rounded-2xl rounded-tl-sm px-3 py-2 ring-1 ${m.toId ? 'bg-indigo-50 ring-indigo-100' : 'bg-slate-50 ring-slate-100'}`}>
                      <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ color: a.color }}>
                        {m.toId ? '🗣️ ' : ''}{a.name}
                        {m.toId && AGENT_MAP[m.toId] ? ` ➜ ${AGENT_MAP[m.toId].name}` : ''}
                        {' · '}{m.time}
                      </p>
                      <p className="text-sm leading-snug text-slate-700">{m.text}</p>
                    </div>
                  </div>
                );
              })}
              {running && (
                <p className="typing-dots pl-10 text-slate-400" aria-label="Team kaam kar rahi hai">
                  <span /><span /><span />
                </p>
              )}
              <div ref={feedEndRef} />
            </div>
          </Card>
        </div>

        {/* ---------- Task composer ---------- */}
        <Card className="p-4 md:p-5">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="office-task">
            📥 Boss, koi bhi office task do
          </label>
          <textarea
            id="office-task"
            className="input min-h-[72px] resize-y"
            placeholder="Koi bhi kaam likho… jaise: Client ko email likho · Budget report banao (budget 80000, kharcha 52300) · Presentation banao · Poster design karo · Code banao · Ya koi error likho: website me button nahi chal raha"
            value={taskInput}
            onChange={(e) => setTaskInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runTask(taskInput);
            }}
          />
          {preview && (
            <p className="feed-in mt-2 text-xs font-medium text-slate-600">
              🤖 Team pehchan gayi: <b>{preview.label}</b> wala kaam hai · Lead:{' '}
              <b>{AGENT_MAP[preview.leadId].avatar} {AGENT_MAP[preview.leadId].name}</b> · Support:{' '}
              {preview.supporterIds.map((id) => `${AGENT_MAP[id].avatar} ${AGENT_MAP[id].name}`).join(', ')}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {running ? (
              <Btn variant="danger" onClick={stopTask}>🛑 Kaam Roko</Btn>
            ) : (
              <Btn onClick={() => runTask(taskInput)} className="bg-emerald-600 hover:bg-emerald-500">
                ▶️ Team Ko Kaam Do
              </Btn>
            )}
            <Btn variant="soft" onClick={playDemo} disabled={running} style={{ backgroundColor: '#7c3aed', color: '#fff' }} className="animate-pulse">
              🎬 Live Demo Chalao — visuals dekho
            </Btn>
            <Btn variant="ghost" onClick={() => { setTaskInput(''); setOutput(''); setFullOutput(''); setResultMeta(null); setSteps([]); setChecks([]); setDebugRound(0); setProject(null); setSavedDocId(null); }}>
              🧹 Saaf Karo
            </Btn>
            <span className="ml-auto hidden text-xs text-slate-400 sm:self-center">Ctrl + Enter = task chalao</span>
          </div>
          <label className={`mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${demoMode ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-slate-50 hover:border-red-200'}`}>
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-red-500"
              checked={demoMode}
              disabled={running}
              onChange={(e) => setDemoMode(e.target.checked)}
            />
            <span className="text-sm text-slate-700">
              <b>🐛 Galti Wala Demo Test</b> — ON karoge to is kaam ki copy me jaan-bujh kar galtiyan daali jayengi.
              Phir dekho: kaam ke beech lead QA ko huddle me bulayega, QA galti pakdega, agent madadgar se salah lekar fix karega, aur zarurat padi to dusra round bhi chalega — phir dobara check hoga.
              <span className="text-slate-400"> (Library me sirf saaf final file save hogi — galti wali copy kahi save nahi hoti.)</span>
            </span>
          </label>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="py-1 text-xs font-medium text-slate-400">Try karo:</span>
            {EXAMPLE_TASKS.map((t) => (
              <button
                key={t}
                type="button"
                disabled={running}
                onClick={() => { setTaskInput(t); runTask(t); }}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50"
              >
                {t}
              </button>
            ))}
          </div>
        </Card>

        {/* ---------- Steps + Output ---------- */}
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-slate-900">🗂️ Kaam ke Steps</h2>
            {steps.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                Abhi koi task nahi chala. Upar task likho — team aapas me baat karke yahan step-by-step kaam karegi.
              </p>
            ) : (
              <ol className="space-y-2.5">
                {steps.map((s, i) => {
                  const a = AGENT_MAP[s.agentId];
                  const state = s.state || (i === activeStep ? 'active' : 'pending');
                  return (
                    <li
                      key={s.id}
                      className={`feed-in flex items-start gap-2.5 rounded-xl border px-3 py-2.5 ${state === 'active' ? 'border-emerald-300 bg-emerald-50' : 'border-slate-100 bg-slate-50/60'}`}
                    >
                      <span className="mt-0.5 text-base" aria-hidden>{STEP_ICON[state]}</span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800">
                          {a.avatar} {a.name} <span className="font-normal text-slate-400">— {s.title}</span>
                        </p>
                        <p className="text-xs leading-snug text-slate-500">{s.detail}</p>
                        {state === 'active' && (
                          <p className="typing-dots mt-1 text-emerald-600"><span /><span /><span /></p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {checks.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <h3 className="mb-2 text-sm font-semibold text-slate-900">
                  🔎 QA Check Report{' '}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${checks.some((c) => c.status === 'fail') ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-700'}`}>
                    {checks.filter((c) => c.status === 'pass').length}/{checks.length} pass
                  </span>
                  {debugRound > 0 && (
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                      🔁 Round {debugRound} me fix{checks.some((c) => c.status === 'fail') ? ' chal raha hai…' : ' ho gaya'}
                    </span>
                  )}
                </h3>
                <ul className="space-y-1.5">
                  {checks.map((c) => (
                    <li
                      key={c.id}
                      className={`feed-in flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs ${c.status === 'fail' ? 'bg-red-50 text-red-700 ring-1 ring-red-100' : 'bg-emerald-50/70 text-slate-600'}`}
                    >
                      <span aria-hidden>{c.status === 'fail' ? '🐛' : '✅'}</span>
                      <span>
                        <b>{c.label}</b>
                        <span className="block text-[11px] opacity-75">{c.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {checks.some((c) => c.status === 'fail') && running && (
                  <p className="mt-2 text-xs font-medium text-red-500">🐛 Upar wali checks fail hain — team aapas me baat karke fix kar rahi hai, dobara check hoga…</p>
                )}
              </div>
            )}
          </Card>

          <Card className="p-4 xl:col-span-2">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">📄 Final Kaam / Report</h2>
              {resultMeta && <Badge tone="green">{resultMeta.label}</Badge>}
              {running && output && <span className="text-xs font-medium text-emerald-600">likha ja raha hai…</span>}
              <div className="ml-auto flex flex-wrap gap-1.5">
                <Btn variant="ghost" onClick={copyOutput} disabled={!fullOutput}>
                  {copied ? '✅ Copy ho gaya' : '📋 Copy'}
                </Btn>
                <Btn variant="ghost" onClick={downloadOutput} disabled={!fullOutput}>
                  ⬇️ Download
                </Btn>
                {savedDocId && (
                  <span className="self-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">📁 Library me save hai</span>
                )}
              </div>
            </div>
            {resultMeta?.errorsFixed > 0 && (
              <p className="feed-in mb-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-medium text-orange-700 ring-1 ring-orange-100">
                🐛🛠️ Is kaam me <b>{resultMeta.errorsFixed} error</b> mile the — team ne aapas me baat karke fix kiye, QA ne dobara check karke pass kiya.
                {resultMeta.demo
                  ? ' (Demo test tha: galtiyan sirf kaam ki copy me thi, library me saaf final file save hui hai.)'
                  : ' Fix report ke neeche 🛠️ wale hisse me bhi likha hai.'}
              </p>
            )}
            {output ? (
              <pre className="max-h-[380px] whitespace-pre-wrap overflow-y-auto rounded-xl bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-800 ring-1 ring-slate-100">
                {output}
              </pre>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl bg-slate-50 px-4 py-14 text-center ring-1 ring-slate-100">
                <span className="text-4xl" aria-hidden>🗂️</span>
                <p className="mt-2 max-w-sm text-sm text-slate-500">
                  Team ka taiyaar kaam yahan dikhega aur office library me save hoga. Koi bhi office kaam do — email, document, report, presentation, poster design, code plan, budget hisaab — agents sab sambhalenge.
                </p>
              </div>
            )}
          </Card>
        </div>

        {/* ---------- Team roster + library ---------- */}
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card className="p-4 xl:col-span-2">
            <h2 className="mb-3 font-semibold text-slate-900">👥 Meri Agent Team</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {AGENTS.map((a) => {
                const st = agents[a.id];
                const meta = STATUS_META[st.status] || STATUS_META.idle;
                return (
                  <div key={a.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-center">
                    <span className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl shadow ring-2 ${meta.ring}`}>
                      <span className={meta.cls}>{a.avatar}</span>
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-slate-800">{a.name}</p>
                    <p className="text-[11px] font-medium" style={{ color: a.color }}>{a.role} · {a.desk}</p>
                    <div className="mt-1.5 flex flex-wrap justify-center gap-1">
                      {a.skills.map((s) => (
                        <span key={s} className="rounded-full bg-white px-1.5 py-px text-[10px] font-medium text-slate-500 ring-1 ring-slate-200">{s}</span>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">{meta.label}</p>
                    <p className="text-[11px] font-medium text-slate-400">
                      {doneCounts[a.id] ? `${doneCounts[a.id]} file me hissa liya` : 'Abhi koi kaam nahi'}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">📁 Office Library</h2>
              {workspace.documents.length > 0 && (
                <button
                  type="button"
                  disabled={running}
                  className="text-xs font-medium text-rose-500 hover:underline disabled:opacity-40"
                  onClick={() => updateWorkspace({ ...workspaceRef.current, documents: [] })}
                >
                  Library saaf karo
                </button>
              )}
            </div>
            {workspace.documents.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Abhi library khaali hai. Pehla task do — taiyaar file yahan save hogi.
              </p>
            ) : (
              <ul className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto">
                {workspace.documents.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => loadDocument(d)}
                      className="w-full py-2.5 text-left transition hover:bg-slate-50"
                    >
                      <p className="truncate text-sm font-medium text-slate-800">{d.title}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {d.at} · {AGENT_MAP[d.leadId]?.avatar} {AGENT_MAP[d.leadId]?.name} (lead) · {d.label}
                        {d.errorsFixed > 0 ? ` · 🛠️ ${d.errorsFixed} errors fix hue` : ''}
                        {d.demo ? ' · 🐛 demo test' : ''}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-400">
              ℹ️ Ye aapka apna Virtual Office hai — kisi school ya dusre data se iska koi lena-dena nahi.
              Agents bina internet/API key ke isi browser me chalte hain (offline), aur saari files isi browser ki
              library me save hoti hain. Upar office ka naam bhi badal sakte ho.
            </p>
          </Card>
        </div>
      </main>
    </div>
  );
}
