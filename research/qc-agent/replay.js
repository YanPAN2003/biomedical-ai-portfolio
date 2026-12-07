const select = document.querySelector('#run-select');
const summary = document.querySelector('#run-summary');
const trace = document.querySelector('#tool-trace');
const report = document.querySelector('#report-trace');

async function initialize() {
  const response = await fetch('trace.jsonl');
  if (!response.ok) throw new Error('Trace download failed');
  const records = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  function show() {
    const entry = records[Number(select.value)];
    summary.textContent = entry.requires_review ? '需要人工复核' : '运行结束';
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
  show();
}

initialize().catch(() => { summary.textContent = '无法加载运行记录，可下载 JSONL 查看。'; });
