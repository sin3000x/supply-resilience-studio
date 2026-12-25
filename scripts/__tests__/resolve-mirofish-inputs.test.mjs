import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resolveMirofishInputs } from '../resolve-mirofish-inputs.mjs'

function writeBaseMirofishFiles(dir) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'evidence.json'), JSON.stringify({ fictional: true, items: [] }))
  writeFileSync(
    join(dir, 'graph.json'),
    JSON.stringify({ graph: { nodes: [], edges: [] }, ontology: {} }),
  )
  writeFileSync(
    join(dir, 'snapshot.json'),
    JSON.stringify({ snapshot_id: 's1', graph_fingerprint: 'fp', profiles: [] }),
  )
}

describe('resolveMirofishInputs report discovery', () => {
  let rootDir
  let defaultDir
  let localDir

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'resilflow-mirofish-'))
    defaultDir = join(rootDir, 'data/demo/mirofish')
    localDir = join(defaultDir, 'local')
    writeBaseMirofishFiles(defaultDir)
  })

  afterEach(() => {
    rmSync(rootDir, { recursive: true, force: true })
  })

  it('returns null report when no *report*.md exists and ignores unrelated markdown files', () => {
    mkdirSync(localDir, { recursive: true })
    writeFileSync(join(localDir, 'README.md'), '# Readme')
    writeFileSync(join(localDir, 'notes.md'), '# Notes')
    writeFileSync(join(localDir, 'report.txt'), 'Not markdown')

    const result = resolveMirofishInputs(rootDir, {})
    expect(result.reportPath).toBeNull()
    expect(result.reportFilename).toBeNull()
    expect(result.reportBytes.length).toBe(0)
  })

  it('discovers *report*.md case-insensitively in local/ and selects the newest by mtimeMs', () => {
    mkdirSync(localDir, { recursive: true })
    const older = join(localDir, 'old_report.md')
    const newer = join(localDir, 'my_Report_v2.md')
    writeFileSync(older, '# Old report')
    writeFileSync(newer, '# New report')

    const now = Date.now() / 1000
    utimesSync(older, now - 60, now - 60)
    utimesSync(newer, now, now)

    const result = resolveMirofishInputs(rootDir, {})
    expect(result.reportPath).toBe(newer)
    expect(result.reportFilename).toBe('my_Report_v2.md')
    expect(result.reportBytes.toString('utf8')).toBe('# New report')
  })

  it('respects precedence: MIROFISH_REPORT_FILE > MIROFISH_DATA_DIR > local/ > default/', () => {
    const defaultReport = join(defaultDir, 'default_report.md')
    writeFileSync(defaultReport, '# Default')

    // default/ fallback
    expect(resolveMirofishInputs(rootDir, {}).reportFilename).toBe('default_report.md')

    // local/ overrides default/
    mkdirSync(localDir, { recursive: true })
    const localReport = join(localDir, 'local_report.md')
    writeFileSync(localReport, '# Local')
    expect(resolveMirofishInputs(rootDir, {}).reportFilename).toBe('local_report.md')

    // MIROFISH_DATA_DIR overrides local/
    const customDir = join(rootDir, 'custom-dir')
    mkdirSync(customDir, { recursive: true })
    const dataDirReport = join(customDir, 'dir_report.md')
    writeFileSync(dataDirReport, '# DataDir')
    expect(resolveMirofishInputs(rootDir, { MIROFISH_DATA_DIR: customDir }).reportFilename).toBe(
      'dir_report.md',
    )

    // MIROFISH_REPORT_FILE overrides everything
    const explicitFile = join(rootDir, 'explicit_analysis.md')
    writeFileSync(explicitFile, '# Explicit')
    const explicitResult = resolveMirofishInputs(rootDir, {
      MIROFISH_DATA_DIR: customDir,
      MIROFISH_REPORT_FILE: explicitFile,
    })
    expect(explicitResult.reportPath).toBe(explicitFile)
    expect(explicitResult.reportFilename).toBe('explicit_analysis.md')
    expect(explicitResult.reportBytes.toString('utf8')).toBe('# Explicit')
  })

  it('throws when explicit MIROFISH_REPORT_FILE does not exist', () => {
    const missing = join(rootDir, 'does_not_exist_report.md')
    expect(() => resolveMirofishInputs(rootDir, { MIROFISH_REPORT_FILE: missing })).toThrow(
      /Missing MiroFish report Markdown file/,
    )
  })
})
