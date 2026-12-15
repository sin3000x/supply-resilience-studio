import { describe, expect, it } from 'vitest'
import type { OntologyEdge } from '../../../types'
import { formatEdgeProps, formatNodeProps, nodeCity } from '../ontologyInspectorFormat'

describe('ontologyInspectorFormat', () => {
  it('formats Port, Factory, Warehouse, Product, and unknown intranet node props cleanly', () => {
    const portProps = {
      name: '杰贝阿里港',
      country: '阿联酋',
      city: '迪拜',
      mode: 'sea',
      port_role: 'destination',
      code: 'AEJEA',
      code_system: 'UN/LOCODE',
      members: [{ code: 'AEJEA', name: 'Jebel Ali', share_2026: 0.72 }],
      capacity_per_week: 600,
      sea_area: '波斯湾',
      outside_hormuz: false,
      custom_intranet_flag: 'tier-1',
    }
    expect(nodeCity(portProps)).toBe('迪拜')
    const portFormatted = formatNodeProps(portProps, 'zh')
    expect(portFormatted.compact.find(e => e.key === 'port_role')?.label).toBe('port_role')
    expect(portFormatted.compact.find(e => e.key === 'port_role')?.value).toBe('目的口岸')
    expect(portFormatted.compact.find(e => e.key === 'outside_hormuz')?.value).toBe('否')
    expect(portFormatted.compact.find(e => e.key === 'capacity_per_week')?.value).toBe('600 箱/周')
    expect(portFormatted.compact.find(e => e.key === 'custom_intranet_flag')?.value).toBe('tier-1')
    expect(portFormatted.wide.find(e => e.key === 'members')?.value).toBe('Jebel Ali (AEJEA, 72%)')

    const factoryFormatted = formatNodeProps(
      { responsibilities: ['核心排产', '紧急拆单'], capacity_per_week: 400 },
      'zh',
    )
    expect(factoryFormatted.wide.find(e => e.key === 'responsibilities')?.value).toBe('核心排产；紧急拆单')

    const productFormatted = formatNodeProps(
      { sku_code: 'RRU-5G', unit_price_eur: 4200, transfer_price_eur: 3100, contains_battery: true },
      'zh',
    )
    expect(productFormatted.compact.find(e => e.key === 'unit_price_eur')?.value).toBe('€4200')
    expect(productFormatted.compact.find(e => e.key === 'transfer_price_eur')?.value).toBe('€3100')
    expect(productFormatted.compact.find(e => e.key === 'contains_battery')?.value).toBe('是')
  })

  it('formats all 6 edge types into summary chips and expandable details', () => {
    const supplies: OntologyEdge = {
      id: 'SUPPLIES_PORT_YTN_PORT_JEA',
      source: 'PORT_YTN',
      target: 'PORT_JEA',
      type: 'SUPPLIES',
      lanes: [],
      props: {
        mode: 'sea',
        lead_time_weeks: 3,
        capacity_per_week: 320,
        transport_cost_eur_per_box: 1850,
        normal_share_of_hub_inbound: 0.65,
        via_chokepoints: ['CP_HORMUZ'],
        playbook_leg: 'LEG_MAIN_SEA',
      },
    }
    const s = formatEdgeProps(supplies, 'zh')
    expect(s.summary.map(c => c.label)).toEqual(['mode', 'lead_time_weeks', 'capacity_per_week', 'transport_cost_eur_per_box'])
    expect(s.summary.map(c => c.value)).toEqual(['海运', '3 周', '320 箱/周', '€1850/箱'])
    expect(s.details.find(d => d.key === 'normal_share_of_hub_inbound')?.value).toBe('65%')
    expect(s.details.find(d => d.key === 'via_chokepoints')?.value).toBe('CP_HORMUZ')

    const dependsOn: OntologyEdge = {
      id: 'DEPENDS_ON_PORT_JEA_LSP_SEA_MAIN',
      source: 'PORT_JEA',
      target: 'LSP_SEA_MAIN',
      type: 'DEPENDS_ON',
      lanes: [],
      props: { criticality: 'critical', single_source: true, dependency: '干线船期', failure_impact: '停航断供' },
    }
    const d = formatEdgeProps(dependsOn, 'zh')
    expect(d.summary.find(c => c.key === 'criticality')?.tone).toBe('critical')
    expect(d.summary.find(c => c.key === 'single_source')?.tone).toBe('critical')
    expect(d.details.find(d => d.key === 'failure_impact')?.value).toBe('停航断供')

    const stocks: OntologyEdge = {
      id: 'STOCKS_WH_PROD',
      source: 'WH_UAE_DXB',
      target: 'PROD_5G_RRU',
      type: 'STOCKS',
      lanes: [],
      props: { on_hand: 220, weekly_demand: 90, safety_stock: 150 },
    }
    expect(formatEdgeProps(stocks, 'zh').summary.map(c => c.value)).toEqual(['220 箱', '90 箱/周', '150 箱'])

    const exposed: OntologyEdge = {
      id: 'EXPOSED_TO_PORT_JEA_CP_HORMUZ',
      source: 'PORT_JEA',
      target: 'CP_HORMUZ',
      type: 'EXPOSED_TO',
      lanes: [],
      props: { derived_from: 'SUPPLIES_PORT_YTN_PORT_JEA', basis: '经由霍尔木兹海峡' },
    }
    const ex = formatEdgeProps(exposed, 'zh')
    expect(ex.summary[0].label).toBe('derived_from')
    expect(ex.summary[0].value).toBe('SUPPLIES_PORT_YTN_PORT_JEA')
    expect(ex.details[0].value).toBe('经由霍尔木兹海峡')
  })
})
