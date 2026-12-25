import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export function resolveMirofishInputs(rootDir, env = process.env) {
  const defaultDir = join(rootDir, 'data/demo/mirofish');
  const localDir = join(defaultDir, 'local');
  const candidateDirs = [
    env.MIROFISH_DATA_DIR ? resolve(env.MIROFISH_DATA_DIR) : null,
    existsSync(localDir) ? localDir : null,
    defaultDir,
  ].filter(Boolean);

  const classifyMirofishJson = (obj) => {
    if (!obj || typeof obj !== 'object') return null;
    if (Array.isArray(obj.items) && typeof obj.fictional === 'boolean' && !obj.graph && !obj.profiles) return 'evidence';
    if (obj.graph && Array.isArray(obj.graph.nodes) && Array.isArray(obj.graph.edges) && obj.ontology) return 'graph';
    if (Array.isArray(obj.profiles) && typeof obj.snapshot_id === 'string' && typeof obj.graph_fingerprint === 'string') return 'snapshot';
    return null;
  };

  const resolved = {
    evidence: env.MIROFISH_EVIDENCE_FILE ? resolve(env.MIROFISH_EVIDENCE_FILE) : null,
    graph: env.MIROFISH_GRAPH_FILE ? resolve(env.MIROFISH_GRAPH_FILE) : null,
    snapshot: env.MIROFISH_SNAPSHOT_FILE ? resolve(env.MIROFISH_SNAPSHOT_FILE) : null,
    overlay: env.MIROFISH_OVERLAY_FILE ? resolve(env.MIROFISH_OVERLAY_FILE) : null,
    report: env.MIROFISH_REPORT_FILE ? resolve(env.MIROFISH_REPORT_FILE) : null,
  };

  if (resolved.report && !existsSync(resolved.report)) {
    throw new Error(`Missing MiroFish report Markdown file at ${resolved.report}.`);
  }

  for (const dir of candidateDirs) {
    if (!existsSync(dir)) continue;
    const entries = readdirSync(dir);
    if (!resolved.overlay) {
      const overlayCandidate = join(dir, 'studio-overlay.json');
      if (existsSync(overlayCandidate)) resolved.overlay = overlayCandidate;
    }
    if (!resolved.report) {
      const reportCandidates = entries
        .filter((name) => /report/i.test(name) && /\.md$/i.test(name))
        .map((name) => {
          const fullPath = join(dir, name);
          return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs);
      if (reportCandidates.length > 0) {
        resolved.report = reportCandidates[0].fullPath;
      }
    }
    if (resolved.evidence && resolved.graph && resolved.snapshot) continue;
    const files = entries
      .filter((name) => name.endsWith('.json') && name !== 'studio-overlay.json' && name !== 'manifest.json')
      .map((name) => {
        const fullPath = join(dir, name);
        return { fullPath, mtimeMs: statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const { fullPath } of files) {
      try {
        const parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
        const role = classifyMirofishJson(parsed);
        if (role && !resolved[role]) resolved[role] = fullPath;
      } catch {
        // Ignore malformed JSON files during discovery
      }
    }
  }

  for (const role of ['evidence', 'graph', 'snapshot']) {
    if (!resolved[role] || !existsSync(resolved[role])) {
      throw new Error(`Missing MiroFish ${role} JSON. Place it in data/demo/mirofish/local/ or set MIROFISH_DATA_DIR / MIROFISH_${role.toUpperCase()}_FILE.`);
    }
  }

  return {
    evidencePath: resolved.evidence,
    graphPath: resolved.graph,
    snapshotPath: resolved.snapshot,
    overlayPath: resolved.overlay,
    reportPath: resolved.report,
    reportFilename: resolved.report ? basename(resolved.report) : null,
    evidenceBytes: readFileSync(resolved.evidence),
    graphBytes: readFileSync(resolved.graph),
    snapshotBytes: readFileSync(resolved.snapshot),
    overlayBytes: resolved.overlay && existsSync(resolved.overlay) ? readFileSync(resolved.overlay) : Buffer.from('{}'),
    reportBytes: resolved.report && existsSync(resolved.report) ? readFileSync(resolved.report) : Buffer.alloc(0),
  };
}
