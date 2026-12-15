import { describe, expect, it } from 'vitest'
import mirofishBundle from '../../generated/mirofishBundle.json'
import { adaptMirofishDataset, stripEvidencePrefix, type MirofishStudioOverlay } from '../mirofishAdapter'
import { DemoMirofishProvider } from '../mirofishSimulationService'
import { anchors, lanes, sites } from '../scenarioCatalog'
import type { MirofishEvidenceFile, MirofishGraphFile, MirofishSnapshotFile } from '../../types/mirofish'

describe('mirofishAdapter', () => {
  it('projects the synced default MiroFish 3-JSON bundle into 29 ontology nodes and 14 agent personas', () => {
    const { ontology, personas } = adaptMirofishDataset(
      {
        evidence: mirofishBundle.evidence as unknown as MirofishEvidenceFile,
        graph: mirofishBundle.graph as unknown as MirofishGraphFile,
        snapshot: mirofishBundle.snapshot as unknown as MirofishSnapshotFile,
        overlay: mirofishBundle.overlay as unknown as MirofishStudioOverlay,
      },
      { anchors, lanes, sites },
    )

    expect(ontology.nodes).toHaveLength(29)
    expect(personas).toHaveLength(14)
    expect(ontology.fictionalDisclaimer).toContain('fictional=true')

    const dxbHub = personas.find(item => item.id === 'HUB_DXB_JAFZA')
    expect(dxbHub).toBeDefined()
    expect(dxbHub?.resolvedEvidence?.length).toBeGreaterThan(0)
    expect(dxbHub?.resolvedEvidence?.[0].index).toBe(1)
  })

  it('supports arbitrary intranet node IDs, new sha256 prefixes, and strict entity_types filtering without an overlay', () => {
    const pkgSha = '1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef'
    const ref = `embedded_${pkgSha.slice(0, 20)}_EV_INTRANET_99`
    expect(stripEvidencePrefix(ref, pkgSha)).toBe('EV_INTRANET_99')

    const evidence: MirofishEvidenceFile = {
      fictional: true,
      disclaimer: '内网测试虚构声明',
      items: [
        {
          evidence_id: 'EV_INTRANET_99',
          fictional: true,
          source_type: 'external_event',
          source_ref: 'fictional://intranet/ev-99',
          title: '新港口拥堵测试事件',
          event_date: '2026-12-10',
          summary: '测试摘要',
          confidence: 0.9,
          applies_to: { entity_ids: ['FAC_NEW_1', 'PORT_NEW_1'], entity_types: ['供应中心'] },
          status: 'active',
          ttl_days: null,
          impact: { direction: 'negative', severity: 'high', delay_days: 4 },
        },
      ],
    }

    const graph: MirofishGraphFile = {
      meta: {
        name: 'intranet-test',
        version: '2.0.0',
        source: 'intranet',
        llm_allowed: false,
        disclaimer: 'meta disclaimer',
        units: { quantity: '箱', time: '周', price: 'EUR/箱' },
        value_provenance: 'test',
        assumptions: 'test',
        decisions: [],
        external_risk_note: '',
        agent_policy: '',
        edit_notes: [],
        sidecars: { route_playbook: '', scenarios: '', profiles: '', evidence: '', activation_sequence: '' },
        changes: '',
        fictional_evidence: true,
        fictional_evidence_note: 'meta fictional note',
      },
      graph: {
        nodes: [
          {
            id: 'FAC_NEW_1',
            type: '供应中心',
            summary: '华东新制造中心',
            props: {
              name: '苏州供应中心',
              country: '中国',
              city: '苏州',
              capacity_per_week: 500,
              responsibilities: ['保障核心交付'],
              profile_ref: 'ref_1',
            },
          },
          {
            id: 'PORT_NEW_1',
            type: '口岸',
            summary: '新测试口岸',
            props: {
              name: '上海港',
              country: '中国',
              city: '上海',
              mode: 'sea',
              port_role: 'origin',
              code: 'CNSHA',
              code_system: 'UN/LOCODE',
              members: null,
              capacity_per_week: 1000,
              sea_area: null,
              outside_hormuz: true,
              note: null,
              legacy_ids: null,
              source_id: 'port:CNSHA',
            },
          },
        ],
        edges: [],
      },
      ontology: { node_types: [], edge_types: [] },
      episodes: [],
      profile_evidence_package: {
        schema_version: 'embedded_evidence_v1',
        fictional: true,
        items: evidence.items,
        sha256: pkgSha,
      },
    }

    const fingerprint = 'ff'.repeat(32)
    const snapshot: MirofishSnapshotFile = {
      snapshot_id: 'snap_intranet_test',
      graph_fingerprint: fingerprint,
      created_at: '2026-12-10T00:00:00Z',
      strategy: 'cache_first',
      prompt_version: 'profile_prompt_v9',
      profiles: [
        {
          agent_id: 1,
          node_id: 'FAC_NEW_1',
          entity_key: `${fingerprint.slice(0, 12)}:FAC_NEW_1`,
          entity_uuid: '00000000-0000-4000-8000-000000000001',
          entity_type: '供应中心',
          unstable_id: false,
          stable_version_id: 'v1',
          version: 1,
          content_hash: 'aa'.repeat(32),
          profile_key: 'bb'.repeat(32),
          source: 'cache',
          origin_source: 'llm',
          cache_hit: true,
          degraded: false,
          template_id: 'tpl_1',
          evidence_refs: [ref],
          matched_evidence: [ref],
          stable_content: {
            name: '苏州供应中心',
            user_name: 'fac_suzhou',
            bio: '华东交付负责人',
            persona: '参考 [E1] 调整排产',
            karma: 100,
            friend_count: 2,
            follower_count: 10,
            statuses_count: 5,
            age: 35,
            gender: 'other',
            mbti: 'ESTJ',
            country: '中国',
            profession: '计划总监',
            interested_topics: ['排产优化', '海运改港'],
            evidence_refs: [ref],
            review: null,
            review_required: false,
          },
          scenario_overlay: { stance: 'neutral', sentiment_bias: 0, activity_level: 0.7, active_hours: [9, 18] },
          quality: { passed: true, score: 0.95, failed_checks: [], warnings: [], generation_attempts: [] },
        },
        // Intentionally inject a non-agent entity_type ('口岸') to verify rule ⑤ filtering
        {
          agent_id: 2,
          node_id: 'PORT_NEW_1',
          entity_key: `${fingerprint.slice(0, 12)}:PORT_NEW_1`,
          entity_uuid: '00000000-0000-4000-8000-000000000002',
          entity_type: '口岸' as unknown as MirofishSnapshotFile['profiles'][number]['entity_type'],
          unstable_id: false,
          stable_version_id: 'v1',
          version: 1,
          content_hash: 'cc'.repeat(32),
          profile_key: 'dd'.repeat(32),
          source: 'cache',
          origin_source: 'llm',
          cache_hit: true,
          degraded: false,
          template_id: 'tpl_2',
          evidence_refs: [],
          matched_evidence: [],
          stable_content: {
            name: '上海港',
            user_name: 'port_sha',
            bio: '口岸',
            persona: '口岸',
            karma: 10,
            friend_count: 1,
            follower_count: 1,
            statuses_count: 1,
            age: 30,
            gender: 'other',
            mbti: 'ISTJ',
            country: '中国',
            profession: '口岸',
            interested_topics: [],
            evidence_refs: [],
            review: null,
            review_required: false,
          },
          scenario_overlay: { stance: 'observer', sentiment_bias: 0, activity_level: 0.2, active_hours: [8] },
          quality: { passed: true, score: 0.8, failed_checks: [], warnings: [], generation_attempts: [] },
        },
      ],
      composition: { reused: 1, generated: 0, degraded: 0 },
      simulation_id: 'sim_intranet',
      parent_snapshot_id: null,
      operation: 'runtime-compilation',
      requirement_hash: 'ee'.repeat(32),
    }

    const { ontology, personas } = adaptMirofishDataset({ evidence, graph, snapshot }, { anchors, lanes, sites })

    expect(ontology.nodes).toHaveLength(2)
    for (const node of ontology.nodes) {
      expect(Number.isFinite(node.position?.[0])).toBe(true)
      expect(Number.isFinite(node.position?.[1])).toBe(true)
    }
    expect(personas).toHaveLength(1)
    expect(personas[0].id).toBe('FAC_NEW_1')
    expect(personas[0].resolvedEvidence).toHaveLength(1)
    expect(personas[0].resolvedEvidence?.[0].item.evidence_id).toBe('EV_INTRANET_99')
    expect(personas[0].strategicRedLines[0].zh).toContain('保障核心交付')
    expect(personas[0].actionSpace).toHaveLength(3)
  })

  it('does not fail concurrent StrictMode callers when an earlier caller aborts its AbortController', async () => {
    const provider = new DemoMirofishProvider()
    const controller1 = new AbortController()
    const controller2 = new AbortController()

    const p1 = provider.getOntologyGraph(controller1.signal).catch(err => err)
    controller1.abort()
    const [ontology, personas] = await Promise.all([
      provider.getOntologyGraph(controller2.signal),
      provider.getAgentPersonas(controller2.signal),
    ])

    await p1
    expect(ontology.nodes).toHaveLength(29)
    expect(personas).toHaveLength(14)
  })
})
