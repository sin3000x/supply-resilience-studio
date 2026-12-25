import { describe, expect, it } from 'vitest'
import defaultEvidence from '../../../data/demo/mirofish/evidence.json'
import defaultGraph from '../../../data/demo/mirofish/graph.json'
import defaultSnapshot from '../../../data/demo/mirofish/snapshot.json'
import defaultOverlay from '../../../data/demo/mirofish/studio-overlay.json'
import { adaptMirofishDataset, stripEvidencePrefix, type MirofishStudioOverlay } from '../mirofishAdapter'
import { DemoMirofishProvider } from '../mirofishSimulationService'
import { anchors, events, lanes, sites } from '../scenarioCatalog'
import type { MirofishEvidenceFile, MirofishGraphFile, MirofishSnapshotFile } from '../../types/mirofish'

describe('mirofishAdapter', () => {
  it('projects the default MiroFish 3-JSON dataset into 29 ontology nodes and 14 agent personas', () => {
    const { ontology, personas } = adaptMirofishDataset(
      {
        evidence: defaultEvidence as unknown as MirofishEvidenceFile,
        graph: defaultGraph as unknown as MirofishGraphFile,
        snapshot: defaultSnapshot as unknown as MirofishSnapshotFile,
        overlay: defaultOverlay as unknown as MirofishStudioOverlay,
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

  it('supports 集拼仓, 市场, 备选服务商 node types and falls back safely for unknown types or missing props', () => {
    const fingerprint = 'ab'.repeat(32)
    const evidence: MirofishEvidenceFile = {
      fictional: true,
      disclaimer: 'test disclaimer',
      items: [],
    }
    const graph = {
      meta: {
        name: 'extended-types-test',
        version: '2.1.0',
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
            id: 'CWH_SZ_1',
            type: '集拼仓',
            summary: '深圳集拼仓',
            props: { name: '深圳集拼仓', country: '中国', city: '深圳' },
          },
          {
            id: 'MKT_UAE_1',
            type: '市场',
            summary: '阿联酋终端市场',
            props: { name: '阿联酋市场', country: '阿联酋' },
          },
          {
            id: 'BKP_SEA_1',
            type: '备选服务商',
            summary: '备选驳船服务商',
            props: { name: '备选海运服务商', country: '阿曼' },
          },
          {
            id: 'UNK_1',
            type: '未知类型',
            summary: '未知类型兜底节点',
            props: undefined,
          },
        ],
        edges: [],
      },
      ontology: { node_types: [], edge_types: [] },
      episodes: [],
    } as unknown as MirofishGraphFile

    const makeProfile = (
      agentId: number,
      nodeId: string,
      entityType: MirofishSnapshotFile['profiles'][number]['entity_type'],
      name: string,
    ): MirofishSnapshotFile['profiles'][number] => ({
      agent_id: agentId,
      node_id: nodeId,
      entity_key: `${fingerprint.slice(0, 12)}:${nodeId}`,
      entity_uuid: `00000000-0000-4000-8000-00000000000${agentId}`,
      entity_type: entityType,
      unstable_id: false,
      stable_version_id: 'v1',
      version: 1,
      content_hash: 'aa'.repeat(32),
      profile_key: 'bb'.repeat(32),
      source: 'cache',
      origin_source: 'llm',
      cache_hit: true,
      degraded: false,
      template_id: `tpl_${agentId}`,
      evidence_refs: [],
      matched_evidence: [],
      stable_content: {
        name,
        user_name: nodeId.toLowerCase(),
        bio: `${name} bio`,
        persona: `${name} persona`,
        karma: 50,
        friend_count: 1,
        follower_count: 2,
        statuses_count: 3,
        age: 35,
        gender: 'other',
        mbti: 'ISTJ',
        country: '中国',
        profession: name,
        interested_topics: ['补货'],
        evidence_refs: [],
        review: null,
        review_required: false,
      },
      scenario_overlay: { stance: 'neutral', sentiment_bias: 0, activity_level: 0.5, active_hours: [9] },
      quality: { passed: true, score: 0.9, failed_checks: [], warnings: [], generation_attempts: [] },
    })

    const snapshot: MirofishSnapshotFile = {
      snapshot_id: 'snap_ext_test',
      graph_fingerprint: fingerprint,
      created_at: '2026-12-24T00:00:00Z',
      strategy: 'cache_first',
      prompt_version: 'profile_prompt_v9',
      profiles: [
        makeProfile(1, 'CWH_SZ_1', '集拼仓', '深圳集拼仓'),
        makeProfile(2, 'MKT_UAE_1', '市场', '阿联酋市场'),
        makeProfile(3, 'BKP_SEA_1', '备选服务商', '备选海运服务商'),
      ],
      composition: { reused: 3, generated: 0, degraded: 0 },
      simulation_id: 'sim_ext',
      parent_snapshot_id: null,
      operation: 'runtime-compilation',
      requirement_hash: 'ee'.repeat(32),
    }

    const { ontology, personas } = adaptMirofishDataset({ evidence, graph, snapshot }, { anchors, lanes, sites })

    expect(ontology.nodes.map(n => [n.id, n.type])).toEqual([
      ['CWH_SZ_1', 'consolidation_warehouse'],
      ['MKT_UAE_1', 'market'],
      ['BKP_SEA_1', 'backup_provider'],
      ['UNK_1', 'logistics_service'],
    ])
    for (const node of ontology.nodes) {
      expect(Number.isFinite(node.position?.[0])).toBe(true)
      expect(Number.isFinite(node.position?.[1])).toBe(true)
    }
    expect(ontology.nodes[3].name.zh).toBe('UNK_1')
    expect(personas.map(p => p.id)).toEqual(['CWH_SZ_1', 'MKT_UAE_1', 'BKP_SEA_1'])
  })

  it('wraps large skewed node counts (69 nodes: 1,1,6,1,2,21,4,18,11,3,1) without overlapping positions', () => {
    const specs: Array<{ type: MirofishGraphFile['graph']['nodes'][number]['type']; count: number }> = [
      { type: '供应中心', count: 1 },
      { type: '口岸', count: 1 },
      { type: '交付中心', count: 6 },
      { type: '仓库', count: 1 },
      { type: '集拼仓', count: 2 },
      { type: '市场', count: 21 },
      { type: '产品', count: 4 },
      { type: '物流服务', count: 18 },
      { type: '备选服务商', count: 11 },
      { type: '海峡运河', count: 3 },
      { type: '空域', count: 1 },
    ]
    const nodes = specs.flatMap(({ type, count }) =>
      Array.from({ length: count }, (_, idx) => ({
        id: `${type}_${idx + 1}`,
        type,
        summary: `${type} ${idx + 1}`,
        props: { name: `${type}-${idx + 1}`, country: '阿联酋', ...(type === '口岸' ? { port_role: 'origin' } : {}) },
      })),
    )
    const graph = {
      meta: {
        name: 'large-69-test',
        version: '2.2.0',
        source: 'intranet',
        llm_allowed: false,
        disclaimer: '',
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
        fictional_evidence_note: '',
      },
      graph: { nodes, edges: [] },
      ontology: { node_types: [], edge_types: [] },
      episodes: [],
    } as unknown as MirofishGraphFile
    const evidence: MirofishEvidenceFile = { fictional: true, disclaimer: '', items: [] }
    const snapshot: MirofishSnapshotFile = {
      snapshot_id: 'snap_69',
      graph_fingerprint: 'cd'.repeat(32),
      created_at: '2026-12-24T00:00:00Z',
      strategy: 'cache_first',
      prompt_version: 'profile_prompt_v9',
      profiles: [],
      composition: { reused: 0, generated: 0, degraded: 0 },
      simulation_id: 'sim_69',
      parent_snapshot_id: null,
      operation: 'runtime-compilation',
      requirement_hash: 'ee'.repeat(32),
    }

    const { ontology } = adaptMirofishDataset({ evidence, graph, snapshot }, { anchors, lanes, sites })
    expect(ontology.nodes).toHaveLength(69)

    for (const node of ontology.nodes) {
      expect(Number.isFinite(node.position?.[0])).toBe(true)
      expect(Number.isFinite(node.position?.[1])).toBe(true)
    }

    let minDist = Infinity
    for (let i = 0; i < ontology.nodes.length; i++) {
      for (let j = i + 1; j < ontology.nodes.length; j++) {
        const a = ontology.nodes[i].position!
        const b = ontology.nodes[j].position!
        minDist = Math.min(minDist, Math.hypot(a[0] - b[0], a[1] - b[1]))
      }
    }
    expect(minDist).toBeGreaterThanOrEqual(80)

    const marketXs = new Set(
      ontology.nodes.filter(n => n.type === 'market').map(n => n.position![0]),
    )
    expect(marketXs.size).toBeGreaterThan(1)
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
    expect(ontology.nodes.length).toBeGreaterThan(0)
    expect(ontology.edges).toBeInstanceOf(Array)
    expect(personas.length).toBeGreaterThan(0)
  })

  it('includes quantitative DOS, safety floor, weekly demand, and delay text in warehouse inventory impacts', async () => {
    const provider = new DemoMirofishProvider()
    const personas = await provider.getAgentPersonas()
    const result = await provider.runSimulation({ events: events.slice(0, 2), personas })
    const finalBaseline = result.rounds.at(-1)?.branches.find(b => b.track === 'baseline')
    expect(finalBaseline).toBeDefined()

    const warehouses = finalBaseline?.warehouses ?? []
    expect(warehouses.length).toBeGreaterThan(0)

    const affected = warehouses.find(w => w.level !== 'healthy')
    if (affected) {
      expect(affected.reason.zh).toMatch(/预计水位 \d+ 天（安全红线 \d+ 天/)
      expect(affected.reason.zh).toMatch(/补货预计延误/)
      expect(affected.reason.en).toMatch(/Est\. \d+d DOS \(safety floor \d+d/)
      expect(affected.reason.en).toMatch(/replenishment delay/)
    }

    const withDemand = warehouses.find(w => w.reason.zh.includes('周需求'))
    if (withDemand) {
      expect(withDemand.reason.en).toContain('/wk demand')
    }
  })
})
