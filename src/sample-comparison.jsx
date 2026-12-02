import 'survey-core/i18n/simplified-chinese';
import "survey-core/i18n/japanese";
import 'survey-core/i18n/traditional-chinese';
import 'survey-core/i18n/arabic';
import 'survey-core/i18n/hebrew';
import 'survey-core/i18n/spanish';
import 'survey-core/i18n/portuguese';
import 'survey-core/i18n/russian';
import 'survey-core/i18n/indonesian';
import 'survey-core/i18n/french';
import 'survey-core/i18n/korean';
import { translateProjectTree } from "./project-tools-view.jsx";
import { localizeSampleQuestions, sampleComparisonDir, sampleComparisonLangTag, sampleComparisonTranslator, translateSampleComparisonText } from "./project-tools-locale.mjs";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Model } from "survey-core";
import { Survey } from "survey-react-ui";
import { ArrowRight, Check, Clipboard, Eye, FlaskConical, Printer, RotateCcw, Users } from "lucide-react";
import "survey-core/survey-core.fontless.min.css";
import "./oem-configurator.css";
import "./sample-comparison.css";
import "./tool-suite-v2.css";
import CompanyToolDocument from "./company-tool-document.jsx";
import {
  SAMPLE_DEMO_PRESET,
  aggregatePanelRecords,
  cleanSampleText,
  createSampleSession,
  sampleDescription,
  sampleEvaluationComplete,
  sampleEvaluationQuestions,
  sampleFaqs,
  sampleKeyText,
  sampleReportText,
  sampleRows,
  sampleSetupQuestions,
  sampleTitle,
  validateSampleSetup,
} from "./sample-comparison-model.mjs";
import { consumeToolHandoff, downloadCsv, downloadJson, readJsonFile } from "./tool-suite-utils.mjs";
import { ToolFileActions, ToolHandoffBanner, ToolMobileStickyBar, ToolPresetBar, ToolSuiteBar } from "./tool-suite-bar.jsx";

const surveyLocales = { CN: "zh-cn", TC: "zh-tw", JA: "ja", AR: "ar", HE: "he", ES: "es", PT: "pt", RU: "ru", ID: "id", FR: "fr", KO: "ko" };
const RADAR_COLORS = ["#0c745f", "#97722a", "#3d6b99", "#a25548", "#75648c", "#4d7c2b"];

function normalizeScore(obs) {
  if (typeof obs.value !== "number" || !Number.isFinite(obs.value)) return null;
  if (obs.key === "sweetness") return ((obs.value + 2) / 4) * 5;
  if (["bitterness", "lingering", "cooling", "onset", "midPalate"].includes(obs.key)) return (obs.value / 4) * 5;
  return obs.value;
}

function SampleProfileChart({ rows, samples, reveal }) {
  if (!rows?.length) return null;
  const axes = rows[0].observations.filter(o => rows.some(r => typeof r.observations.find(x => x.key === o.key)?.value === "number"));
  if (axes.length < 3) {
    // Bar comparison fallback when < 3 numeric axes are scored
    return (
      <div className="hly-radar-wrap" translate="no">
        <strong style={{ fontSize: 12, color: "#063b33" }}>Sample Fit Profile</strong>
        <svg viewBox="0 0 420 120" role="img" aria-label="Sample comparison bar chart">
          {rows.map((row, idx) => {
            const fit = row.observations.find(o => o.key === "fit")?.value || 0;
            const y = 16 + idx * 28;
            return (
              <g key={row.code}>
                <text x="6" y={y + 13} fontSize="11" fill="#183a28">{reveal && samples?.[idx] ? samples[idx].reference.slice(0, 18) : `Sample ${row.code}`}</text>
                <rect x="145" y={y} width={fit * 48} height="18" rx="4" fill={RADAR_COLORS[idx % RADAR_COLORS.length]} />
                <text x={152 + fit * 48} y={y + 13} fontSize="11" fontWeight="700" fill="#183a28">{fit}/5</text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }
  const cx = 190, cy = 125, R = 82;
  const point = (axisIdx, score0to5) => {
    const theta = (-Math.PI / 2) + (axisIdx * 2 * Math.PI) / axes.length;
    const r = (score0to5 / 5) * R;
    return [cx + r * Math.cos(theta), cy + r * Math.sin(theta)];
  };
  return (
    <div className="hly-radar-wrap" translate="no">
      <strong style={{ fontSize: 12, color: "#063b33" }}>Sensory & Fit Radar (normalized 0–5 scale)</strong>
      <svg viewBox="0 0 400 265" role="img" aria-label="Sensory comparison radar chart">
        {[1, 2, 3, 4, 5].map(level => (
          <polygon
            key={level}
            points={axes.map((_, i) => point(i, level).join(",")).join(" ")}
            fill="none"
            stroke="#dce5df"
            strokeWidth="1"
          />
        ))}
        {axes.map((ax, i) => {
          const [lx, ly] = point(i, 5.85);
          const [ex, ey] = point(i, 5);
          return (
            <g key={ax.key}>
              <line x1={cx} y1={cy} x2={ex} y2={ey} stroke="#cfd9d2" strokeWidth="1" />
              <text x={lx} y={ly} fontSize="9.5" fill="#183a28" textAnchor="middle" dominantBaseline="middle">
                {ax.title.slice(0, 18)}
              </text>
            </g>
          );
        })}
        {rows.map((row, sIdx) => {
          const pts = axes.map((ax, i) => {
            const obs = row.observations.find(o => o.key === ax.key);
            const val = obs ? (normalizeScore(obs) ?? 0) : 0;
            return point(i, val).join(",");
          }).join(" ");
          const color = RADAR_COLORS[sIdx % RADAR_COLORS.length];
          return (
            <g key={row.code}>
              <polygon points={pts} fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2" />
              <text x="14" y={232 + sIdx * 13} fontSize="10" fill={color} fontWeight="700">
                ● {reveal && samples?.[sIdx] ? samples[sIdx].reference : `Sample ${row.code}`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function makeSurvey(questions, languageCode) {
  const model = new Model({ ...localizeSampleQuestions(questions, languageCode), locale: surveyLocales[languageCode] || "en" });
  model.applyTheme({ cssVariables: { "--sjs-primary-backcolor": "#0c745f", "--sjs-primary-backcolor-dark": "#063b33", "--sjs-primary-forecolor": "#fff", "--sjs-general-backcolor": "#fff", "--sjs-general-backcolor-dim": "#fff", "--sjs-corner-radius": "8px", "--sjs-font-family": "inherit", "--sjs-base-unit": "8px" } });
  model.onCurrentPageChanged.add(() => document.getElementById("sample-workspace")?.scrollIntoView({ block: "start" }));
  return model;
}

export default function SampleComparison({ onInquiry, languageCode = "EN" }) {
  const tr = sampleComparisonTranslator(languageCode);
  const isZh = ["CN", "TC"].includes(languageCode);
  const [phase, setPhase] = useState("setup"), [session, setSession] = useState(null), [answers, setAnswers] = useState({});
  const [followup, setFollowup] = useState({}), [reveal, setReveal] = useState(false), [status, setStatus] = useState("");
  const [handoff, setHandoff] = useState(null);
  const [panelMerge, setPanelMerge] = useState(null);
  const workspace = useRef(null);
  const panelFilesRef = useRef(null);

  function go(next) { setPhase(next); setStatus(""); requestAnimationFrame(() => { workspace.current?.scrollIntoView({ block: "start" }); workspace.current?.focus({ preventScroll: true }); }); }

  const setupModel = useMemo(() => {
    const model = makeSurvey(sampleSetupQuestions, languageCode);
    model.onValidateQuestion.add((_, o) => {
      if (o.question.isRequired && o.question.getType() !== "paneldynamic" && !cleanSampleText(o.value)) o.error = tr("Enter the actual context for this comparison.");
    });
    model.onCompleting.add((_, o) => { const errors = validateSampleSetup(model.data); if (errors.length) { o.allowComplete = false; setStatus(errors.map(tr).join(" ")); } });
    model.onComplete.add(() => { setSession(createSampleSession(model.data)); setAnswers({}); setFollowup({}); setReveal(false); go("key"); });
    return model;
  }, [languageCode]);

  useEffect(() => {
    const incoming = consumeToolHandoff("sweetener-sample-comparison");
    if (incoming?.payload) {
      setHandoff(incoming);
      if (incoming.payload.project) setupModel.setValue("project", incoming.payload.project);
      if (incoming.payload.application) setupModel.setValue("application", incoming.payload.application);
      if (incoming.payload.target) setupModel.setValue("target", incoming.payload.target);
    }
  }, [setupModel]);

  const evaluationModel = useMemo(() => {
    if (!session) return null;
    const model = makeSurvey(sampleEvaluationQuestions(session), languageCode);
    model.onValueChanged.add(() => setAnswers(structuredClone(model.data)));
    model.onCompleting.add((_, o) => { if (!sampleEvaluationComplete(session, model.data)) { o.allowComplete = false; setStatus(tr("Record overall fit for every sample and check the selected observations.")); } });
    model.onComplete.add(() => { setAnswers(structuredClone(model.data)); go("result"); });
    return model;
  }, [session, languageCode]);

  const report = session && phase === "result" ? sampleReportText(session, answers, followup, reveal, languageCode) : null;
  const currentRows = session ? sampleRows(session, answers) : [];

  function applyDemoPreset() {
    setupModel.data = structuredClone(SAMPLE_DEMO_PRESET.setup);
    setSession(createSampleSession(SAMPLE_DEMO_PRESET.setup));
    setAnswers({});
    setFollowup({});
    setReveal(false);
    go("key");
    setStatus(isZh ? "已生成 3 样品盲测密码本示例。" : "Generated coded 3-sample demo trial.");
  }

  function editSetup() {
    if (Object.keys(answers).length && !window.confirm(tr("Start a new round? Current observations will be cleared. Save the record first."))) return;
    setupModel.clear(false); setSession(null); setAnswers({}); setFollowup({}); setReveal(false); go("setup");
  }

  function reset() {
    if ((session || Object.keys(setupModel.data).length) && !window.confirm(tr("Clear this worksheet? Download any record and code key you need first."))) return;
    setupModel.clear(); setSession(null); setAnswers({}); setFollowup({}); setReveal(false); setPanelMerge(null); go("setup");
  }

  async function copy() {
    try { await navigator.clipboard.writeText(report); setStatus(tr("Record copied. Review the code key before sharing sample identities.")); }
    catch { setStatus(tr("Copy is unavailable. Select the record below and copy it manually.")); }
  }

  function handleExportJson() {
    if (!session) return;
    downloadJson("hengliyuan-sample-sheet", {
      tool: "sweetener-sample-comparison",
      setup: session.setup,
      samples: session.samples,
      metrics: session.metrics,
      answers,
      followup,
    });
    setStatus(isZh ? "品评记录 (.json) 已导出，可用于多人汇总。" : "Evaluation sheet (.json) downloaded locally.");
  }

  async function handleImportJson(file) {
    const res = await readJsonFile(file);
    if (!res.ok || !Array.isArray(res.data?.samples)) {
      setStatus(isZh ? "JSON 格式不匹配品评记录。" : "Invalid sample comparison JSON.");
      return;
    }
    setSession({ setup: res.data.setup || {}, samples: res.data.samples, metrics: res.data.metrics || [] });
    setAnswers(res.data.answers || {});
    setFollowup(res.data.followup || {});
    go(res.data.answers && Object.keys(res.data.answers).length ? "result" : "key");
  }

  function handleExportCsv() {
    if (!session || phase !== "result") return;
    const obsKeys = currentRows[0]?.observations.map(o => o.title) || [];
    downloadCsv(
      "hengliyuan-sample-comparison.csv",
      ["Code", "Identity (if revealed)", ...obsKeys, "Notes"],
      currentRows.map((row, idx) => [
        row.code,
        reveal ? session.samples[idx].reference : "Blinded",
        ...row.observations.map(o => o.label),
        row.notes,
      ])
    );
  }

  async function handleMergePanelFiles(fileList) {
    const files = [...fileList];
    const records = [];
    for (const f of files) {
      const parsed = await readJsonFile(f);
      if (parsed.ok && parsed.data) records.push(parsed.data);
    }
    const summary = aggregatePanelRecords(records);
    setPanelMerge(summary);
    setStatus(summary ? (isZh ? `已本地合并 ${summary.evaluatorSheets} 份盲测记录。` : `Merged ${summary.evaluatorSheets} local evaluator sheets.`) : (isZh ? "未读取到有效盲测 JSON 文件。" : "No valid evaluator JSON sheets found."));
  }

  return (
    <>
      {translateProjectTree(
        <div className="sweetener-tools-page oem-page sample-page" lang={sampleComparisonLangTag(languageCode)} dir={sampleComparisonDir(languageCode)}>
          <div className="blend-container">
            <nav className="blend-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span>/</span><a href="/tools/">Tools</a><span>/</span><span aria-current="page">Sample comparison</span></nav>
            <ToolSuiteBar activeSlug="sweetener-sample-comparison" languageCode={languageCode} />
            <header className="sample-hero"><div><p className="blend-eyebrow">HENGLIYUAN / SAMPLE WORKSHEET</p><h1>{sampleTitle}.</h1><p>Same question. Clearer feedback.<br />Keep the sample version and test conditions with your observations.</p></div><p className="oem-privacy"><Check size={16} aria-hidden="true" /> Free to use · No login<br /><span>Save your record before closing.</span></p></header>
            {languageCode === "EN" && <a className="tool-workspace-jump" href="#sample-workspace">Start a sample comparison</a>}
            <div className="oem-intro"><FlaskConical size={23} aria-hidden="true" /><p>{sampleDescription} One evaluator and one round per sheet. The completed record supports a sample discussion; production approval remains separate.</p></div>
            <ToolHandoffBanner handoff={handoff} onDismiss={() => setHandoff(null)} languageCode={languageCode} />
            <ToolPresetBar presets={[SAMPLE_DEMO_PRESET]} onSelect={applyDemoPreset} languageCode={languageCode} />
            <noscript><p>Enable JavaScript to create codes and enter observations. The method and questions below remain available.</p></noscript>

            <div id="sample-workspace" className="oem-workspace sample-workspace" ref={workspace} tabIndex={-1}>
              <section className="oem-form">
                <div className="oem-form-toolbar"><span>{({ setup: "01 / PREPARE THE ROUND", key: "02 / PREPARER'S CODE KEY", evaluate: "03 / CODED OBSERVATIONS", result: "04 / REVIEW & NEXT DISCUSSION" })[phase]}</span><button className="blend-text-button" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Reset</button></div>
                {phase === "setup" && <Survey model={setupModel} />}
                {phase === "key" && (
                  <div className="sample-content">
                    <p className="blend-eyebrow">FOR THE PREPARER</p><h2>Label the samples. Keep the key separate.</h2>
                    <p>Use the codes and presentation order below. Save this key before handing the coded sheet to the evaluator. If you prepared the samples, you already know their identities.</p>
                    <ol className="sample-key">{session.samples.map(s => <li key={s.code}><strong>{tr`Code ${s.code}`}</strong><span translate="no">{s.reference}</span><small>Batch / preparation: <span translate="no">{s.batch || tr("Not recorded")}</span></small></li>)}</ol>
                    <div className="oem-actions"><button onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print / save code key PDF</button><button onClick={editSetup}>Edit setup</button></div>
                    <p className="sample-note">Check that the shared application, target, conditions and priority do not identify the samples. The mapping remains in this page's memory; this is not a secure multi-user blinding system.</p>
                    <button className="oem-contact" onClick={() => go("evaluate")}>Open coded tasting sheet <ArrowRight size={17} aria-hidden="true" /></button>
                  </div>
                )}
                {phase === "evaluate" && <Survey model={evaluationModel} />}
                {phase === "result" && (
                  <div className="sample-content">
                    <p className="blend-eyebrow">YOUR OBSERVATIONS</p><h2>What changed between samples?</h2><p>Read each observation against your own target. There is no combined score, automatic winner or pass threshold.</p>
                    <SampleProfileChart rows={currentRows} samples={session.samples} reveal={reveal} />
                    <div className="sample-results">{currentRows.map((row, i) => <article className="sample-result" key={row.code}><h3>{tr`Sample ${row.code}`}</h3>{reveal && <p className="sample-identity" translate="no">{session.samples[i].reference}<br />{tr("Batch / preparation:")} {session.samples[i].batch || tr("Not recorded")}</p>}<dl>{row.observations.map(o => <div key={o.key}><dt>{o.title}</dt><dd>{o.label}</dd></div>)}</dl><p className="sample-observation" translate="no">{row.notes || tr("No additional notes recorded.")}</p></article>)}</div>
                    <label className="sample-reveal"><input type="checkbox" checked={reveal} onChange={e => setReveal(e.target.checked)} /><Eye size={17} aria-hidden="true" /><span>Reveal identities and include them in this record</span></label>
                    <div className="oem-actions"><button onClick={() => { evaluationModel.clear(false); go("evaluate"); }}>Edit observations</button><button onClick={editSetup}>Start revised round</button></div>
                  </div>
                )}

                <div style={{ padding: "12px 24px 18px", borderTop: "1px solid #dce5df" }} translate="no">
                  <ToolFileActions onExportJson={session ? handleExportJson : null} onImportJson={handleImportJson} onExportCsv={phase === "result" ? handleExportCsv : null} languageCode={languageCode} />
                  <details className="hly-v2-box" style={{ marginTop: 10 }}>
                    <summary>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Users size={15} aria-hidden="true" />
                        {isZh ? "多人盲测纯本地汇总（合并多份 .json 品评文件）" : "Multi-Evaluator Panel Merge (import multiple .json sheets)"}
                      </span>
                    </summary>
                    <p style={{ fontSize: 12, color: "#526557", margin: "8px 0" }}>
                      {isZh ? "多位品评员分别导出 .json 文件后，在此多选导入即可纯本地生成均值/极差汇总表，数据不上传服务器。" : "Select 2+ exported .json evaluator sheets to compute descriptive mean/min/max per sample locally."}
                    </p>
                    <input
                      ref={panelFilesRef}
                      type="file"
                      multiple
                      accept="application/json,.json"
                      hidden
                      onChange={e => { if (e.target.files?.length) handleMergePanelFiles(e.target.files); e.target.value = ""; }}
                    />
                    <button type="button" className="hly-v2-btn" onClick={() => panelFilesRef.current?.click()}>
                      {isZh ? "选择多份品评员 JSON 文件汇总" : "Select multiple evaluator .json files"}
                    </button>
                    {panelMerge && (
                      <div style={{ marginTop: 12 }}>
                        <p style={{ fontSize: 12, fontWeight: 600 }}>{isZh ? `已汇总 ${panelMerge.evaluatorSheets} 位品评员` : `Merged ${panelMerge.evaluatorSheets} evaluator sheets`}</p>
                        {panelMerge.samples.map(s => (
                          <div key={s.reference} style={{ padding: "8px 0", borderTop: "1px solid #dce5df", fontSize: 12 }}>
                            <strong>{s.reference}</strong> ({s.evaluatorCount} sheets)
                            <div style={{ color: "#526557", marginTop: 4 }}>
                              {s.metrics.map(m => `${m.title}: avg ${m.mean} (${m.min}–${m.max})`).join(" · ")}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </details>
                </div>
              </section>

              <aside className="oem-summary sample-summary">
                <p className="blend-eyebrow">{phase === "result" ? "A USEFUL NEXT CONVERSATION" : "THE COMPARISON BASIS"}</p>
                <h2>{phase === "setup" ? "Start with the actual application." : phase === "result" ? "Say what to adjust first." : "Keep the basis in view."}</h2>
                {session ? <dl className="sample-context">{[["Application / base", session.setup.application], ["Reference / target", session.setup.target], ["Conditions", session.setup.conditions], ["First priority", session.setup.priority]].map(([title, value]) => <div key={title}><dt>{title}</dt><dd translate="no">{value}</dd></div>)}</dl> : <><p className="oem-summary-note">Record the sample versions and the conditions you will actually use. Choose only observations relevant to this round.</p><ol className="sample-steps"><li>Set the application and target.</li><li>Prepare coded samples.</li><li>Record one evaluator's observations.</li><li>Save feedback for the next discussion.</li></ol></>}
                {phase === "result" && (
                  <>
                    <label className="sample-field">Closest to target<select aria-label="Closest to target" value={followup.closest || ""} onChange={e => setFollowup({ ...followup, closest: e.target.value })}><option value="">Choose when ready</option>{session.samples.map(s => <option key={s.code} value={`Sample ${s.code}`}>{tr`Sample ${s.code}`}</option>)}<option>No clear preference</option><option>Not ready to choose</option></select></label>
                    <label className="sample-field">Requested next step<select aria-label="Requested next step" value={followup.next || ""} onChange={e => setFollowup({ ...followup, next: e.target.value })}><option value="">Choose when ready</option>{["Retest the same samples", "Discuss a revised sample", "Discuss a quotation against a reviewed reference", "Continue evaluation before deciding"].map(v => <option key={v}>{v}</option>)}</select></label>
                    <label className="sample-field">Adjust first<textarea rows={2} maxLength={1500} value={followup.adjust || ""} onChange={e => setFollowup({ ...followup, adjust: e.target.value })} /></label>
                    <label className="sample-field">Keep unchanged<textarea rows={2} maxLength={1500} value={followup.keep || ""} onChange={e => setFollowup({ ...followup, keep: e.target.value })} /></label>
                    <div className="oem-actions"><button onClick={copy}><Clipboard size={16} aria-hidden="true" /> Copy record</button><button onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print / save company PDF</button></div>
                    <label className="oem-brief-label">Your complete comparison record<textarea readOnly value={report || ""} rows={10} /></label>
                    <button className="oem-contact" onClick={() => onInquiry?.("Sweetener sample comparison", report)}>Request Sample / Quote with This Calculation <ArrowRight size={17} aria-hidden="true" /></button><p className="sample-note">Review your record and sample identities before sharing. Nothing has been submitted.</p>
                  </>
                )}
                <p role="status" className="oem-status">{status}</p>
                {phase !== "result" && <p className="sample-note">No sample identity is shown in the coded tasting questions. Blank optional observations remain “Not recorded”.</p>}
              </aside>
            </div>

            <section className="oem-review"><div><p className="blend-eyebrow">FROM TRIAL TO REVISION</p><h2>Keep the version with the feedback.</h2><p>Use the same record when discussing which sample is closest to the target, what should change first and what should remain unchanged. Keep separate sheets for repeats and other evaluators.</p><a href="/tools/oem-product-configurator/">Prepare an OEM project brief <ArrowRight size={17} aria-hidden="true" /></a></div><ol><li>Record the actual dose, base, preparation and serving conditions.</li><li>Save the code key separately; use codes in the tasting view.</li><li>Describe differences and the first adjustment to discuss.</li><li>Confirm the exact sample version and evaluation scope before commercial review.</li></ol></section>
            <section className="oem-method"><h2>How to read the worksheet</h2><p>Overall fit is your own 1–5 assessment against the target you wrote. Optional observations use their own labeled scales: intensity describes how strong a sensation is, while sweetness describes its difference from your target. These dimensions are not added together or ranked automatically.</p><p>This worksheet does not verify a formula, nutrition claim, shelf life or finished-product specification. It records one person's observations under the stated conditions. Refreshing or closing the page clears the entries, so save the report and code key you need.</p></section>
            <section className="blend-faq"><p className="blend-eyebrow">USEFUL ANSWERS</p><h2>Before the next round.</h2>{sampleFaqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
            <p className="blend-source-note">Built with the <a href="https://github.com/surveyjs/survey-library" target="_blank" rel="noreferrer">SurveyJS Form Library</a> under the <a href="/licenses/surveyjs-form-library-MIT.txt">MIT license</a>.</p>
          </div>
          {report && <CompanyToolDocument languageCode={languageCode} translate={translateSampleComparisonText} title="SAMPLE COMPARISON RECORD" category="SAMPLE EVALUATION" text={report} figure={<SampleProfileChart rows={currentRows} samples={session.samples} reveal={reveal} />} />}
          {phase === "key" && <CompanyToolDocument languageCode={languageCode} translate={translateSampleComparisonText} title="SAMPLE CODE KEY" category="SAMPLE EVALUATION" privateKey text={sampleKeyText(session, languageCode)} />}
        </div>,
        languageCode,
        translateSampleComparisonText
      )}
      <ToolMobileStickyBar
        ready={Boolean(report)}
        summaryText={session ? `${session.samples.length} samples` : ""}
        targetHref="#sample-workspace"
        onPrint={() => window.print()}
        onInquiry={() => onInquiry?.("Sweetener sample comparison", report)}
        languageCode={languageCode}
      />
    </>
  );
}
