const select = document.querySelector('#run-select');
const summary = document.querySelector('#run-summary');
const trace = document.querySelector('#tool-trace');
const report = document.querySelector('#report-trace');
const compare = document.querySelector('#agent-compare');
const english = () => document.documentElement.lang === 'en';
const text = (en, zh) => english() ? en : zh;

async function initialize() {
  const response = await fetch('trace.jsonl');
  if (!response.ok) throw new Error('Trace download failed');
  const records = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  const agentSelections = new Map();
  function show() {
    const entry = records[Number(select.value)];
    if (entry.engine === 'agent') agentSelections.set(entry.case_id, select.value);
    document.getElementById('agent-detected').textContent = entry.grade.true_positive + '/' + entry.grade.expected;
    document.getElementById('agent-uncited').textContent = (entry.uncited_observations || []).length;
    summary.textContent = entry.requires_review ? text('Human review required', '需要人工复核') : text('Run complete', '运行结束');
    compare.textContent = entry.engine === 'agent' ? text('Compare fixed rules', '对照固定规则') : text('Compare AI run', '对照 AI 运行');
    compare.disabled = false;
    trace.replaceChildren();
    for (const [i, step] of entry.trace.entries()) {
      const item = document.createElement('li');
      const details = document.createElement('details');
      const label = document.createElement('summary');
      const evidence = document.createElement('pre');
      label.textContent = (i + 1) + '. ' + step.tool + ' · ' + step.output.status;
      evidence.textContent = JSON.stringify(step.output, null, 2);
      details.append(label, evidence);
      item.append(details);
      trace.append(item);
    }
    report.textContent = JSON.stringify({
      findings: entry.findings,
      unsupported_citations: entry.unsupported_citations,
      uncited_observations: entry.uncited_observations,
      requires_review: entry.requires_review,
    }, null, 2);
  }
  select.addEventListener('change', show);
  compare.addEventListener('click', () => {
    const entry = records[Number(select.value)];
    const target = entry.engine === 'agent' ? 'rules' : 'agent';
    const prior = target === 'agent' ? agentSelections.get(entry.case_id) : undefined;
    select.value = prior ?? String(records.findIndex(row => row.case_id === entry.case_id && row.engine === target));
    show();
  });
  window.addEventListener('portfolio:language', show);
  show();
}

initialize().catch(() => { summary.textContent = '无法加载运行记录，可下载 JSONL 查看。'; });
