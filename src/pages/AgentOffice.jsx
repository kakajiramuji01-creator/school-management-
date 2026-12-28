import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDb } from '../lib/useDb.js';
import { currentUser } from '../lib/auth.js';
import { todayStr } from '../lib/domain.mjs';
import { uid, updateDb } from '../lib/db.js';
import { Badge, Btn, Card, PageHead } from '../components/ui.jsx';
import {
  AGENTS, AGENT_MAP, MEETING_SPOTS, besideLead,
  classifyTask, buildPlan, generateOutput,
} from '../lib/agents.mjs';

const HISTORY_KEY = 'agent-office:v1';

const EXAMPLE_TASKS = [
  'Pending fees ki class-wise report banao',
  'Attendance summary do, kam attendance wale students bhi batao',
  'Winter vacation ka notice likho',
  'Mid-term results ka analysis karo, top 5 students kaun hain?',
  'School annual day ke liye poster ka design aur text banao',
  'Fee calculator website banane ka code aur plan do',
  'Aaj ka timetable batao aur conflicts check karo',
  'Pending leave requests ki list aur summary do',
];

const STATUS_META = {
  idle: { label: 'Idle', dot: 'bg-slate-300', ring: 'ring-slate-200', cls: '' },
  thinking: { label: 'Soch raha hai…', dot: 'bg-amber-400', ring: 'ring-amber-300', cls: 'anim-bob-fast' },
  walking: { label: 'Chal raha hai 🚶', dot: 'bg-sky-400', ring: 'ring-sky-300', cls: 'anim-walk' },
  working: { label: 'Kaam kar raha hai ⌨️', dot: 'bg-emerald-500', ring: 'ring-emerald-300', cls: 'anim-bob-fast' },
  supporting: { label: 'Support kar raha hai 🤝', dot: 'bg-violet-500', ring: 'ring-violet-300', cls: 'anim-bob' },
  review: { label: 'Review kar raha hai 🔎', dot: 'bg-rose-500', ring: 'ring-rose-300', cls: 'anim-bob-fast' },
  done: { label: 'Ho gaya ✅', dot: 'bg-emerald-600', ring: 'ring-emerald-400', cls: 'anim-bob' },
};

const STEP_ICON = { pending: '⚪', active: '🔄', done: '✅' };

function initialAgents() {
  const map = {};
  AGENTS.forEach((a) => {
    map[a.id] = { status: 'idle', x: a.home.x, y: a.home.y, bubble: '' };
  });
  return map;
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function AgentOffice() {
  const db = useDb();
  const user = currentUser();
  const [taskInput, setTaskInput] = useState('');
  const [running, setRunning] = useState(false);
  const [agents, setAgents] = useState(initialAgents);
  const [feed, setFeed] = useState([
    {
      id: 'welcome', agentId: 'manager',
      text: 'Namaste Boss! 🙏 Main Aarav, aapka manager agent. Neeche koi bhi task likho — main team ko kaam baant dunga, lead agent kaam karega, baaki support karenge. Sab kuch live office me dikhega!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [steps, setSteps] = useState([]);
  const [activeStep, setActiveStep] = useState(-1);
  const [output, setOutput] = useState('');
  const [fullOutput, setFullOutput] = useState('');
  const [resultMeta, setResultMeta] = useState(null);
  const [whiteboard, setWhiteboard] = useState('Task do — plan yahan banega 📋');
  const [history, setHistory] = useState(loadHistory);
  const [copied, setCopied] = useState(false);
  const [noticeSaved, setNoticeSaved] = useState(false);
  const [celebrate, setCelebrate] = useState(0);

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

  const preview = useMemo(() => {
    const t = taskInput.trim();
    return t.length >= 3 ? classifyTask(t) : null;
  }, [taskInput]);

  const doneCounts = useMemo(() => {
    const counts = {};
    history.forEach((h) => {
      [h.leadId, ...(h.supporterIds || [])].forEach((id) => {
        counts[id] = (counts[id] || 0) + 1;
      });
    });
    return counts;
  }, [history]);

  const setAgent = (id, patch) => {
    setAgents((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const sendHome = (id, status = 'idle') => {
    const home = AGENT_MAP[id].home;
    setAgent(id, { x: home.x, y: home.y, status, bubble: status === 'idle' ? '' : agents[id]?.bubble });
  };

  const addFeed = (agentId, text) => {
    setFeed((prev) => [...prev.slice(-60), {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      agentId, text,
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
    addFeed('manager', 'Task roka gaya. 🛑 Koi naya task do, team phir ready hai!');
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
    const result = generateOutput(task, cls, db);
    const lead = AGENT_MAP[cls.leadId];
    const supNames = cls.supporterIds.map((id) => AGENT_MAP[id].name).join(' + ');

    setRunning(true);
    setOutput('');
    setFullOutput(result.text);
    setResultMeta({ ...result, task });
    setNoticeSaved(false);
    setCopied(false);
    setWhiteboard(task.length > 46 ? `${task.slice(0, 46)}…` : task);
    setSteps(plan.map((s) => ({ ...s, state: 'pending' })));
    setActiveStep(0);
    setAgents(initialAgents());

    addFeed('you', task);
    addFeed('manager', `Task mila! 📥 Ye "${cls.label}" ka kaam hai. Lead agent ${lead.name} (${lead.role}) hoga, support karenge: ${supNames}.`);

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

      // Steps 2..5: support -> lead -> support -> QA
      for (let i = 1; i < plan.length - 1; i += 1) {
        const step = plan[i];
        const agent = AGENT_MAP[step.agentId];
        setActiveStep(i);
        setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, state: 'active' } : s)));

        if (step.kind === 'support') {
          const slot = cls.supporterIds.indexOf(step.agentId);
          const spot = besideLead(cls.leadId, slot < 0 ? 0 : slot);
          setAgent(step.agentId, { status: 'walking', x: spot.x, y: spot.y, bubble: 'Main aa gaya, support karta hoon! 🤝' });
          addFeed(step.agentId, `${agent.line} Lead ${lead.name} ke desk par ja raha hoon support karne…`);
          await wait(800, token);
          setAgent(step.agentId, { status: 'supporting', bubble: step.title });
        } else if (step.kind === 'review') {
          const leadHome = AGENT_MAP[cls.leadId].home;
          setAgent('qa', { status: 'walking', x: leadHome.x, y: Math.max(8, leadHome.y - 11), bubble: 'Review karne aaya hoon 🔎' });
          addFeed('qa', 'Kaam submit ho gaya hai, main quality check karta hoon — galti, format, poora hai ya nahi…');
          await wait(800, token);
          setAgent('qa', { status: 'review', bubble: 'Check kar raha hoon…' });
        } else {
          setAgent(step.agentId, { status: 'working', bubble: step.title });
          addFeed(step.agentId, `Main lead hoon, asal kaam shuru karta hoon: ${step.title}. ${supNames} mere saath hain.`);
        }

        await wait(step.kind === 'work' ? 1700 : 1300, token);

        if (step.kind === 'review') {
          setAgent('qa', { bubble: 'Sab sahi hai! Pass ✅' });
          addFeed('qa', 'Check complete — kaam sahi aur poora hai. ✅ Pass!');
        }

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
      addFeed('manager', 'Team ka kaam taiyaar hai! 🎉 Final report aapke saamne pesh kar raha hoon…');
      setCelebrate((c) => c + 1);
      await wait(700, token);

      const streamed = await streamOutput(result.text, token);
      if (!streamed) throw new Error('aborted');

      setSteps((prev) => prev.map((s, idx) => (idx === last ? { ...s, state: 'done' } : s)));
      setActiveStep(-1);
      addFeed('manager', 'Kaam poora! ✅ Report neeche hai — copy, download kar sakte ho. Naya task do to team phir kaam karegi!');

      const entry = {
        id: uid('task'), task, category: cls.category, label: cls.label,
        leadId: cls.leadId, supporterIds: cls.supporterIds,
        title: result.title, text: result.text, noticeTitle: result.noticeTitle || null,
        at: new Date().toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
      };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 20);
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });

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

  const loadHistoryItem = (h) => {
    if (running) return;
    runToken.current += 1;
    setTaskInput(h.task);
    setFullOutput(h.text);
    setOutput(h.text);
    setResultMeta({
      title: h.title, text: h.text, category: h.category, label: h.label,
      noticeTitle: h.noticeTitle, task: h.task,
    });
    setWhiteboard(h.task.length > 46 ? `${h.task.slice(0, 46)}…` : h.task);
    setSteps(buildPlan(h.task, classifyTask(h.task)).map((s) => ({ ...s, state: 'done' })));
    setNoticeSaved(false);
    addFeed('manager', `Purana task load kar diya: "${h.task}" — neeche report dekho. Dobara chalana ho to "Team ko kaam do" dabao.`);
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
    a.download = `agent-task-${todayStr()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveAsNotice = () => {
    if (!fullOutput) return;
    const title = resultMeta?.noticeTitle
      || (fullOutput.split('\n').find((l) => l.trim()) || 'Notice').replace(/^#+\s*/, '').slice(0, 80);
    updateDb((d) => {
      d.notices = [{
        id: uid('notice'), title, body: fullOutput, date: todayStr(),
      }, ...(d.notices || [])];
    });
    setNoticeSaved(true);
    addFeed('ops', 'Notice board par laga diya! 📢 Dashboard par dikhega.');
  };

  const canSaveNotice = resultMeta && (resultMeta.category === 'notice' || resultMeta.category === 'general');

  return (
    <>
      <PageHead
        title="🏢 AI Agent Office"
        subtitle="Apna virtual office — task do, agent team live kaam karegi, baaki support karenge. Sab animation me dikhega!"
      />

      {/* ---------- Task composer ---------- */}
      <Card className="p-4 md:p-5">
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="office-task">
          📥 Boss, koi bhi task do
        </label>
        <textarea
          id="office-task"
          className="input min-h-[72px] resize-y"
          placeholder="Koi bhi kaam likho… jaise: Pending fees ki report banao · Winter vacation ka notice likho · Poster design karo · Website ka code banao"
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
          <Btn variant="ghost" onClick={() => { setTaskInput(''); setOutput(''); setFullOutput(''); setResultMeta(null); setSteps([]); }}>
            🧹 Saaf Karo
          </Btn>
          <span className="ml-auto hidden text-xs text-slate-400 sm:self-center">Ctrl + Enter = task chalao</span>
        </div>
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

      {/* ---------- Office floor + live feed ---------- */}
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="p-3 md:p-4 xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-slate-900">🏢 Office Floor — Live</h2>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${running ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
              <span className={`h-2 w-2 rounded-full ${running ? 'animate-pulse bg-emerald-500' : 'bg-slate-300'}`} />
              {running ? 'Team office me kaam kar rahi hai' : 'Office khamosh hai — task ka intezaar hai'}
            </span>
          </div>

          <div
            className="relative h-[430px] select-none overflow-hidden rounded-2xl border border-amber-900/20 sm:h-[470px]"
            style={{
              background:
                'linear-gradient(180deg,#dbeafe 0%,#fef3c7 18%,#b45309 18.5%,#92400e 100%)',
              backgroundImage:
                'linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(180deg,#dbeafe 0%,#fef3c7 17%,#a16207 17.5%,#854d0e 100%)',
              backgroundSize: '100% 56px, 56px 56px, 100% 100%',
            }}
            aria-label="Animated agent office floor"
          >
            {/* windows */}
            <div className="absolute left-[3%] top-[2%] hidden gap-1.5 sm:flex" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span key={i} className="block h-12 w-10 rounded-md border-2 border-white/80 bg-sky-200/80 shadow-inner" />
              ))}
            </div>
            <span className="absolute right-[3%] top-[2%] hidden text-2xl sm:block" aria-hidden>🕰️</span>

            {/* whiteboard */}
            <div className="absolute left-1/2 top-[1.5%] w-[52%] max-w-[380px] -translate-x-1/2 rounded-lg border-4 border-amber-800 bg-white/95 px-3 py-2 shadow md:w-[44%]">
              <p className="text-center text-[10px] font-bold uppercase tracking-wide text-rose-500">📋 Whiteboard</p>
              <p className="truncate text-center text-xs font-medium text-slate-700" title={whiteboard}>{whiteboard}</p>
            </div>

            {/* meeting table */}
            <div className="absolute left-1/2 top-[12%] w-[30%] -translate-x-1/2 rounded-[28px] border border-amber-900/30 bg-amber-800/90 px-2 py-2 text-center shadow-lg">
              <span className="text-sm" aria-hidden>☕ 📄 🍪 ☕</span>
              <p className="text-[9px] font-semibold uppercase tracking-wide text-amber-100">Meeting Table</p>
            </div>

            {/* plants */}
            <span className="absolute bottom-[2%] left-[1%] text-2xl" aria-hidden>🪴</span>
            <span className="absolute bottom-[2%] right-[1%] text-2xl" aria-hidden>🌿</span>
            <span className="absolute left-[1%] top-[38%] hidden text-xl sm:block" aria-hidden>🪴</span>

            {/* celebration burst */}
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

            {/* desks */}
            {AGENTS.map((a) => {
              const st = agents[a.id];
              const active = st.status === 'working' || st.status === 'supporting' || st.status === 'review';
              return (
                <div
                  key={a.id}
                  className="absolute z-10 w-[21%] min-w-[92px] max-w-[150px] -translate-x-1/2"
                  style={{ left: `${a.home.x}%`, top: `calc(${a.home.y}% + 18px)` }}
                  aria-hidden
                >
                  <div className={`mx-auto w-[58%] rounded-t-md bg-slate-800 px-1 py-1 shadow ${active ? 'ring-2 ring-emerald-300' : ''}`}>
                    <div className={`h-7 rounded-sm sm:h-8 ${active ? 'animate-pulse bg-emerald-300/90' : 'bg-slate-600/80'}`}>
                      {active && (
                        <div className="space-y-1 px-1.5 pt-1.5">
                          <div className="h-1 w-4/5 rounded bg-slate-700/70" />
                          <div className="h-1 w-3/5 rounded bg-slate-700/70" />
                          <div className="h-1 w-2/3 rounded bg-slate-700/70" />
                        </div>
                      )}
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

            {/* agents (moving layer) */}
            {AGENTS.map((a) => {
              const st = agents[a.id];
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
                    <span className={meta.cls}>{a.avatar}</span>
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
                  <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-slate-50 px-3 py-2 ring-1 ring-slate-100">
                    <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ color: a.color }}>
                      {a.name} · {m.time}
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

      {/* ---------- Steps + Output ---------- */}
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-slate-900">🗂️ Kaam ke Steps</h2>
          {steps.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              Abhi koi task nahi chala. Upar task likho — team yahan step-by-step kaam karegi.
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
        </Card>

        <Card className="p-4 xl:col-span-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-slate-900">📄 Final Report / Kaam</h2>
            {resultMeta && <Badge tone="green">{resultMeta.label}</Badge>}
            {running && output && <span className="text-xs font-medium text-emerald-600">likha ja raha hai…</span>}
            <div className="ml-auto flex flex-wrap gap-1.5">
              <Btn variant="ghost" onClick={copyOutput} disabled={!fullOutput}>
                {copied ? '✅ Copy ho gaya' : '📋 Copy'}
              </Btn>
              <Btn variant="ghost" onClick={downloadOutput} disabled={!fullOutput}>
                ⬇️ Download
              </Btn>
              {canSaveNotice && (
                user?.role === 'admin' ? (
                  <Btn variant="soft" onClick={saveAsNotice} disabled={!fullOutput || noticeSaved}>
                    {noticeSaved ? '✅ Notice board par lag gaya' : '📌 Notice Board Par Lagao'}
                  </Btn>
                ) : (
                  <span className="self-center text-xs text-slate-400">Notice lagane ke liye admin login chahiye</span>
                )
              )}
            </div>
          </div>
          {resultMeta?.category === 'notice' && (
            <p className="mb-2 text-xs text-slate-500">
              Ye ready notice draft hai — seedha Notice Board par laga sakte ho ya copy karke print kar sakte ho.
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
                Team ka taiyaar kaam yahan dikhega. Koi bhi task do — fees report, notice, poster design, code plan, search — agents sab sambhalenge.
              </p>
            </div>
          )}
        </Card>
      </div>

      {/* ---------- Team roster + history ---------- */}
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
                    {doneCounts[a.id] ? `${doneCounts[a.id]} task me hissa liya` : 'Abhi koi task nahi'}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">🕘 Pichhle Tasks</h2>
            {history.length > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-rose-500 hover:underline"
                onClick={() => { setHistory([]); try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ } }}
              >
                Saaf karo
              </button>
            )}
          </div>
          {history.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              Abhi koi task nahi hua. Pehla task upar do — woh yahan save hoga.
            </p>
          ) : (
            <ul className="max-h-[300px] divide-y divide-slate-100 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => loadHistoryItem(h)}
                    className="w-full py-2.5 text-left transition hover:bg-slate-50"
                  >
                    <p className="truncate text-sm font-medium text-slate-800">{h.task}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {h.at} · {AGENT_MAP[h.leadId]?.avatar} {AGENT_MAP[h.leadId]?.name} (lead) · {h.label}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-400">
            ℹ️ Agents bina internet/API key ke isi browser me chalte hain (offline). Fees, attendance, exam,
            timetable aur leave wale tasks me team aapke asal school data se report banati hai. Desktop app me bhi yehi office chalega.
          </p>
          <Link to="/" className="mt-1 inline-block text-xs font-medium text-sky-600 hover:underline">
            ← School Dashboard par wapas
          </Link>
        </Card>
      </div>
    </>
  );
}
